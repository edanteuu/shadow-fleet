import { ethers } from "ethers";
import { createInstance, SepoliaConfig } from "@zama-fhe/relayer-sdk/web";
import type { FhevmInstance } from "@zama-fhe/relayer-sdk/web";
import { SHADOW_FLEET_ABI } from "./abi";
import { CONTRACT_ADDRESS, SEPOLIA_CHAIN_ID, GRID_SIZE, EXPLORER_ADDRESS, EXPLORER_TX } from "./config";

// ---------------------------------------------------------------------------
// Shadow Fleet frontend — Vite + ethers v6 + @zama-fhe/relayer-sdk 0.4.1.
// Flow: connect (Sepolia) -> create/join game -> place encrypted ship ->
// alternate encrypted shots (HIT/MISS publicly decrypted) -> finalize the
// win with the KMS proof -> both fleets revealed for audit.
// Shot coordinates are never stored on-chain in plaintext; each player's own
// shot history lives in their browser localStorage.
// ---------------------------------------------------------------------------

const ZERO_HASH = "0x" + "0".repeat(64);
const PHASES = ["Created", "Placing", "Playing", "Finished"];

declare global {
  interface Window {
    ethereum?: ethers.Eip1193Provider & { on?: (e: string, cb: (...a: unknown[]) => void) => void };
  }
}

const $ = (id: string) => document.getElementById(id) as HTMLElement;
const statusEl = $("status");
const logEl = $("log") as HTMLUListElement;

let provider: ethers.BrowserProvider | null = null;
let signer: ethers.Signer | null = null;
let account = "";
let fhevm: FhevmInstance | null = null;
let contract: ethers.Contract | null = null;
let gameId: number | null = null;
let myAnchor: { x: number; y: number } | null = null;
let horizontal = true;
let target: { x: number; y: number } | null = null;
let myShipCells: Array<[number, number]> = [];
let myDamage: boolean[] = [];
let enemyShipCells: Array<[number, number]> = [];
let lastHandledShot = -1;

type Shot = { x: number; y: number; result: "HIT" | "MISS" | "?" };

function setStatus(msg: string) {
  statusEl.textContent = msg;
}
function log(msg: string) {
  const li = document.createElement("li");
  li.textContent = msg;
  logEl.prepend(li);
}
function shotKey() {
  return `shadowfleet:shots:${gameId}:${account}`;
}
function loadShots(): Shot[] {
  try {
    return JSON.parse(localStorage.getItem(shotKey()) ?? "[]") as Shot[];
  } catch {
    return [];
  }
}
function saveShots(shots: Shot[]) {
  localStorage.setItem(shotKey(), JSON.stringify(shots));
}
function short(addr: string) {
  return addr.slice(0, 6) + "…" + addr.slice(-4);
}

// ---- boards ---------------------------------------------------------------

function renderBoards() {
  const my = $("myBoard");
  const enemy = $("enemyBoard");
  my.innerHTML = "";
  enemy.innerHTML = "";
  const shots = loadShots();
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const b = document.createElement("button");
      b.className = "cell";
      b.dataset.x = String(x);
      b.dataset.y = String(y);
      const isShip = myShipCells.some(([cx, cy]) => cx === x && cy === y);
      const dmgIdx = myShipCells.findIndex(([cx, cy]) => cx === x && cy === y);
      if (isShip) {
        b.classList.add(myDamage[dmgIdx] ? "damaged" : "ship");
        b.textContent = myDamage[dmgIdx] ? "✕" : "■";
      }
      if (myAnchor && myAnchor.x === x && myAnchor.y === y) b.classList.add("selected");
      b.onclick = () => {
        myAnchor = { x, y };
        renderBoards();
      };
      my.appendChild(b);

      const e = document.createElement("button");
      e.className = "cell";
      const shot = shots.find((s) => s.x === x && s.y === y);
      const isEnemyShip = enemyShipCells.some(([cx, cy]) => cx === x && cy === y);
      if (shot?.result === "HIT") {
        e.classList.add("hit");
        e.textContent = "✕";
      } else if (shot?.result === "MISS") {
        e.classList.add("miss");
        e.textContent = "•";
      } else if (isEnemyShip) {
        e.classList.add("ship");
        e.textContent = "■";
      }
      if (target && target.x === x && target.y === y) e.classList.add("selected");
      e.onclick = () => {
        target = { x, y };
        renderBoards();
        updateButtons();
      };
      enemy.appendChild(e);
    }
  }
}

