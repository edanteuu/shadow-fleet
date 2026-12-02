# Submission checklist — Zama Season 5: Confidential Gaming

Submit at: https://forms.zama.org (link "Submit here" on the Season 5 page:
https://zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming)
Deadline: **14 Dec 2026 23:59 AOE = 15 Dec 2026 18:59 WIB**.

## Status

- [x] Game designed (DESIGN.md) — Shadow Fleet, confidential Battleship 5×5
- [x] Smart contract written + compiles (contracts/ShadowFleet.sol)
- [x] Mock tests pass (5/5, incl. full game + KMS-verified finalize)
- [x] Frontend built (frontend/dist/, serves 200 incl. FHE wasm)
- [x] Sepolia deploy DONE 2 Dec 2026 (Google Cloud faucet 0.05 ETH, tx
      0x3c61ebb09b218b57b10bedcf180c9c1df0677289fbb7e5e56774e3c7c2d9e112)
- [x] Contract address on Sepolia: **0x3317a05a27Bf0CF4cF4f89769E9Bf034BDd2F648**
      (deploy tx 0x01bcc64a9758fcde59afc5f42f8bbb7487194190cf4807921e2802cc9f37a1f1,
      code confirmed on-chain via eth_getCode)
- [x] Source verification DONE 2 Dec 2026 via Sourcify: full match
      (creationMatch + runtimeMatch), verifiedAt 2026-12-02T02:57:00Z,
      https://repo.sourcify.dev/contracts/full_match/11155111/0x3317a05a27Bf0CF4cF4f89769E9Bf034BDd2F648/
      (Etherscan propagation hit its daily submission limit; Blockscout +
      Routescan verifications also submitted — Etherscan-native retry optional)
- [x] Live Sepolia test PASSES 2 Dec 2026: one full game end-to-end on the
      deployed contract (Game 0 finished, winner = player 2), 1 passing in 17m
      (`npx hardhat test --network sepolia test/ShadowFleetSepolia.ts`)
- [x] CONTRACT_ADDRESS set in frontend/src/config.ts + frontend rebuilt
      (GitHub Pages live 2 Dec 2026: https://edanteuu.github.io/shadow-fleet/,
      repo https://github.com/edanteuu/shadow-fleet)
- [ ] 3-minute video pitch recorded by user (real face/voice — see VIDEO-SCRIPT.md);
      Muse uploads to YouTube URSA after recording
- [ ] X post published by Muse directly (draft: X-POST-DRAFT.md; fill links
      after GitHub Pages is live, verify image + text exactly before posting)
- [ ] Form submitted by Muse directly (after video + X post exist)

## Submission fields (fill after deploy)

- Project name: **Shadow Fleet**
- One-line description: Confidential Battleship on Zama FHEVM — fleets stay
  encrypted, only HIT/MISS is revealed, wins are KMS-verified on-chain.
- Contract (Sepolia): **0x3317a05a27Bf0CF4cF4f89769E9Bf034BDd2F648**
  (https://sepolia.etherscan.io/address/0x3317a05a27Bf0CF4cF4f89769E9Bf034BDd2F648)
- Frontend URL: https://edanteuu.github.io/shadow-fleet/
- GitHub repo: https://github.com/edanteuu/shadow-fleet
- Demo video (3 min, real person): _TBD — user records_
- X post: _TBD — Muse posts directly after Pages live_
- Team: solo — @URSAprotocol
