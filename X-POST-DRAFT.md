# X post draft — Shadow Fleet (English) — FINAL v2, 2 Dec 2026

Post from **@URSAprotocol** on PC Chrome, AFTER the contract is live on
Sepolia and the frontend URL works. Attach the image `assets/shadow-fleet-x.png` to Post 1 (post goes out the night Pages is live; the 3-minute video is uploaded to YouTube later and its link can be added as a Post 4 reply).
Replace the [placeholders] with the real links before posting.
The contest owner **@zama_fhe is mentioned in Post 1 itself** (verified:
@zama_fhe is Zama's long-standing official X handle; if X autocomplete shows
a different verified Zama account at posting time, pick the verified one
and tell Muse).

## Post 1 — main post (attach the 3-min video here)

```
I built Shadow Fleet for @zama_fhe Season 5: Confidential Gaming — Battleship where your fleet stays encrypted.

On a transparent chain it ends in 3 shots. With FHEVM, only HIT or MISS is ever revealed. Live on Sepolia 👇
https://edanteuu.github.io/shadow-fleet/
```

(244 characters by X counting, URL counted as 23 — fits the 280 limit.)

## Post 2 — reply (how it works + links)

```
How Shadow Fleet works:
• Ships are encrypted (euint8) — the contract derives the 3 cells homomorphically, so a ship is contiguous by construction
• A cheating placement collapses to the most predictable ship — no revert, no leak
• Wins are finalized with a KMS-signed proof verified on-chain (FHE.checkSignatures)
• Both fleets are revealed after the game for public audit

Contract: https://sepolia.etherscan.io/address/0x3317a05a27Bf0CF4cF4f89769E9Bf034BDd2F648
Code: https://github.com/edanteuu/shadow-fleet
```

## Post 3 — reply (close)

```
Built solo for the @zama_fhe Developer Program Mainnet Season 5 — a game that only works because its state stays encrypted. Free to play on Sepolia, no funds at stake. 🚢🔒
```

## Image check (done 2 Dec 2026, viewed directly)

- File: `assets/shadow-fleet-x.png` (2048×1059)
- Headline in image: "SHADOW FLEET" + "Battleship where your fleet stays
  encrypted. Only HIT or MISS is revealed." — matches Post 1 text exactly.
- Visual: 5×5 radar grid, red HIT, blue MISS, encrypted ship under water,
  padlock "ENCRYPTED" — matches the game (encrypted fleet, HIT/MISS only).
- The inaccurate "AES-256" footer from the raw generation was cropped out.
