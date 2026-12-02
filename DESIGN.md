# Shadow Fleet — a confidential Battleship on Zama FHEVM

**Zama Developer Program Mainnet Season 5: Confidential Gaming**
Prize pool: 5,000 cUSDT (1st 2,500 / 2nd 1,500 / 3rd 1,000). Deadline: 14 Dec 2026 23:59 AOE.
Submission: smart contract + frontend on Sepolia, docs, 3-minute real-person video pitch, one X post.

## The game

Two players, 5×5 grid each, one 3-cell ship each. Players alternate firing one
encrypted shot per turn. A shot reports only **HIT** or **MISS** — never where the
enemy ship is. Sink all 3 cells of the enemy ship to win.

Why this game *only* works with confidentiality: on a transparent chain both
fleets would be public and the game would be over in 3 shots — whoever shoots
first wins by aiming at the known cells. Here the fleets stay encrypted for the
whole game, so the game is actually a game: hunt, pattern, and deduction.

## What stays encrypted, what is revealed

| Data | State | Who can see it |
|---|---|---|
| Ship anchor (x, y) + orientation | `euint8`, never decrypted during play | Only its owner (user-decrypt) |
| Ship cells (derived homomorphically) | `euint8` | Only its owner |
| Per-cell damage flags | `ebool` | Only the fleet owner (user-decrypt) |
| Each shot's coordinates | `euint8` input, never stored in plaintext | Only the shooter (kept in their browser) |
| HIT / MISS of each shot | `ebool` → publicly decryptable | Everyone (it is the game feedback) |
| SUNK (all 3 cells hit) | `ebool` → publicly decryptable | Everyone |
| Turn, phase, players, winner, shot count | Plaintext | Everyone |
| Both fleets after the game ends | Made publicly decryptable at finalization | Everyone — post-game audit |

## Fairness

1. **Commitment before play.** Both ships are placed (encrypted) before the
   first shot is fired. Nobody can move a ship after seeing shots.
2. **Cheat-proof placement, enforced homomorphically.** A ship is submitted as
   an encrypted anchor + orientation; the 3 cells are *derived on-chain* from
   those two values, so a ship is contiguous by construction — a player cannot
   submit 3 scattered cells. Validity (`anchor ≤ 4`, and `anchor ≤ 2` along the
   ship's axis) is computed under encryption; an invalid placement is
   *clamped by `FHE.select` to the (0,0)-horizontal ship* instead of reverting
   (you cannot branch on an encrypted boolean). Cheating therefore only
   produces the most predictable ship on the board.
3. **Verifiable coin flip for first move.** At join time the starter is picked
   by `keccak256(blockhash(prev block), gameId, joiner) % 2`. Neither player
   controls the block their join lands in, and anyone can recompute it.
4. **No hidden information advantage.** The shooter never learns *where* a
   hit landed on the enemy ship (only HIT/MISS); the defender never learns
   where the shot was fired from. Each side only learns what the rules say
   they may learn.
5. **On-chain randomness is available** (`FHE.randEuint8`) and used in the
   design notes for future modes; the current 2-player duel needs no dice.
6. **Win finalization is KMS-verified, not trusted.** To end the game, anyone
   submits the relayer's public-decryption result for the `sunk` flag together
   with its KMS proof; the contract calls `FHE.checkSignatures`, which reverts
   unless threshold KMS signers attested that exact cleartext. A forged "I
   won" transaction cannot pass. The winner is always the last shooter, and
   the loser cannot stall forever — the defender can also concede, and the
   public HIT log plus the post-game fleet reveal let anyone audit the result.
7. **No house, no funds at stake.** Free to play (Sepolia gas only); nothing
   to rug, no token, no admin key, no upgradeability.

## How a round flows

1. Player 1 creates a game → Player 2 joins (starter is drawn).
2. Each player places a ship: pick an anchor cell + orientation on their own
   board. The coordinates are encrypted in the browser (relayer SDK) and the
   contract derives + validates the 3 cells under FHE.
3. Players alternate firing: pick a cell on the enemy board → encrypted shot →
   contract compares it homomorphically against the 3 enemy cells → HIT/MISS
   and SUNK are publicly decrypted (relayer) and shown to both players.
4. The defender sees damage on their own board by user-decrypting their own
   per-cell hit flags (EIP-712 signed, only they can).
5. When SUNK decrypts to `true`, anyone calls `finalizeGame` with the KMS
   proof → winner recorded on-chain, both fleets revealed for audit.

## Tech

- Solidity 0.8.27, `@fhevm/solidity` **0.11.1**, `ZamaEthereumConfig`
  (template `fhevm-hardhat-template` 0.4.1, `@fhevm/hardhat-plugin` 0.4.2,
  `@zama-fhe/relayer-sdk` 0.4.1, Hardhat 2.28.6, ethers 6.16, Node ≥ 20).
- Contract: `contracts/ShadowFleet.sol`. Tests: `test/ShadowFleet.ts`
  (mock FHEVM) + `test/ShadowFleetSepolia.ts` (live Sepolia).
- Frontend: `frontend/` (Vite + TypeScript, ethers v6, relayer-sdk) — connect
  wallet, create/join, place ship, fire, live HIT/MISS, finalize, reveal.
- Network: Sepolia (chain 11155111). No mainnet funds, no KYC, no paywall.

## What is NOT in scope (honest limitations)

- No rematch / timeout forfeits yet (a game where a player abandons placement
  stays open; a future version adds a block-deadline + forfeit).
- No spectator mode (anyone can read public state, but there is no lobby UI).
- No wager/prize pool inside the game — the Season 5 prize is the reward.
- Shot history is kept in each player's browser (localStorage); the chain
  deliberately never stores shot coordinates in plaintext.
