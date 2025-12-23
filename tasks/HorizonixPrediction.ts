import { FhevmType } from "@fhevm/hardhat-plugin";
import { task } from "hardhat/config";
import type { TaskArguments } from "hardhat/types";

function parseToken(value: string): number {
  const token = parseInt(value, 10);
  if (!Number.isInteger(token) || token < 0 || token > 2) {
    throw new Error("Argument --token must be 0 (ETH), 1 (BTC), or 2 (SOL)");
  }
  return token;
}

function parseDirection(value: string): number {
  const direction = parseInt(value, 10);
  if (!Number.isInteger(direction) || (direction !== 1 && direction !== 2)) {
    throw new Error("Argument --direction must be 1 (higher) or 2 (lower)");
  }
  return direction;
}

task("task:address", "Prints the HorizonixPrediction address").setAction(async function (_taskArguments: TaskArguments, hre) {
  const { deployments } = hre;
  const prediction = await deployments.get("HorizonixPrediction");
  console.log("HorizonixPrediction address is " + prediction.address);
});

task("task:current-day", "Prints the current UTC day index")
  .addOptionalParam("address", "Optionally specify the HorizonixPrediction contract address")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments } = hre;
    const deployment = taskArguments.address
      ? { address: taskArguments.address }
      : await deployments.get("HorizonixPrediction");
    const prediction = await ethers.getContractAt("HorizonixPrediction", deployment.address);
    const day = await prediction.getCurrentDay();
    console.log(`Current day: ${day}`);
  });

task("task:set-price", "Sets today's price for a token")
  .addOptionalParam("address", "Optionally specify the HorizonixPrediction contract address")
  .addParam("token", "Token index: 0 (ETH), 1 (BTC), 2 (SOL)")
  .addParam("price", "Price as uint64 integer")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments } = hre;
    const token = parseToken(taskArguments.token);
    const price = BigInt(taskArguments.price);

    const deployment = taskArguments.address
      ? { address: taskArguments.address }
      : await deployments.get("HorizonixPrediction");
    const [signer] = await ethers.getSigners();
    const prediction = await ethers.getContractAt("HorizonixPrediction", deployment.address);

    const tx = await prediction.connect(signer).setDailyPrice(token, price);
    console.log(`Wait for tx:${tx.hash}...`);
    const receipt = await tx.wait();
    console.log(`tx:${tx.hash} status=${receipt?.status}`);
  });

task("task:place-prediction", "Places a prediction for tomorrow's price")
  .addOptionalParam("address", "Optionally specify the HorizonixPrediction contract address")
  .addParam("token", "Token index: 0 (ETH), 1 (BTC), 2 (SOL)")
  .addParam("price", "Predicted price as uint64 integer")
  .addParam("direction", "Direction: 1 (higher) or 2 (lower)")
  .addParam("stake", "Stake amount in ETH (decimal)")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments, fhevm } = hre;
    const token = parseToken(taskArguments.token);
    const direction = parseDirection(taskArguments.direction);
    const price = BigInt(taskArguments.price);
    const stakeWei = ethers.parseEther(taskArguments.stake);

    await fhevm.initializeCLIApi();

    const deployment = taskArguments.address
      ? { address: taskArguments.address }
      : await deployments.get("HorizonixPrediction");
    const [signer] = await ethers.getSigners();
    const prediction = await ethers.getContractAt("HorizonixPrediction", deployment.address);

    const encryptedInput = await fhevm
      .createEncryptedInput(deployment.address, signer.address)
      .add64(price)
      .add8(direction)
      .encrypt();

    const tx = await prediction
      .connect(signer)
      .placePrediction(
        token,
        encryptedInput.handles[0],
        encryptedInput.handles[1],
        encryptedInput.inputProof,
        { value: stakeWei },
      );
    console.log(`Wait for tx:${tx.hash}...`);
    const receipt = await tx.wait();
    console.log(`tx:${tx.hash} status=${receipt?.status}`);
  });

task("task:claim", "Claims a prediction for a given day")
  .addOptionalParam("address", "Optionally specify the HorizonixPrediction contract address")
  .addParam("token", "Token index: 0 (ETH), 1 (BTC), 2 (SOL)")
  .addParam("day", "UTC day index to claim")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments } = hre;
    const token = parseToken(taskArguments.token);
    const day = parseInt(taskArguments.day, 10);
    if (!Number.isInteger(day)) {
      throw new Error("Argument --day must be an integer");
    }

    const deployment = taskArguments.address
      ? { address: taskArguments.address }
      : await deployments.get("HorizonixPrediction");
    const [signer] = await ethers.getSigners();
    const prediction = await ethers.getContractAt("HorizonixPrediction", deployment.address);

    const tx = await prediction.connect(signer).claimPrediction(token, day);
    console.log(`Wait for tx:${tx.hash}...`);
    const receipt = await tx.wait();
    console.log(`tx:${tx.hash} status=${receipt?.status}`);
  });

task("task:decrypt-points", "Decrypts the caller's encrypted points balance")
  .addOptionalParam("address", "Optionally specify the HorizonixPrediction contract address")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments, fhevm } = hre;

    await fhevm.initializeCLIApi();

    const deployment = taskArguments.address
      ? { address: taskArguments.address }
      : await deployments.get("HorizonixPrediction");
    const [signer] = await ethers.getSigners();
    const prediction = await ethers.getContractAt("HorizonixPrediction", deployment.address);

    const encryptedPoints = await prediction.getPoints(signer.address);
    if (encryptedPoints === ethers.ZeroHash) {
      console.log("Encrypted points: 0x0");
      console.log("Clear points    : 0");
      return;
    }

    const clearPoints = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      encryptedPoints,
      deployment.address,
      signer,
    );

    console.log(`Encrypted points: ${encryptedPoints}`);
    console.log(`Clear points    : ${clearPoints}`);
  });
