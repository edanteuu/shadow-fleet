// Shadow Fleet — frontend configuration.
// After deploying to Sepolia, paste the contract address here and rebuild.
export const CONTRACT_ADDRESS: string = "0x3317a05a27Bf0CF4cF4f89769E9Bf034BDd2F648"; // Sepolia deployment, 2 Dec 2026
export const SEPOLIA_CHAIN_ID = 11155111;
export const GRID_SIZE = 5;
export const EXPLORER_TX = (hash: string) => `https://sepolia.etherscan.io/tx/${hash}`;
export const EXPLORER_ADDRESS = (addr: string) => `https://sepolia.etherscan.io/address/${addr}`;