async function updateButtons() {
  const connected = !!signer;
  ($("createBtn") as HTMLButtonElement).disabled = !connected;
  ($("joinBtn") as HTMLButtonElement).disabled = !connected;
  ($("refreshBtn") as HTMLButtonElement).disabled = !connected;
  if (gameId === null || !contract) return;
  try {
    const g = await contract.getGame(gameId);
    const phase = Number(g.phase);
    const isPlayer = g.player1.toLowerCase() === account.toLowerCase() || g.player2.toLowerCase() === account.toLowerCase();
    const myTurn = g.turn.toLowerCase() === account.toLowerCase();
    ($("placeBtn") as HTMLButtonElement).disabled = !(phase === 1 && isPlayer && myShipCells.length === 0);
    ($("fireBtn") as HTMLButtonElement).disabled = !(phase === 2 && myTurn && target !== null);
    ($("finalizeBtn") as HTMLButtonElement).disabled = !(phase === 2 && isPlayer && g.lastSunkHandle !== ZERO_HASH);
    ($("concedeBtn") as HTMLButtonElement).disabled = !((phase === 1 || phase === 2) && isPlayer);
  } catch {
    // ignore transient read errors; refresh will retry
  }
}

// ---- FHEVM helpers --------------------------------------------------------

async function encrypt(values: number[]) {
  if (!fhevm) throw new Error("FHEVM not initialized");
  let input = fhevm.createEncryptedInput(CONTRACT_ADDRESS, account);
  for (const v of values) input = input.add8(v);
  return input.encrypt();
}

async function publicDecryptBool(handle: string): Promise<boolean> {
  if (!fhevm) throw new Error("FHEVM not initialized");
  const res = await fhevm.publicDecrypt([handle]);
  return res.clearValues[handle as `0x${string}`] as boolean;
}

async function userDecryptUint8(handles: string[]): Promise<number[]> {
  if (!fhevm || !signer) throw new Error("Wallet / FHEVM not initialized");
  const keypair = fhevm.generateKeypair();
  const startTimestamp = Math.floor(Date.now() / 1000);
  const durationDays = 1;
  const eip712 = fhevm.createEIP712(keypair.publicKey, [CONTRACT_ADDRESS], startTimestamp, durationDays);
  const signature = await signer.signTypedData(
    eip712.domain,
    { UserDecryptRequestVerification: [...eip712.types.UserDecryptRequestVerification] },
    eip712.message,
  );
  const pairs = handles.map((handle) => ({ handle, contractAddress: CONTRACT_ADDRESS }));
  const res = await fhevm.userDecrypt(
    pairs,
    keypair.privateKey,
    keypair.publicKey,
    signature,
    [CONTRACT_ADDRESS],
    account,
    startTimestamp,
    durationDays,
  );
  return handles.map((h) => Number(res[h as `0x${string}`]));
}

async function userDecryptBool(handles: string[]): Promise<boolean[]> {
  if (!fhevm || !signer) throw new Error("Wallet / FHEVM not initialized");
  const keypair = fhevm.generateKeypair();
  const startTimestamp = Math.floor(Date.now() / 1000);
  const durationDays = 1;
  const eip712 = fhevm.createEIP712(keypair.publicKey, [CONTRACT_ADDRESS], startTimestamp, durationDays);
  const signature = await signer.signTypedData(
    eip712.domain,
    { UserDecryptRequestVerification: [...eip712.types.UserDecryptRequestVerification] },
    eip712.message,
  );
  const pairs = handles.map((handle) => ({ handle, contractAddress: CONTRACT_ADDRESS }));
  const res = await fhevm.userDecrypt(
    pairs,
    keypair.privateKey,
    keypair.publicKey,
    signature,
    [CONTRACT_ADDRESS],
    account,
    startTimestamp,
    durationDays,
  );
  return handles.map((h) => Boolean(res[h as `0x${string}`]));
}

// ---- game state -----------------------------------------------------------

