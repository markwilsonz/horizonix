import { ethers, deployments, fhevm } from "hardhat";
import { expect } from "chai";
import { HorizonixPrediction } from "../types";

describe("HorizonixPredictionSepolia", function () {
  let predictionContract: HorizonixPrediction;

  before(async function () {
    if (fhevm.isMock) {
      console.warn(`This hardhat test suite can only run on Sepolia Testnet`);
      this.skip();
    }

    try {
      const deployment = await deployments.get("HorizonixPrediction");
      predictionContract = await ethers.getContractAt("HorizonixPrediction", deployment.address);
    } catch (e) {
      (e as Error).message += ". Call 'npx hardhat deploy --network sepolia'";
      throw e;
    }
  });

  it("reads current day and latest price metadata", async function () {
    const day = await predictionContract.getCurrentDay();
    expect(typeof day).to.eq("bigint");

    const [price, latestDay, isSet] = await predictionContract.getLatestPrice(0);
    expect(typeof latestDay).to.eq("bigint");
    expect(typeof isSet).to.eq("boolean");
    expect(typeof price).to.eq("bigint");
  });
});
