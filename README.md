# Shadow Fleet — Confidential Battleship on Zama FHEVM

**Zama Developer Program Mainnet Season 5: Confidential Gaming.**
Prize pool: 5,000 cUSDT (1st 2,500 / 2nd 1,500 / 3rd 1,000). Deadline: 14 Dec 2026 23:59 AOE.

Two players hide a 3-cell ship on a 5×5 grid and alternate firing encrypted
shots. Only HIT/MISS (and SUNK) are ever revealed — the fleets stay encrypted
until the game ends. On a transparent chain this game would be over in 3 shots;
here, confidentiality *is* the game.

## Quick links

- Season 5 page: https://zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming
- Design (confidentiality + fairness): [DESIGN.md](DESIGN.md)
- Deploy guide: [DEPLOY.md](DEPLOY.md)
- Submission checklist: [SUBMIT.md](SUBMIT.md)
- Contract: [contracts/ShadowFleet.sol](contracts/ShadowFleet.sol)
- Frontend: [frontend/](frontend/)

## How to play

1. Connect MetaMask on **Sepolia**.
2. Create a game (or join one by ID) — the first shooter is drawn by a
   verifiable coin flip over the previous block hash.
3. Place your ship: click an anchor cell, pick horizontal/vertical. The anchor
   + orientation are encrypted in your browser; the contract derives the 3
   cells homomorphically and clamps invalid placements to the (0,0) ship.
4. Fire encrypted shots at the enemy board. Each shot publicly decrypts to
   HIT or MISS only. Your own fleet's damage is visible to you via
   user-decryption (EIP-712); the enemy never learns where you shot.
5. Sink all 3 cells, then **Finalize**: the win is verified on-chain from the
   KMS public-decryption proof (`FHE.checkSignatures`). Both fleets are then
   revealed for public audit. (Or concede at any time.)

## What is encrypted

| Data | Visibility |
|---|---|
| Ship anchor + orientation, ship cells, per-cell damage | Owner only (user-decrypt) |
| Shot coordinates | Shooter only (browser localStorage; never on-chain plaintext) |
| HIT / MISS / SUNK per shot | Public (game feedback) |
| Turn, phase, players, winner, shot count | Public |
| Both fleets after the game | Public (post-game audit) |

## Tech

- Solidity 0.8.27, `@fhevm/solidity` **0.11.1**, `ZamaEthereumConfig`
  (from `fhevm-hardhat-template` 0.4.1, `@fhevm/hardhat-plugin` 0.4.2,
  `@zama-fhe/relayer-sdk` 0.4.1, Hardhat 2.28.6, ethers 6.16, Node ≥ 20).
- No tokens, no admin keys, no upgradeability, no funds at stake — Sepolia
  gas only.

## Develop

```bash
npm install
npm run compile          # compile contracts
npm test                 # mock FHEVM tests (5 tests, full game incl. KMS finalize)
```

Deploy + live test: see [DEPLOY.md](DEPLOY.md).

```bash
cd frontend && npm install && npm run build   # -> dist/ (static, any host)
npm run dev                                    # local preview
```

Set the deployed address in `frontend/src/config.ts` before building.

## Tests

- `test/ShadowFleet.ts` — mock FHEVM: create/join, ship derivation, invalid
  placement clamp, full game (miss → 3 hits → KMS-verified finalize →
  fleet reveal), concede. **5 passing.**
- `test/ShadowFleetSepolia.ts` — same flow live on Sepolia (run after deploy;
  needs both test accounts funded, several minutes).

## Known limitations

- No rematch or abandonment timeout yet (a game where a player never places
  stays open; a future version adds a block-deadline forfeit).
- No spectator/lobby UI.
- Shot history lives in each player's browser by design (the chain must never
  see shot coordinates in plaintext).
