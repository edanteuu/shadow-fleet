import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { ShadowFleet, ShadowFleet__factory } from "../types";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";

type Signers = {
  deployer: HardhatEthersSigner;
  alice: HardhatEthersSigner;
  bob: HardhatEthersSigner;
};

async function deployFixture() {
  const factory = (await ethers.getContractFactory("ShadowFleet")) as ShadowFleet__factory;
  const contract = (await factory.deploy()) as ShadowFleet;
  const address = await contract.getAddress();
  return { contract, address };
}

async function placeShip(
  contract: ShadowFleet,
  address: string,
  signer: HardhatEthersSigner,
  gameId: number,
  ax: number,
  ay: number,
  orient: number,
) {
  const enc = await fhevm
    .createEncryptedInput(address, signer.address)
    .add8(ax)
    .add8(ay)
    .add8(orient)
    .encrypt();
  const tx = await contract
    .connect(signer)
    .placeShip(gameId, enc.handles[0], enc.handles[1], enc.handles[2], enc.inputProof);
  await tx.wait();
}

async function fire(
  contract: ShadowFleet,
  address: string,
  signer: HardhatEthersSigner,
  gameId: number,
  x: number,
  y: number,
) {
  const enc = await fhevm.createEncryptedInput(address, signer.address).add8(x).add8(y).encrypt();
  const tx = await contract.connect(signer).fire(gameId, enc.handles[0], enc.handles[1], enc.inputProof);
  await tx.wait();
}

async function decryptFleet(contract: ShadowFleet, address: string, gameId: number, player: HardhatEthersSigner) {
  const f = await contract.getFleetHandles(gameId, player.address);
  const dec = async (h: string) =>
    fhevm.userDecryptEuint(FhevmType.euint8, h, address, player);
  return {
    anchorX: await dec(f.anchorX),
    anchorY: await dec(f.anchorY),
    orient: await dec(f.orient),
    cellX: [await dec(f.cellX[0]), await dec(f.cellX[1]), await dec(f.cellX[2])],
    cellY: [await dec(f.cellY[0]), await dec(f.cellY[1]), await dec(f.cellY[2])],
    hit: [
      await fhevm.userDecryptEbool(f.hit[0], address, player),
      await fhevm.userDecryptEbool(f.hit[1], address, player),
      await fhevm.userDecryptEbool(f.hit[2], address, player),
    ],
  };
}

