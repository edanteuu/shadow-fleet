# Deploying Shadow Fleet to Sepolia

## 1. Deployer wallet (already created — dev only, testnet)

- Address: `0x9CD7F6EF72D673E983388Bc12945F810d199B9f7`
- Mnemonic + address: `~/workspace/hackathons/zama-season5/.env.deployer` (mode 600,
  gitignored via `*.env`). **Never commit it, never reuse it on mainnet.**
- This wallet was generated fresh for this project. It holds no funds yet.

## 2. Fund it with Sepolia ETH

The deploy + one full test game needs roughly **0.2–0.3 Sepolia ETH** across the
two test accounts (FHE operations are gas-heavy). Fund the deployer address
above, then send ~0.1 Sepolia ETH to the second account derived from the same
mnemonic (`m/44'/60'/0'/0/1` — Hardhat will show it as signer #2).

Faucet options (try in order; all are free, some need a login):

1. **Google Cloud Web3 faucet** — https://cloud.google.com/application/web3/faucet/ethereum-sepolia
   (Google account, 0.05 Sepolia ETH/day)
2. **Alchemy Sepolia faucet** — https://sepoliafaucet.com (free Alchemy account)
3. **QuickNode faucet** — https://faucet.quicknode.com/ethereum/sepolia
4. **PoW faucet (no account)** — https://sepolia-faucet.pk910.de — mines Sepolia
   ETH in the browser by proof-of-work; slowest but needs no login.

> ⚠️ Status 28 Nov 2026: the live RPC/faucet check from this VM hit a
> user-approval timeout before it could confirm Sepolia connectivity, so the
> deploy has NOT run yet. Retry the steps below (they need that approval) or
> run them from any machine with Sepolia RPC access.

## 3. Deploy

```bash
cd ~/workspace/hackathons/zama-season5
# Load the deployer mnemonic (from .env.deployer) and pick an RPC:
export MNEMONIC="$(grep MNEMONIC= .env.deployer | cut -d= -f2-)"
export SEPOLIA_RPC_URL="https://ethereum-sepolia-rpc.publicnode.com"
# (or use Infura: set INFURA_API_KEY and omit SEPOLIA_RPC_URL)

npx hardhat deploy --network sepolia
# -> prints: ShadowFleet contract: 0x...
```

Record the address in `frontend/src/config.ts` (`CONTRACT_ADDRESS`) and in
`SUBMIT.md`, then verify on Etherscan:

```bash
npx hardhat verify --network sepolia <CONTRACT_ADDRESS>
# needs ETHERSCAN_API_KEY: npx hardhat vars set ETHERSCAN_API_KEY
```

## 4. Live test (full game on Sepolia)

```bash
npx hardhat test --network sepolia test/ShadowFleetSepolia.ts
```

Needs both signer accounts funded (see §2). Takes several minutes.

## 5. Frontend

```bash
cd frontend
npm install
npm run build   # -> dist/
npm run dev     # local preview at http://localhost:5173
```

Deploy `dist/` to any static host (GitHub Pages, Netlify, Vercel). Set
`CONTRACT_ADDRESS` in `frontend/src/config.ts` before building.