async function loadGame() {
  if (!contract || gameId === null) return;
  const g = await contract.getGame(gameId);
  const phase = Number(g.phase);
  $("gameIdLabel").textContent = `#${gameId}`;
  $("phaseLabel").textContent = `— ${PHASES[phase]}`;
  $("turnLabel").textContent =
    phase === 2
      ? g.turn.toLowerCase() === account.toLowerCase()
        ? "Your turn — fire when ready."
        : `Waiting for ${short(g.turn)} to fire.`
      : phase === 3
        ? `Winner: ${short(g.winner)}`
        : phase === 1
          ? `Players: ${short(g.player1)} vs ${short(g.player2)}. Place your ships.`
          : `Waiting for an opponent to join.`;
  $("gameCount").textContent = String(await contract.gameCount());

  // Latest shot result (public decrypt) — only once per shot count.
  if ((phase === 2 || phase === 3) && Number(g.shots) > 0 && Number(g.shots) !== lastHandledShot) {
    lastHandledShot = Number(g.shots);
    try {
      const hit = await publicDecryptBool(g.lastHitHandle);
      const sunk = await publicDecryptBool(g.lastSunkHandle);
      const shots = loadShots();
      const last = shots[shots.length - 1];
      if (last && last.result === "?") {
        last.result = hit ? "HIT" : "MISS";
        saveShots(shots);
      }
      log(`Shot #${g.shots} by ${short(g.lastShooter)}: ${hit ? "HIT" : "MISS"}${sunk ? " — SHIP SUNK!" : ""}`);
      if (sunk) setStatus("Ship sunk! Finalize the game to record the win on-chain.");
    } catch (e) {
      log(`Could not decrypt the last shot yet (relayer): ${(e as Error).message}`);
    }
  }
  if (phase === 3 && enemyShipCells.length === 0) await revealFleets();
  await loadMyFleet();
  renderBoards();
  await updateButtons();
}

async function loadMyFleet() {
  if (!contract || gameId === null) return;
  try {
    const f = await contract.getFleetHandles(gameId, account);
    if (f.anchorX === ZERO_HASH) return;
    const [ax, ay, ori, cx0, cy0, cx1, cy1, cx2, cy2] = await userDecryptUint8([
      f.anchorX,
      f.anchorY,
      f.orient,
      f.cellX[0],
      f.cellY[0],
      f.cellX[1],
      f.cellY[1],
      f.cellX[2],
      f.cellY[2],
    ]);
    void ax;
    void ay;
    void ori;
    myShipCells = [
      [cx0, cy0],
      [cx1, cy1],
      [cx2, cy2],
    ];
    myDamage = await userDecryptBool([f.hit[0], f.hit[1], f.hit[2]]);
  } catch {
    // Fleet not placed yet, or user-decrypt not available — board stays empty.
  }
}

async function revealFleets() {
  if (!contract || gameId === null || !fhevm) return;
  try {
    const g = await contract.getGame(gameId);
    const handles: string[] = [];
    for (const p of [g.player1, g.player2]) {
      const f = await contract.getFleetHandles(gameId, p);
      handles.push(f.anchorX, f.anchorY, f.orient);
    }
    const res = await fhevm.publicDecrypt(handles);
    const cells: Array<[number, number]> = [];
    for (let i = 0; i < 2; i++) {
      const ax = Number(res.clearValues[handles[i * 3] as `0x${string}`]);
      const ay = Number(res.clearValues[handles[i * 3 + 1] as `0x${string}`]);
      const ori = Number(res.clearValues[handles[i * 3 + 2] as `0x${string}`]);
      for (let k = 0; k < 3; k++) cells.push(ori === 0 ? [ax + k, ay] : [ax, ay + k]);
    }
    // Show the enemy fleet (the opponent's cells); own fleet is already shown.
    const enemy = g.player1.toLowerCase() === account.toLowerCase() ? cells.slice(3) : cells.slice(0, 3);
    enemyShipCells = enemy;
    log("Fleets revealed — anyone can verify the game from the public audit.");
  } catch (e) {
    log(`Reveal failed: ${(e as Error).message}`);
  }
}

// ---- actions --------------------------------------------------------------

async function connect() {
  if (!window.ethereum) {
    setStatus("No wallet found. Install MetaMask, then reload this page.");
    return;
  }
  provider = new ethers.BrowserProvider(window.ethereum);
  const network = await provider.getNetwork();
  if (Number(network.chainId) !== SEPOLIA_CHAIN_ID) {
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0xaa36a7" }],
      });
    } catch {
      setStatus("Please switch MetaMask to Sepolia (chain 11155111) and reconnect.");
      return;
    }
  }
  signer = await provider.getSigner();
  account = await signer.getAddress();
  $("accountLabel").textContent = short(account);
  $("networkLabel").textContent = "Sepolia";
  setStatus("Initializing FHEVM (fetching keys from the relayer)…");
  fhevm = await createInstance({ ...SepoliaConfig, network: window.ethereum, chainId: SEPOLIA_CHAIN_ID });
  contract = new ethers.Contract(CONTRACT_ADDRESS, SHADOW_FLEET_ABI, signer);
  $("gameCount").textContent = String(await contract.gameCount());
  setStatus(`Connected as ${short(account)}. Create a game or join one.`);
  renderBoards();
  await updateButtons();
}