describe("ShadowFleet", function () {
  let signers: Signers;
  let contract: ShadowFleet;
  let address: string;

  before(async function () {
    this.timeout(300000);
    const ethSigners: HardhatEthersSigner[] = await ethers.getSigners();
    signers = { deployer: ethSigners[0], alice: ethSigners[1], bob: ethSigners[2] };
  });

  beforeEach(async function () {
    this.timeout(300000);
    if (!fhevm.isMock) {
      console.warn(`This test suite only runs on the FHEVM mock environment`);
      this.skip();
    }
    ({ contract, address } = await deployFixture());
  });

  it("create + join: game is created, starter is one of the players", async function () {
    this.timeout(300000);
    await (await contract.connect(signers.alice).createGame()).wait();
    expect(await contract.gameCount()).to.eq(1);
    await (await contract.connect(signers.bob).joinGame(0)).wait();
    const g = await contract.getGame(0);
    expect(g.player1).to.eq(signers.alice.address);
    expect(g.player2).to.eq(signers.bob.address);
    expect(g.phase).to.eq(1); // Placing
    expect([g.player1, g.player2]).to.include(g.turn);
  });

  it("placeShip derives 3 contiguous cells and the owner can decrypt them", async function () {
    this.timeout(300000);
    await (await contract.connect(signers.alice).createGame()).wait();
    await (await contract.connect(signers.bob).joinGame(0)).wait();
    // Alice: anchor (1,1) horizontal -> (1,1),(2,1),(3,1)
    await placeShip(contract, address, signers.alice, 0, 1, 1, 0);
    // Bob: anchor (2,2) vertical -> (2,2),(2,3),(2,4)
    await placeShip(contract, address, signers.bob, 0, 2, 2, 1);
    const g = await contract.getGame(0);
    expect(g.phase).to.eq(2); // Playing

    const aliceFleet = await decryptFleet(contract, address, 0, signers.alice);
    expect(aliceFleet.anchorX).to.eq(1);
    expect(aliceFleet.anchorY).to.eq(1);
    expect(aliceFleet.orient).to.eq(0);
    expect(aliceFleet.cellX).to.deep.eq([1, 2, 3]);
    expect(aliceFleet.cellY).to.deep.eq([1, 1, 1]);

    const bobFleet = await decryptFleet(contract, address, 0, signers.bob);
    expect(bobFleet.cellX).to.deep.eq([2, 2, 2]);
    expect(bobFleet.cellY).to.deep.eq([2, 3, 4]);
  });

  it("invalid placement is clamped to the (0,0) horizontal ship", async function () {
    this.timeout(300000);
    await (await contract.connect(signers.alice).createGame()).wait();
    await (await contract.connect(signers.bob).joinGame(0)).wait();
    // (4,4) horizontal would run off the board -> clamped to (0,0) horiz.
    await placeShip(contract, address, signers.alice, 0, 4, 4, 0);
    const fleet = await decryptFleet(contract, address, 0, signers.alice);
    expect(fleet.anchorX).to.eq(0);
    expect(fleet.anchorY).to.eq(0);
    expect(fleet.orient).to.eq(0);
    expect(fleet.cellX).to.deep.eq([0, 1, 2]);
    expect(fleet.cellY).to.deep.eq([0, 0, 0]);
  });

  it("full game: miss, three hits, KMS-verified finalize, fleets revealed", async function () {
    this.timeout(600000);
    await (await contract.connect(signers.alice).createGame()).wait();
    await (await contract.connect(signers.bob).joinGame(0)).wait();
    await placeShip(contract, address, signers.alice, 0, 1, 1, 0); // (1,1),(2,1),(3,1)
    await placeShip(contract, address, signers.bob, 0, 2, 2, 1); // (2,2),(2,3),(2,4)

    let g = await contract.getGame(0);
    const starter = g.turn === signers.alice.address ? signers.alice : signers.bob;
    const other = starter === signers.alice ? signers.bob : signers.alice;
    // Enemy of starter: starter shoots at the other's ship.
    const enemyCells: Array<[number, number]> =
      other === signers.alice
        ? [
            [1, 1],
            [2, 1],
            [3, 1],
          ]
        : [
            [2, 2],
            [2, 3],
            [2, 4],
          ];

    // Wrong turn reverts.
    await expect(fire(contract, address, other, 0, 0, 0)).to.be.revertedWithCustomError(
      contract,
      "NotYourTurn",
    );

    // Starter fires a miss at (4,4).
    await fire(contract, address, starter, 0, 4, 4);
    g = await contract.getGame(0);
    expect(await fhevm.publicDecryptEbool(g.lastHitHandle)).to.eq(false);
    expect(await fhevm.publicDecryptEbool(g.lastSunkHandle)).to.eq(false);

    // Finalize before sinking must revert (valid KMS proof, sunk = false).
    {
      const res = await fhevm.publicDecrypt([g.lastSunkHandle]);
      await expect(
        contract.connect(starter).finalizeGame(0, res.abiEncodedClearValues, res.decryptionProof),
      ).to.be.revertedWithCustomError(contract, "ShipNotSunk");
    }

    // Other player wastes a shot (miss at (0,0) — starter's ship is at y=1 / x=2..).
    await fire(contract, address, other, 0, 0, 0);

    // Starter sinks the enemy ship in 3 hits.
    for (const [x, y] of enemyCells) {
      await fire(contract, address, starter, 0, x, y);
      g = await contract.getGame(0);
      expect(await fhevm.publicDecryptEbool(g.lastHitHandle)).to.eq(true);
      // Other player fires a miss in between (except after the last hit).
      if (!(x === enemyCells[2][0] && y === enemyCells[2][1])) {
        await fire(contract, address, other, 0, 4, 0);
      }
    }
    g = await contract.getGame(0);
    expect(await fhevm.publicDecryptEbool(g.lastSunkHandle)).to.eq(true);

    // Defender's own damage flags show all 3 cells hit (user-decrypt).
    const enemyFleet = await decryptFleet(contract, address, 0, other);
    expect(enemyFleet.hit).to.deep.eq([true, true, true]);

    // Finalize with the relayer's public-decryption result + KMS proof.
    const res = await fhevm.publicDecrypt([g.lastSunkHandle]);
    await (await contract.connect(starter).finalizeGame(0, res.abiEncodedClearValues, res.decryptionProof)).wait();
    g = await contract.getGame(0);
    expect(g.phase).to.eq(3); // Finished
    expect(g.winner).to.eq(starter.address);

    // Both fleets are now publicly decryptable (post-game audit).
    const revealed = await fhevm.publicDecryptEuint(FhevmType.euint8, (await contract.getFleetHandles(0, other.address)).anchorX);
    expect(revealed).to.eq(other === signers.alice ? 1 : 2);
  });

  it("concede ends the game and crowns the opponent", async function () {
    this.timeout(300000);
    await (await contract.connect(signers.alice).createGame()).wait();
    await (await contract.connect(signers.bob).joinGame(0)).wait();
    await (await contract.connect(signers.alice).concedeGame(0)).wait();
    const g = await contract.getGame(0);
    expect(g.phase).to.eq(3);
    expect(g.winner).to.eq(signers.bob.address);
  });
});
