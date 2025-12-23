import { useMemo, useState } from 'react';
import { Contract, isAddress, parseEther } from 'ethers';
import { PREDICTION_ABI } from '../config/contract';
import '../styles/PredictionActions.css';

const TOKENS = [
  { id: 0, label: 'ETH' },
  { id: 1, label: 'BTC' },
  { id: 2, label: 'SOL' },
];

type PredictionActionsProps = {
  address?: string;
  chainMismatch: boolean;
  contractAddress: string;
  isContractAddressValid: boolean;
  instance: any;
  signerPromise?: Promise<any>;
  zamaError: string | null;
  zamaLoading: boolean;
  onActionComplete: () => void;
};

export function PredictionActions({
  address,
  chainMismatch,
  contractAddress,
  isContractAddressValid,
  instance,
  signerPromise,
  zamaError,
  zamaLoading,
  onActionComplete,
}: PredictionActionsProps) {
  const [priceToken, setPriceToken] = useState('0');
  const [priceValue, setPriceValue] = useState('');
  const [priceStatus, setPriceStatus] = useState('');
  const [isUpdatingPrice, setIsUpdatingPrice] = useState(false);

  const [predictionToken, setPredictionToken] = useState('0');
  const [predictionPrice, setPredictionPrice] = useState('');
  const [predictionDirection, setPredictionDirection] = useState('1');
  const [predictionStake, setPredictionStake] = useState('');
  const [predictionStatus, setPredictionStatus] = useState('');
  const [isPlacingPrediction, setIsPlacingPrediction] = useState(false);

  const [claimToken, setClaimToken] = useState('0');
  const [claimDay, setClaimDay] = useState('');
  const [claimStatus, setClaimStatus] = useState('');
  const [isClaiming, setIsClaiming] = useState(false);

  const canWrite = useMemo(() => {
    return !!address && isContractAddressValid && isAddress(contractAddress) && !chainMismatch;
  }, [address, chainMismatch, contractAddress, isContractAddressValid]);

  const handleSetPrice = async () => {
    if (!canWrite || !signerPromise) {
      setPriceStatus('Connect a wallet on Sepolia and enter a valid contract address.');
      return;
    }
    if (!priceValue) {
      setPriceStatus('Enter a price for the selected token.');
      return;
    }
    if (!/^\d+$/.test(priceValue)) {
      setPriceStatus('Price must be an integer.');
      return;
    }

    setIsUpdatingPrice(true);
    setPriceStatus('');

    try {
      const price = BigInt(priceValue);
      const signer = await signerPromise;
      const contract = new Contract(contractAddress, PREDICTION_ABI, signer);
      const tx = await contract.setDailyPrice(parseInt(priceToken, 10), price);
      setPriceStatus(`Transaction sent: ${tx.hash.slice(0, 10)}...`);
      await tx.wait();
      setPriceStatus('Price updated. Daily record locked in.');
      onActionComplete();
    } catch (error) {
      setPriceStatus(error instanceof Error ? error.message : 'Failed to update price.');
    } finally {
      setIsUpdatingPrice(false);
    }
  };

  const handlePlacePrediction = async () => {
    if (!canWrite || !signerPromise) {
      setPredictionStatus('Connect a wallet on Sepolia and enter a valid contract address.');
      return;
    }
    if (!instance || zamaLoading) {
      setPredictionStatus('Encryption service is still initializing.');
      return;
    }
    if (zamaError) {
      setPredictionStatus('Encryption service is unavailable.');
      return;
    }
    if (!predictionPrice || !predictionStake) {
      setPredictionStatus('Enter both a predicted price and stake.');
      return;
    }
    if (!/^\d+$/.test(predictionPrice)) {
      setPredictionStatus('Predicted price must be an integer.');
      return;
    }

    setIsPlacingPrediction(true);
    setPredictionStatus('');

    try {
      const price = BigInt(predictionPrice);
      const direction = parseInt(predictionDirection, 10);
      const stakeWei = parseEther(predictionStake);
      if (stakeWei <= 0n) {
        setPredictionStatus('Stake must be greater than zero.');
        setIsPlacingPrediction(false);
        return;
      }

      const input = instance.createEncryptedInput(contractAddress, address);
      input.add64(price);
      input.add8(direction);
      const encryptedInput = await input.encrypt();

      const signer = await signerPromise;
      const contract = new Contract(contractAddress, PREDICTION_ABI, signer);
      const tx = await contract.placePrediction(
        parseInt(predictionToken, 10),
        encryptedInput.handles[0],
        encryptedInput.handles[1],
        encryptedInput.inputProof,
        { value: stakeWei },
      );
      setPredictionStatus(`Prediction sent: ${tx.hash.slice(0, 10)}...`);
      await tx.wait();
      setPredictionStatus('Prediction locked. Confirm after the next UTC update.');
      onActionComplete();
    } catch (error) {
      setPredictionStatus(error instanceof Error ? error.message : 'Failed to submit prediction.');
    } finally {
      setIsPlacingPrediction(false);
    }
  };

  const handleClaim = async () => {
    if (!canWrite || !signerPromise) {
      setClaimStatus('Connect a wallet on Sepolia and enter a valid contract address.');
      return;
    }
    if (!claimDay) {
      setClaimStatus('Enter the UTC day index to confirm.');
      return;
    }
    if (!/^\d+$/.test(claimDay)) {
      setClaimStatus('Day index must be an integer.');
      return;
    }

    setIsClaiming(true);
    setClaimStatus('');

    try {
      const day = BigInt(claimDay);
      const signer = await signerPromise;
      const contract = new Contract(contractAddress, PREDICTION_ABI, signer);
      const tx = await contract.claimPrediction(parseInt(claimToken, 10), day);
      setClaimStatus(`Confirmation sent: ${tx.hash.slice(0, 10)}...`);
      await tx.wait();
      setClaimStatus('Confirmation complete. Points updated if correct.');
      onActionComplete();
    } catch (error) {
      setClaimStatus(error instanceof Error ? error.message : 'Failed to confirm prediction.');
    } finally {
      setIsClaiming(false);
    }
  };

  return (
    <section className="panel-grid">
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">Daily price update</h3>
          <p className="panel-subtitle">Owner-only action at UTC 00:00.</p>
        </div>
        <div className="form-grid">
          <label className="field">
            <span>Token</span>
            <select className="input" value={priceToken} onChange={(event) => setPriceToken(event.target.value)}>
              {TOKENS.map((token) => (
                <option key={token.id} value={token.id}>
                  {token.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Price (integer)</span>
            <input
              className="input"
              type="number"
              min="0"
              step="1"
              value={priceValue}
              onChange={(event) => setPriceValue(event.target.value)}
              placeholder="2150"
            />
          </label>
        </div>
        <button className="button primary" type="button" onClick={handleSetPrice} disabled={isUpdatingPrice}>
          {isUpdatingPrice ? 'Updating...' : 'Update price'}
        </button>
        <p className="hint">Prices use integer formatting (for example, USD price * 100).</p>
        {priceStatus && <p className="hint">{priceStatus}</p>}
      </div>

      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">Place prediction</h3>
          <p className="panel-subtitle">Encrypted price + direction for the next UTC day.</p>
        </div>
        <div className="form-grid">
          <label className="field">
            <span>Token</span>
            <select
              className="input"
              value={predictionToken}
              onChange={(event) => setPredictionToken(event.target.value)}
            >
              {TOKENS.map((token) => (
                <option key={token.id} value={token.id}>
                  {token.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Predicted price</span>
            <input
              className="input"
              type="number"
              min="0"
              step="1"
              value={predictionPrice}
              onChange={(event) => setPredictionPrice(event.target.value)}
              placeholder="2300"
            />
          </label>
          <label className="field">
            <span>Direction</span>
            <select
              className="input"
              value={predictionDirection}
              onChange={(event) => setPredictionDirection(event.target.value)}
            >
              <option value="1">Higher than target</option>
              <option value="2">Lower than target</option>
            </select>
          </label>
          <label className="field">
            <span>Stake (ETH)</span>
            <input
              className="input"
              type="number"
              min="0"
              step="0.0001"
              value={predictionStake}
              onChange={(event) => setPredictionStake(event.target.value)}
              placeholder="0.05"
            />
          </label>
        </div>
        <button className="button primary" type="button" onClick={handlePlacePrediction} disabled={isPlacingPrediction}>
          {isPlacingPrediction ? 'Encrypting...' : 'Encrypt & submit'}
        </button>
        <p className="hint">Predictions target the next UTC day and use integer prices.</p>
        {predictionStatus && <p className="hint">{predictionStatus}</p>}
      </div>

      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">Confirm prediction</h3>
          <p className="panel-subtitle">Claim once the day's price has been recorded.</p>
        </div>
        <div className="form-grid">
          <label className="field">
            <span>Token</span>
            <select className="input" value={claimToken} onChange={(event) => setClaimToken(event.target.value)}>
              {TOKENS.map((token) => (
                <option key={token.id} value={token.id}>
                  {token.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>UTC day index</span>
            <input
              className="input"
              type="number"
              min="0"
              step="1"
              value={claimDay}
              onChange={(event) => setClaimDay(event.target.value)}
              placeholder="19600"
            />
          </label>
        </div>
        <button className="button primary" type="button" onClick={handleClaim} disabled={isClaiming}>
          {isClaiming ? 'Confirming...' : 'Confirm result'}
        </button>
        {claimStatus && <p className="hint">{claimStatus}</p>}
      </div>
    </section>
  );
}
