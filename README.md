# Horizonix

Horizonix is an encrypted daily price prediction arena for ETH, BTC, and SOL built on Zama FHEVM. Users submit a
price + direction forecast for tomorrow, lock in an ETH stake, and later confirm the result to receive encrypted
points when they are correct. Only the daily price is public; all user predictions and points remain encrypted.

## What problem this solves

Traditional prediction games leak user forecasts, allow copy-trading, and enable front-running. Horizonix keeps the
prediction itself hidden on-chain while still enforcing a transparent, auditable settlement flow. This makes it
possible to run a simple, daily market game without exposing participants or their strategies.

## Advantages

- Privacy by default: predictions and points are stored as encrypted values on-chain (FHE).
- Simple daily cadence: one price per token per day, and one prediction per user per token per day.
- Transparent settlement: price updates and claims are public, predictable, and auditable.
- Self-custodied decryption: users decrypt their own predictions and points locally via the Zama relayer.
- Minimal trust surface: only the daily price feed is centralized; everything else is enforced by the contract.

## How the system works

1. The owner records the daily price for each token at UTC 00:00 (one update per token per day).
2. Users submit an encrypted prediction for tomorrow's price and choose a direction:
   - `1` = higher than target price
   - `2` = lower than target price
3. Users stake ETH when submitting their prediction (the stake stays in the contract).
4. After the next day's price is recorded, users call `claimPrediction` for that day.
5. If the direction is correct, the user earns encrypted points equal to the ETH stake (in wei).
6. Users can decrypt their points and stored predictions locally using the relayer and their wallet signature.

Time is tracked on-chain using `block.timestamp / 1 days`, so day indices are UTC-based.

## Project scope and behavior

- Supported tokens: ETH, BTC, SOL.
- Prediction target: always the next UTC day (`currentDay + 1`).
- Prices are stored as `uint64` integers (choose a fixed format, for example USD * 100).
- One prediction per user, per token, per day.
- Price can be recorded only once per token per day.
- Points are stored as encrypted `euint64` per user. They are not transferable and are not an ERC20 token.
- Stakes are not refunded; the contract owner can withdraw collected ETH.

## Architecture overview

- Smart contract: `HorizonixPrediction.sol` on FHEVM.
- Owner workflow: daily price updates and optional withdrawals.
- User workflow: encrypt prediction, stake ETH, and claim after the price is recorded.
- Frontend: React + Vite + RainbowKit + wagmi with viem reads and ethers writes.
- Encryption/decryption: Zama relayer SDK for FHE encrypted inputs and user decryptions.

## Tech stack

- Solidity + FHEVM (Zama) for encrypted computation
- Hardhat + hardhat-deploy for compilation, testing, and deployment
- TypeScript for scripts, tasks, and tests
- React + Vite for the frontend
- viem for read-only contract calls
- ethers for contract writes
- RainbowKit + wagmi for wallet connections
- Zama relayer SDK for encryption and decryption

## Repository structure

```
contracts/              FHEVM smart contracts
deploy/                 Hardhat deployment scripts
tasks/                  Hardhat custom tasks
test/                   Contract test suites
ui/                     React frontend
docs/                   Zama documentation references
```

## Contract interface summary

Owner-only:
- `setDailyPrice(token, price)` records the daily price once per day.
- `transferOwnership(newOwner)` changes the owner.
- `withdraw(recipient, amount)` withdraws ETH from the contract.

User flows:
- `placePrediction(token, encryptedPrice, encryptedDirection, proof)` submits a prediction for the next day.
- `claimPrediction(token, day)` confirms the result once the price is recorded.
- `getPrediction(user, token, day)` reads encrypted handles for a given prediction.
- `getPoints(user)` reads the encrypted points balance.
- `getLatestPrice(token)` returns the latest price and day metadata.
- `getCurrentDay()` returns the current UTC day index.

Direction encoding:
- `1` = predicted price is higher than the daily price
- `2` = predicted price is lower than the daily price

## Local development (contracts)

Prerequisites:
- Node.js 20+
- npm

Install dependencies (root):
```bash
npm install
```

Compile and test with the local FHEVM mock:
```bash
npm run compile
npm run test
```

Start a local node and deploy:
```bash
npm run chain
npm run deploy:localhost
```

Note: the frontend is designed for Sepolia and does not use localhost.

## Sepolia deployment

Create a `.env` file in the project root with:
```
INFURA_API_KEY=...
PRIVATE_KEY=...
ETHERSCAN_API_KEY=...   # optional
```

Deploy:
```bash
npm run deploy:sepolia
```

Run the Sepolia smoke test:
```bash
npm run test:sepolia
```

Important:
- Deployment uses `PRIVATE_KEY` (no mnemonic).
- The deployment artifacts are stored under `deployments/sepolia`.

## Frontend usage (Sepolia)

Install dependencies:
```bash
cd ui
npm install
```

Start the dev server:
```bash
npm run dev
```

Frontend setup checklist:
1. Copy the ABI from `deployments/sepolia` into `ui/src/config/contract.ts`.
2. Paste the deployed contract address into the UI "Contract access" input.
3. Connect a wallet on Sepolia.
4. Use the relayer connection to encrypt predictions and decrypt results.

Notes:
- The UI uses a public Sepolia RPC endpoint for reads.
- The UI does not use environment variables or local storage.

## Hardhat task reference

Get the deployed contract address:
```bash
npx hardhat task:address --network sepolia
```

Get the current UTC day index:
```bash
npx hardhat task:current-day --network sepolia
```

Set today's price (owner only):
```bash
npx hardhat task:set-price --network sepolia --token 0 --price 215000
```

Place a prediction (encrypts inputs):
```bash
npx hardhat task:place-prediction --network sepolia --token 0 --price 230000 --direction 1 --stake 0.05
```

Claim a prediction:
```bash
npx hardhat task:claim --network sepolia --token 0 --day 19600
```

Decrypt points via CLI:
```bash
npx hardhat task:decrypt-points --network sepolia
```

Token IDs:
- `0` = ETH
- `1` = BTC
- `2` = SOL

## Design decisions and trade-offs

- Centralized price updates are simple and auditable, but they rely on the owner for data integrity.
- Stakes are recorded in ETH but only points are rewarded; this keeps points private and non-transferable.
- The UI uses viem for reads and ethers for writes to keep contract interactions explicit and reliable.
- Predictions are always for the next day; this removes ambiguity and simplifies settlement.

## Security notes

- Only the owner can set prices and withdraw contract ETH.
- Each token/day can be set once; updates are immutable.
- Encryption proofs are validated by FHEVM; plaintext never appears on-chain.
- Users must connect their wallet to decrypt any encrypted values.

## Future roadmap

- Integrate decentralized price oracles with signed data.
- Add multi-day prediction windows and configurable horizons.
- Add on-chain reward tokens or point redemption mechanics.
- Support more assets and configurable precision per asset.
- Add analytics dashboards for daily participation and accuracy trends.
- Introduce role-based operators for price updates with audit trails.

## Documentation

- `docs/zama_llm.md` for smart contract FHEVM usage
- `docs/zama_doc_relayer.md` for relayer and frontend encryption flows

## License

BSD-3-Clause-Clear. See `LICENSE`.