async function createGame() {
  if (!contract) return;
  setStatus("Creating game… (confirm in MetaMask)");
  const tx = await contract.createGame();
  const receipt = await tx.wait();
  const count = Number(await contract.gameCount()) - 1;
  gameId = count;
  $("game").classList.remove("hidden");
  log(`Game #${gameId} created (tx ${tx.hash.slice(0, 10)}…). Share the ID with your opponent.`);
  setStatus(`Game #${gameId} created. Waiting for an opponent to join.`);
  await loadGame();
  void receipt;
}

async function joinGame() {
  if (!contract) return;
  const id = Number(($("joinId") as HTMLInputElement).value);
  if (Number.isNaN(id)) {
    setStatus("Enter a game ID first.");
    return;
  }
  setStatus("Joining game… (confirm in MetaMask)");
  const tx = await contract.joinGame(id);
  await tx.wait();
  gameId = id;
  $("game").classList.remove("hidden");
  log(`Joined game #${id}.`);
  await loadGame();
}

async function placeShip() {
  if (!contract || gameId === null || !myAnchor) return;
  setStatus("Encrypting your ship and placing it… (confirm in MetaMask)");
  const enc = await encrypt([myAnchor.x, myAnchor.y, horizontal ? 0 : 1]);
  const tx = await contract.placeShip(gameId, enc.handles[0], enc.handles[1], enc.handles[2], enc.inputProof);
  await tx.wait();
  log(`Ship placed at anchor (${myAnchor.x},${myAnchor.y}) ${horizontal ? "horizontal" : "vertical"} — encrypted.`);
  setStatus("Ship placed. Waiting for the other player, then the battle starts.");
  await loadGame();
}

async function fire() {
  if (!contract || gameId === null || !target || !fhevm) return;
  setStatus("Encrypting your shot… (confirm in MetaMask)");
  const enc = await encrypt([target.x, target.y]);
  const tx = await contract.fire(gameId, enc.handles[0], enc.handles[1], enc.inputProof);
  setStatus(`Shot fired at (${target.x},${target.y}) — waiting for confirmation…`);
  await tx.wait();
  const shots = loadShots();
  shots.push({ x: target.x, y: target.y, result: "?" });
  saveShots(shots);
  target = null;
  log(`Fired at (${shots[shots.length - 1].x},${shots[shots.length - 1].y}). Decrypting result…`);
  await loadGame();
}

async function finalize() {
  if (!contract || gameId === null || !fhevm) return;
  setStatus("Fetching the KMS proof for the sunk flag…");
  const g = await contract.getGame(gameId);
  const res = await fhevm.publicDecrypt([g.lastSunkHandle]);
  setStatus("Submitting the verified win on-chain… (confirm in MetaMask)");
  const tx = await contract.finalizeGame(gameId, res.abiEncodedClearValues, res.decryptionProof);
  await tx.wait();
  log(`Game finalized — winner recorded on-chain (tx ${tx.hash.slice(0, 10)}…).`);
  await loadGame();
}

async function concede() {
  if (!contract || gameId === null) return;
  setStatus("Conceding… (confirm in MetaMask)");
  const tx = await contract.concedeGame(gameId);
  await tx.wait();
  log("You conceded. The opponent wins.");
  await loadGame();
}

// ---- wiring ---------------------------------------------------------------

$("connectBtn").onclick = () => void connect();
$("createBtn").onclick = () => void createGame();
$("joinBtn").onclick = () => void joinGame();
$("refreshBtn").onclick = () => void loadGame();
$("placeBtn").onclick = () => void placeShip();
$("fireBtn").onclick = () => void fire();
$("finalizeBtn").onclick = () => void finalize();
$("concedeBtn").onclick = () => void concede();
$("orientBtn").onclick = () => {
  horizontal = !horizontal;
  $("orientBtn").textContent = `Orientation: ${horizontal ? "horizontal" : "vertical"}`;
};
$("contractLink").textContent =
  CONTRACT_ADDRESS === "0x0000000000000000000000000000000000000000"
    ? "not deployed yet — see DEPLOY.md"
    : CONTRACT_ADDRESS;
($("contractLink") as HTMLAnchorElement).href =
  CONTRACT_ADDRESS === "0x0000000000000000000000000000000000000000"
    ? "#"
    : EXPLORER_ADDRESS(CONTRACT_ADDRESS);
void EXPLORER_TX;
renderBoards();
