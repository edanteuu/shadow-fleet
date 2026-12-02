// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint8, ebool, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title Shadow Fleet — confidential Battleship on Zama FHEVM
/// @notice Two players hide a 3-cell ship on a 5x5 grid and alternate firing
///         encrypted shots. Only HIT/MISS (and SUNK) are ever revealed; the
///         fleets stay encrypted until the game ends, when both are revealed
///         for public audit. See DESIGN.md for the full confidentiality and
///         fairness design.
/// @dev FHEVM 0.11.1. A ship is submitted as an encrypted anchor + orientation
///      and its 3 cells are derived on-chain, so a ship is contiguous by
///      construction. An invalid placement is clamped (via FHE.select) to the
///      (0,0) horizontal ship instead of reverting, because you cannot branch
///      on an encrypted boolean. The win is finalized on-chain by verifying
///      the KMS public-decryption proof of the `sunk` flag with
///      FHE.checkSignatures — a forged win cannot pass.
contract ShadowFleet is ZamaEthereumConfig {
    uint8 public constant GRID_SIZE = 5;
    uint8 public constant SHIP_LEN = 3;

    enum Phase {
        Created,
        Placing,
        Playing,
        Finished
    }

    struct Fleet {
        euint8 anchorX;
        euint8 anchorY;
        euint8 orient; // 0 = horizontal, 1 = vertical
        euint8[SHIP_LEN] cellX;
        euint8[SHIP_LEN] cellY;
        ebool[SHIP_LEN] hit;
        bool placed;
    }

    struct Game {
        address player1;
        address player2;
        address turn; // current shooter
        Phase phase;
        address winner;
        address lastShooter;
        uint256 shots;
        Fleet fleet1;
        Fleet fleet2;
        ebool lastHit;
        ebool lastSunk;
    }

    uint256 public gameCount;
    mapping(uint256 => Game) private _games;

    event GameCreated(uint256 indexed gameId, address indexed player1);
    event GameJoined(uint256 indexed gameId, address indexed player2, address starter);
    event ShipPlaced(uint256 indexed gameId, address indexed player);
    event ShotFired(
        uint256 indexed gameId,
        address indexed shooter,
        bytes32 hitHandle,
        bytes32 sunkHandle,
        uint256 shots
    );
    event GameFinished(uint256 indexed gameId, address indexed winner);

    error NotAPlayer();
    error WrongPhase();
    error NotYourTurn();
    error AlreadyPlaced();
    error NotPlacedYet();
    error ShipNotSunk();
    error NoShotYet();

    modifier onlyPlayer(uint256 gameId) {
        Game storage g = _games[gameId];
        if (msg.sender != g.player1 && msg.sender != g.player2) revert NotAPlayer();
        _;
    }

    /// @notice Create a game and wait for an opponent.
    function createGame() external returns (uint256 gameId) {
        gameId = gameCount;
        gameCount += 1;
        Game storage g = _games[gameId];
        g.player1 = msg.sender;
        g.phase = Phase.Created;
        emit GameCreated(gameId, msg.sender);
    }

    /// @notice Join an open game. The first shooter is drawn by a verifiable
    ///         coin flip over the previous block hash, which neither player
    ///         controls at join time.
    function joinGame(uint256 gameId) external {
        Game storage g = _games[gameId];
        if (g.phase != Phase.Created) revert WrongPhase();
        if (msg.sender == g.player1) revert NotAPlayer();
        g.player2 = msg.sender;
        g.phase = Phase.Placing;
        uint256 flip = uint256(
            keccak256(abi.encodePacked(blockhash(block.number - 1), gameId, msg.sender))
        ) % 2;
        g.turn = flip == 0 ? g.player1 : g.player2;
        emit GameJoined(gameId, msg.sender, g.turn);
    }

    /// @notice Place your ship. `anchorX/anchorY` (0..4) is the ship's first
    ///         cell, `orient` is 0 (horizontal, cells go +x) or 1 (vertical,
    ///         cells go +y). All three values are encrypted inputs.
    function placeShip(
        uint256 gameId,
        externalEuint8 anchorX,
        externalEuint8 anchorY,
        externalEuint8 orient,
        bytes calldata inputProof
    ) external onlyPlayer(gameId) {
        Game storage g = _games[gameId];
        if (g.phase != Phase.Placing) revert WrongPhase();
        Fleet storage fleet = msg.sender == g.player1 ? g.fleet1 : g.fleet2;
        if (fleet.placed) revert AlreadyPlaced();

        euint8 ax = FHE.fromExternal(anchorX, inputProof);
        euint8 ay = FHE.fromExternal(anchorY, inputProof);
        euint8 ori = FHE.fromExternal(orient, inputProof);

        _storeShip(fleet, ax, ay, ori);
        fleet.placed = true;

        _allowFleet(fleet, msg.sender);

        if (g.fleet1.placed && g.fleet2.placed) {
            g.phase = Phase.Playing;
        }
        emit ShipPlaced(gameId, msg.sender);
    }

    /// @notice Fire one encrypted shot at (x, y). Only the shooter and the
    ///         contract know the coordinates; everyone learns HIT/MISS and
    ///         SUNK by publicly decrypting the returned handles.
    function fire(
        uint256 gameId,
        externalEuint8 x,
        externalEuint8 y,
        bytes calldata inputProof
    ) external onlyPlayer(gameId) {
        Game storage g = _games[gameId];
        if (g.phase != Phase.Playing) revert WrongPhase();
        if (msg.sender != g.turn) revert NotYourTurn();
        if (!g.fleet1.placed || !g.fleet2.placed) revert NotPlacedYet();

        address defenderAddr = msg.sender == g.player1 ? g.player2 : g.player1;
        Fleet storage def = msg.sender == g.player1 ? g.fleet2 : g.fleet1;

        euint8 sx = FHE.fromExternal(x, inputProof);
        euint8 sy = FHE.fromExternal(y, inputProof);

        (ebool hit, ebool sunk) = _resolveShot(def, sx, sy, defenderAddr);

        g.lastHit = FHE.makePubliclyDecryptable(hit);
        g.lastSunk = FHE.makePubliclyDecryptable(sunk);
        g.lastShooter = msg.sender;
        g.shots += 1;
        g.turn = defenderAddr;

        emit ShotFired(gameId, msg.sender, ebool.unwrap(g.lastHit), ebool.unwrap(g.lastSunk), g.shots);
    }

    /// @notice Finalize the game once the `sunk` flag publicly decrypts to
    ///         true. The caller supplies the relayer's public-decryption
    ///         result for the last sunk handle; the KMS signatures are
    ///         verified on-chain, so a forged win reverts. Both fleets are
    ///         then revealed for public audit.
    function finalizeGame(uint256 gameId, bytes calldata abiEncodedCleartexts, bytes calldata decryptionProof)
        external
        onlyPlayer(gameId)
    {
        Game storage g = _games[gameId];
        if (g.phase != Phase.Playing) revert WrongPhase();
        if (ebool.unwrap(g.lastSunk) == bytes32(0)) revert NoShotYet();

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = ebool.unwrap(g.lastSunk);
        FHE.checkSignatures(handles, abiEncodedCleartexts, decryptionProof);

        bool sunk = abi.decode(abiEncodedCleartexts, (bool));
        if (!sunk) revert ShipNotSunk();

        g.phase = Phase.Finished;
        g.winner = g.lastShooter;
        _revealFleet(g.fleet1);
        _revealFleet(g.fleet2);
        emit GameFinished(gameId, g.winner);
    }

    /// @notice Concede the game (usable while placing or playing). The
    ///         opponent wins and both fleets are revealed for audit.
    function concedeGame(uint256 gameId) external onlyPlayer(gameId) {
        Game storage g = _games[gameId];
        if (g.phase != Phase.Placing && g.phase != Phase.Playing) revert WrongPhase();
        g.phase = Phase.Finished;
        g.winner = msg.sender == g.player1 ? g.player2 : g.player1;
        _revealFleet(g.fleet1);
        _revealFleet(g.fleet2);
        emit GameFinished(gameId, g.winner);
    }

    // ---- Views ----

    /// @notice Public game state. Encrypted values are returned as handles.
    function getGame(uint256 gameId)
        external
        view
        returns (
            address player1,
            address player2,
            address turn,
            Phase phase,
            address winner,
            address lastShooter,
            uint256 shots,
            bool placed1,
            bool placed2,
            bytes32 lastHitHandle,
            bytes32 lastSunkHandle
        )
    {
        Game storage g = _games[gameId];
        return (
            g.player1,
            g.player2,
            g.turn,
            g.phase,
            g.winner,
            g.lastShooter,
            g.shots,
            g.fleet1.placed,
            g.fleet2.placed,
            ebool.unwrap(g.lastHit),
            ebool.unwrap(g.lastSunk)
        );
    }

    /// @notice Encrypted fleet handles for `player` (anchor, orientation,
    ///         cells, per-cell damage). Only the fleet owner is allowed to
    ///         user-decrypt them; anyone can read the handles.
    function getFleetHandles(uint256 gameId, address player)
        external
        view
        returns (
            bytes32 anchorX,
            bytes32 anchorY,
            bytes32 orient,
            bytes32[SHIP_LEN] memory cellX,
            bytes32[SHIP_LEN] memory cellY,
            bytes32[SHIP_LEN] memory hit
        )
    {
        Fleet storage f = player == _games[gameId].player1 ? _games[gameId].fleet1 : _games[gameId].fleet2;
        for (uint8 i = 0; i < SHIP_LEN; i++) {
            cellX[i] = euint8.unwrap(f.cellX[i]);
            cellY[i] = euint8.unwrap(f.cellY[i]);
            hit[i] = ebool.unwrap(f.hit[i]);
        }
        return (euint8.unwrap(f.anchorX), euint8.unwrap(f.anchorY), euint8.unwrap(f.orient), cellX, cellY, hit);
    }

    // ---- Internal ----

    /// @notice Validate an encrypted placement and derive its 3 cells, all
    ///         under FHE, writing the result straight into storage. A ship is
    ///         contiguous by construction; an invalid placement collapses to
    ///         the (0,0) horizontal ship.
    function _storeShip(Fleet storage fleet, euint8 ax, euint8 ay, euint8 ori) internal {
        (euint8 axC, euint8 ayC, euint8 oriC) = _clampAnchor(ax, ay, ori);
        fleet.anchorX = axC;
        fleet.anchorY = ayC;
        fleet.orient = oriC;
        _deriveCells(fleet, axC, ayC, oriC);
    }

    /// @notice Clamp an encrypted anchor+orientation to a valid ship, or to
    ///         the (0,0) horizontal ship when invalid.
    function _clampAnchor(euint8 ax, euint8 ay, euint8 ori)
        internal
        returns (euint8 axC, euint8 ayC, euint8 oriC)
    {
        ebool isHoriz = FHE.eq(ori, FHE.asEuint8(0));
        ebool isVert = FHE.eq(ori, FHE.asEuint8(1));
        ebool inBoard = FHE.and(
            FHE.le(ax, FHE.asEuint8(GRID_SIZE - 1)),
            FHE.le(ay, FHE.asEuint8(GRID_SIZE - 1))
        );
        ebool horizOk = FHE.and(isHoriz, FHE.le(ax, FHE.asEuint8(GRID_SIZE - SHIP_LEN)));
        ebool vertOk = FHE.and(isVert, FHE.le(ay, FHE.asEuint8(GRID_SIZE - SHIP_LEN)));
        ebool valid = FHE.and(inBoard, FHE.or(horizOk, vertOk));

        axC = FHE.select(valid, ax, FHE.asEuint8(0));
        ayC = FHE.select(valid, ay, FHE.asEuint8(0));
        oriC = FHE.select(valid, ori, FHE.asEuint8(0));
    }

    /// @notice Derive the 3 contiguous cells from a (valid) anchor+orientation.
    function _deriveCells(Fleet storage fleet, euint8 axC, euint8 ayC, euint8 oriC) internal {
        euint8 stepX = FHE.select(FHE.eq(oriC, FHE.asEuint8(0)), FHE.asEuint8(1), FHE.asEuint8(0));
        euint8 stepY = FHE.select(FHE.eq(oriC, FHE.asEuint8(1)), FHE.asEuint8(1), FHE.asEuint8(0));
        for (uint8 i = 0; i < SHIP_LEN; i++) {
            euint8 offset = FHE.asEuint8(i);
            fleet.cellX[i] = FHE.add(axC, FHE.mul(stepX, offset));
            fleet.cellY[i] = FHE.add(ayC, FHE.mul(stepY, offset));
            fleet.hit[i] = FHE.asEbool(false);
        }
    }

    /// @notice Resolve one encrypted shot against a fleet: compare the shot
    ///         against all 3 cells homomorphically, update the per-cell
    ///         damage flags, and return (hit, sunk). The defender's address
    ///         gets decryption rights on the updated damage flags.
    function _resolveShot(Fleet storage def, euint8 sx, euint8 sy, address defenderAddr)
        internal
        returns (ebool hit, ebool sunk)
    {
        hit = FHE.asEbool(false);
        ebool[SHIP_LEN] memory newHit;
        for (uint8 i = 0; i < SHIP_LEN; i++) {
            ebool cellHit = FHE.and(FHE.eq(sx, def.cellX[i]), FHE.eq(sy, def.cellY[i]));
            newHit[i] = FHE.or(def.hit[i], cellHit);
            hit = FHE.or(hit, cellHit);
        }
        sunk = FHE.and(FHE.and(newHit[0], newHit[1]), newHit[2]);
        for (uint8 i = 0; i < SHIP_LEN; i++) {
            def.hit[i] = newHit[i];
            FHE.allowThis(def.hit[i]);
            FHE.allow(def.hit[i], defenderAddr);
        }
    }

    function _allowFleet(Fleet storage fleet, address owner) internal {
        FHE.allowThis(fleet.anchorX);
        FHE.allow(fleet.anchorX, owner);
        FHE.allowThis(fleet.anchorY);
        FHE.allow(fleet.anchorY, owner);
        FHE.allowThis(fleet.orient);
        FHE.allow(fleet.orient, owner);
        for (uint8 i = 0; i < SHIP_LEN; i++) {
            FHE.allowThis(fleet.cellX[i]);
            FHE.allow(fleet.cellX[i], owner);
            FHE.allowThis(fleet.cellY[i]);
            FHE.allow(fleet.cellY[i], owner);
            FHE.allowThis(fleet.hit[i]);
            FHE.allow(fleet.hit[i], owner);
        }
    }

    function _revealFleet(Fleet storage fleet) internal {
        if (!fleet.placed) return;
        fleet.anchorX = FHE.makePubliclyDecryptable(fleet.anchorX);
        fleet.anchorY = FHE.makePubliclyDecryptable(fleet.anchorY);
        fleet.orient = FHE.makePubliclyDecryptable(fleet.orient);
        for (uint8 i = 0; i < SHIP_LEN; i++) {
            fleet.cellX[i] = FHE.makePubliclyDecryptable(fleet.cellX[i]);
            fleet.cellY[i] = FHE.makePubliclyDecryptable(fleet.cellY[i]);
        }
    }
}
