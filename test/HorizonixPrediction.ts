import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { HorizonixPrediction, HorizonixPrediction__factory } from "../types";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { time } from "@nomicfoundation/hardhat-network-helpers";

type Signers = {
  deployer: HardhatEthersSigner;
  alice: HardhatEthersSigner;
  bob: HardhatEthersSigner;
};

async function deployFixture() {
  const factory = (await ethers.getContractFactory("HorizonixPrediction")) as HorizonixPrediction__factory;
  const predictionContract = (await factory.deploy()) as HorizonixPrediction;
  const predictionContractAddress = await predictionContract.getAddress();

  return { predictionContract, predictionContractAddress };
}

describe("HorizonixPrediction", function () {
  let signers: Signers;
  let predictionContract: HorizonixPrediction;
  let predictionContractAddress: string;

  before(async function () {
    const ethSigners: HardhatEthersSigner[] = await ethers.getSigners();
    signers = { deployer: ethSigners[0], alice: ethSigners[1], bob: ethSigners[2] };
  });

  beforeEach(async function () {
    if (!fhevm.isMock) {
      console.warn(`This hardhat test suite cannot run on Sepolia Testnet`);
      this.skip();
    }

    ({ predictionContract, predictionContractAddress } = await deployFixture());
  });

  it("returns zero points before any prediction", async function () {
    const encryptedPoints = await predictionContract.getPoints(signers.alice.address);
    expect(encryptedPoints).to.eq(ethers.ZeroHash);
  });

  it("awards points when prediction direction matches", async function () {
    const currentDay = await predictionContract.getCurrentDay();
    const targetDay = currentDay + 1n;

    const encryptedInput = await fhevm
      .createEncryptedInput(predictionContractAddress, signers.alice.address)
      .add64(100n)
      .add8(1)
      .encrypt();

    const stake = ethers.parseEther("1");
    const tx = await predictionContract
      .connect(signers.alice)
      .placePrediction(0, encryptedInput.handles[0], encryptedInput.handles[1], encryptedInput.inputProof, {
        value: stake,
      });
    await tx.wait();

    await time.increase(24 * 60 * 60 + 1);
    await predictionContract.connect(signers.deployer).setDailyPrice(0, 200n);

    const claimTx = await predictionContract.connect(signers.alice).claimPrediction(0, targetDay);
    await claimTx.wait();

    const encryptedPoints = await predictionContract.getPoints(signers.alice.address);
    const clearPoints = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      encryptedPoints,
      predictionContractAddress,
      signers.alice,
    );

    expect(clearPoints).to.eq(stake);
  });

  it("does not award points when prediction direction is wrong", async function () {
    const currentDay = await predictionContract.getCurrentDay();
    const targetDay = currentDay + 1n;

    const encryptedInput = await fhevm
      .createEncryptedInput(predictionContractAddress, signers.alice.address)
      .add64(200n)
      .add8(1)
      .encrypt();

    const stake = ethers.parseEther("0.5");
    const tx = await predictionContract
      .connect(signers.alice)
      .placePrediction(0, encryptedInput.handles[0], encryptedInput.handles[1], encryptedInput.inputProof, {
        value: stake,
      });
    await tx.wait();

    await time.increase(24 * 60 * 60 + 1);
    await predictionContract.connect(signers.deployer).setDailyPrice(0, 100n);

    const claimTx = await predictionContract.connect(signers.alice).claimPrediction(0, targetDay);
    await claimTx.wait();

    const encryptedPoints = await predictionContract.getPoints(signers.alice.address);
    if (encryptedPoints === ethers.ZeroHash) {
      expect(encryptedPoints).to.eq(ethers.ZeroHash);
      return;
    }

    const clearPoints = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      encryptedPoints,
      predictionContractAddress,
      signers.alice,
    );

    expect(clearPoints).to.eq(0n);
  });
});
