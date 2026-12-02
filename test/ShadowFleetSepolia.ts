import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm, deployments } from "hardhat";
import { ShadowFleet } from "../types";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";

/**
 * Live Sepolia test — run AFTER deploying:
 *   npx hardhat deploy --network sepolia
 *   npx hardhat test --network sepolia test/ShadowFleetSepolia.ts
 *
 * Both signers[0] (Alice) and signers[1] (Bob) need Sepolia ETH for gas.
 * FHE operations are gas-heavy; fund each with ~0.1 Sepolia ETH to be safe.
 * The full game takes several minutes on Sepolia (relayer round-trips).
 */
describe("ShadowFleetSepolia", function () {
  let alice: HardhatEthersSigner;
  let bob: HardhatEthersSigner;
  let contract: ShadowFleet;
  let address: string;

  before(async function () {
    if (fhevm.isMock) {
      console.warn(`This test suite only runs on Sepolia Testnet`);
      this.skip();
    }
    const deployment = await deployments.get("ShadowFleet");
    address = deployment.address;
    contract = await ethers.getContractAt("ShadowFleet", address);
    const signers = await ethers.getSigners();
    alice = signers[0];
    bob = signers[1];
    console.log(`ShadowFleet=${address} alice=${alice.address} bob=${bob.address}`);
  });

  async function placeShip(signer: HardhatEthersSigner, gameId: number, ax: number, ay: number, orient: number) {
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

  async function fire(signer: HardhatEthersSigner, gameId: number, x: number, y: number) {
    const enc = await fhevm.createEncryptedInput(address, signer.address).add8(x).add8(y).encrypt();
    const tx = await contract.connect(signer).fire(gameId, enc.handles[0], enc.handles[1], enc.inputProof);
    await tx.wait();
  }

  it("plays one full game end-to-end on Sepolia", async function () {
    this.timeout(30 * 60 * 1000);
    const gameId = Number(await contract.gameCount());
    await (await contract.connect(alice).createGame()).wait();
    await (await contract.connect(bob).joinGame(gameId)).wait();

    await placeShip(alice, gameId, 1, 1, 0); // (1,1),(2,1),(3,1)
    await placeShip(bob, gameId, 2, 2, 1); // (2,2),(2,3),(2,4)
    let g = await contract.getGame(gameId);
    expect(g.phase).to.eq(2); // Playing

    const starter = g.turn === alice.address ? alice : bob;
    const other = starter === alice ? bob : alice;
    const enemyCells: Array<[number, number]> =
      other === alice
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

    // Starter misses once, other misses once, then starter sinks the ship.
    await fire(starter, gameId, 4, 4);
    g = await contract.getGame(gameId);
    expect(await fhevm.publicDecryptEbool(g.lastHitHandle)).to.eq(false);

    await fire(other, gameId, 0, 0);
    for (let i = 0; i < enemyCells.length; i++) {
      const [x, y] = enemyCells[i];
      await fire(starter, gameId, x, y);
      g = await contract.getGame(gameId);
      expect(await fhevm.publicDecryptEbool(g.lastHitHandle)).to.eq(true);
      if (i < enemyCells.length - 1) await fire(other, gameId, 4, 0);
    }
    g = await contract.getGame(gameId);
    expect(await fhevm.publicDecryptEbool(g.lastSunkHandle)).to.eq(true);

    const res = await fhevm.publicDecrypt([g.lastSunkHandle]);
    await (
      await contract.connect(starter).finalizeGame(gameId, res.abiEncodedClearValues, res.decryptionProof)
    ).wait();
    g = await contract.getGame(gameId);
    expect(g.phase).to.eq(3); // Finished
    expect(g.winner).to.eq(starter.address);
    console.log(`Game ${gameId} finished on Sepolia. Winner: ${g.winner}`);
  });
});
