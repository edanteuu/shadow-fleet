# Video pitch — Shadow Fleet (3 minutes, REAL face + voice) — v2, 2 Dec 2026

**Rule from Zama (official page, re-checked 2 Dec 2026): real-person pitch
only — AI-generated video or voice will NOT be considered.** So you record
this yourself on your PC. Muse prepared everything else.

Target length: **2:45** (hard max 3:00). Language: English (read the lines
below; short sentences, speak slowly). Your face must be on camera at least
at the start; after that, screen + your voice is fine.

## Before you press record (setup, PC)

1. PC, Chrome: open the Shadow Fleet frontend URL (Muse gives it after
   deploy) and MetaMask on the **Sepolia** network, with a little Sepolia
   ETH (Muse will tell you how — free faucet, no real money).
2. Open a second Chrome profile or a second MetaMask account for the
   "opponent" wallet, so you can play both sides in the demo.
3. Screen recorder: use OBS Studio or the Windows Game Bar (Win+G) —
   record the Chrome window + your microphone. Test 10 seconds first and
   listen back: your voice must be clear.
4. Keep this script open on the side. Do NOT show any seed phrase, private
   key, or password on screen.

## Shot list + script (read the quoted lines)

### Shot 1 — 0:00–0:20 — Your face on camera, then the game title screen
> "Hi, I'm Ditya, and this is Shadow Fleet — Battleship that only works
> because it's encrypted. On a normal blockchain, Battleship is broken:
> every ship is public, so the game ends in three shots. I fixed that
> with Zama FHEVM."

### Shot 2 — 0:20–1:00 — Create a game + place your ship (show the two boards)
Click: **Create game** → wait for the game ID → in the opponent window,
**Join** with that ID → back in your window, click an anchor cell, pick
horizontal/vertical, confirm the placement.
> "Two players, a five-by-five grid, one three-cell ship each. I place my
> ship — and watch: the coordinates are encrypted in my browser before
> they ever touch the chain. My opponent can't see my fleet. I can't see
> theirs. The only thing either of us ever learns is HIT or MISS."

### Shot 3 — 1:00–2:00 — Fire 3–4 shots live (one MISS, then HITs)
Click a cell on the enemy board → confirm in MetaMask → wait for the
result. Do one miss first, then hits. Narrate each result:
> "That shot was encrypted too. The contract compared it against the enemy
> ship under fully homomorphic encryption, and only revealed HIT. It never
> learns where I aimed. And my opponent never learns where their ship was
> hit — only I see the damage on my own board, through a decryption that
> only I can do."

### Shot 4 — 2:00–2:40 — Sink the ship + Finalize (show the proof + fleets revealed)
Fire the last hit → click **Finalize** → show both fleets revealed on
screen. If time is tight, you may cut the waiting time in editing, but
keep your voice continuous.
> "Three fairness guarantees. One: ships are committed before the first
> shot — nobody can move. Two: the contract derives the ship's cells
> itself, so a ship is contiguous by construction — and a cheating
> placement collapses to the most predictable ship on the board. Three:
> the win isn't trusted, it's proven — the game only ends when the
> KMS-signed proof verifies on-chain. Then both fleets are revealed, so
> anyone can audit the game."

### Shot 5 — 2:40–2:55 — Close (your face again if possible)
> "Shadow Fleet is live on Sepolia — smart contract plus frontend, free
> to play, no funds at stake. Links are in the post. Thanks for watching."

## After recording

1. Watch it once: face + voice are really you, under 3:00, no secrets on
   screen, the HIT/MISS moments are visible.
2. Upload to YouTube as **Unlisted** (title: "Shadow Fleet — Confidential
   Battleship on Zama FHEVM"), copy the link, send it to Muse in this
   chat. Muse then prepares the X post and the submission form with you,
   one step at a time.
