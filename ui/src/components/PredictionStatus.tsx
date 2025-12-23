import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPublicClient, http } from 'viem';
import { sepolia } from 'viem/chains';
import { PREDICTION_ABI } from '../config/contract';
import '../styles/PredictionStatus.css';

const TOKENS = [
  { id: 0, label: 'ETH' },
  { id: 1, label: 'BTC' },
  { id: 2, label: 'SOL' },
];

type PredictionStatusProps = {
  address?: string;
  contractAddress: string;
  isContractAddressValid: boolean;
  instance: any;
  refreshKey: number;
  signerPromise?: Promise<any>;
  zamaError: string | null;
  zamaLoading: boolean;
};

type LatestPrice = {
  price: bigint;
  day: bigint;
  isSet: boolean;
};

export function PredictionStatus({
  address,
  contractAddress,
  isContractAddressValid,
  instance,
  refreshKey,
  signerPromise,
  zamaError,
  zamaLoading,
}: PredictionStatusProps) {
  const publicClient = useMemo(
    () =>
      createPublicClient({
        chain: sepolia,
        transport: http('https://eth-sepolia.public.blastapi.io'),
      }),
    [],
  );

  const [currentDay, setCurrentDay] = useState<bigint | null>(null);
  const [latestPrices, setLatestPrices] = useState<Record<number, LatestPrice>>({});
  const [pointsEncrypted, setPointsEncrypted] = useState<string>('');
  const [pointsClear, setPointsClear] = useState<string>('');
  const [pointsStatus, setPointsStatus] = useState('');
  const [isDecryptingPoints, setIsDecryptingPoints] = useState(false);

  const [lookupToken, setLookupToken] = useState('0');
  const [lookupDay, setLookupDay] = useState('');
  const [predictionStatus, setPredictionStatus] = useState('');
  const [predictionResult, setPredictionResult] = useState<{
    priceHandle: string;
    directionHandle: string;
    stake: bigint;
    claimed: boolean;
    exists: boolean;
  } | null>(null);
  const [predictionDecrypted, setPredictionDecrypted] = useState<{ price: string; direction: string } | null>(null);
  const [isDecryptingPrediction, setIsDecryptingPrediction] = useState(false);

  const fetchSnapshot = useCallback(async () => {
    if (!isContractAddressValid) {
      setCurrentDay(null);
      setLatestPrices({});
      setPointsEncrypted('');
      setPointsClear('');
      setPointsStatus('');
      return;
    }

    try {
      setPointsStatus('');
      const addressTyped = contractAddress as `0x${string}`;
      const day = (await publicClient.readContract({
        address: addressTyped,
        abi: PREDICTION_ABI,
        functionName: 'getCurrentDay',
      })) as bigint;

      setCurrentDay(day);

      const latestEntries = await Promise.all(
        TOKENS.map(async (token) => {
          const result = (await publicClient.readContract({
            address: addressTyped,
            abi: PREDICTION_ABI,
            functionName: 'getLatestPrice',
            args: [token.id],
          })) as readonly [bigint, bigint, boolean];
          return [token.id, { price: result[0], day: result[1], isSet: result[2] }] as const;
        }),
      );

      const nextPrices: Record<number, LatestPrice> = {};
      latestEntries.forEach(([tokenId, data]) => {
        nextPrices[tokenId] = data;
      });
      setLatestPrices(nextPrices);

      if (address) {
        const points = (await publicClient.readContract({
          address: addressTyped,
          abi: PREDICTION_ABI,
          functionName: 'getPoints',
          args: [address],
        })) as string;
        setPointsEncrypted(points);
      } else {
        setPointsEncrypted('');
        setPointsClear('');
      }
    } catch (error) {
      console.error('Failed to refresh snapshot:', error);
    }
  }, [address, contractAddress, isContractAddressValid, publicClient]);

  useEffect(() => {
    fetchSnapshot();
  }, [fetchSnapshot, refreshKey]);

  useEffect(() => {
    if (currentDay !== null && lookupDay === '') {
      setLookupDay((currentDay + 1n).toString());
    }
  }, [currentDay, lookupDay]);

  useEffect(() => {
    setPointsClear('');
  }, [pointsEncrypted]);

  useEffect(() => {
    if (!address) {
      setPredictionResult(null);
      setPredictionDecrypted(null);
      setPredictionStatus('');
    }
  }, [address]);

  const decryptHandle = useCallback(
    async (handle: string) => {
      if (!instance || !address || !signerPromise) {
        throw new Error('Wallet and relayer must be connected.');
      }

      const keypair = instance.generateKeypair();
      const handleContractPairs = [
        {
          handle,
          contractAddress,
        },
      ];

      const startTimeStamp = Math.floor(Date.now() / 1000).toString();
      const durationDays = '10';
      const contractAddresses = [contractAddress];

      const eip712 = instance.createEIP712(keypair.publicKey, contractAddresses, startTimeStamp, durationDays);
      const signer = await signerPromise;
      const signature = await signer.signTypedData(
        eip712.domain,
        {
          UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification,
        },
        eip712.message,
      );

      const result = await instance.userDecrypt(
        handleContractPairs,
        keypair.privateKey,
        keypair.publicKey,
        signature.replace('0x', ''),
        contractAddresses,
        address,
        startTimeStamp,
        durationDays,
      );

      return result[handle] ?? '0';
    },
    [address, contractAddress, instance, signerPromise],
  );

  const handleDecryptPoints = async () => {
    if (!pointsEncrypted) {
      setPointsStatus('No encrypted points available yet.');
      return;
    }
    if (pointsEncrypted === '0x0000000000000000000000000000000000000000000000000000000000000000') {
      setPointsClear('0');
      return;
    }
    if (!instance || zamaLoading) {
      setPointsStatus('Encryption service is still initializing.');
      return;
    }
    if (zamaError) {
      setPointsStatus('Encryption service is unavailable.');
      return;
    }

    setIsDecryptingPoints(true);
    setPointsStatus('');

    try {
      const clearValue = await decryptHandle(pointsEncrypted);
      setPointsClear(clearValue.toString());
      setPointsStatus('Decryption complete.');
    } catch (error) {
      setPointsStatus(error instanceof Error ? error.message : 'Failed to decrypt points.');
    } finally {
      setIsDecryptingPoints(false);
    }
  };

  const handleLookupPrediction = async () => {
    if (!lookupDay || !isContractAddressValid) {
      setPredictionStatus('Enter a UTC day index and valid contract address.');
      return;
    }
    if (!/^\d+$/.test(lookupDay)) {
      setPredictionStatus('Day index must be an integer.');
      return;
    }
    if (!address) {
      setPredictionStatus('Connect a wallet to lookup predictions.');
      return;
    }

    setPredictionStatus('');
    setPredictionDecrypted(null);

    try {
      const addressTyped = contractAddress as `0x${string}`;
      const result = (await publicClient.readContract({
        address: addressTyped,
        abi: PREDICTION_ABI,
        functionName: 'getPrediction',
        args: [address, parseInt(lookupToken, 10), BigInt(lookupDay)],
      })) as readonly [string, string, bigint, boolean, boolean];

      setPredictionResult({
        priceHandle: result[0],
        directionHandle: result[1],
        stake: result[2],
        claimed: result[3],
        exists: result[4],
      });
      setPredictionStatus(result[4] ? 'Prediction loaded.' : 'No prediction found for that day.');
    } catch (error) {
      setPredictionStatus(error instanceof Error ? error.message : 'Failed to load prediction.');
    }
  };

  const handleDecryptPrediction = async () => {
    if (!predictionResult || !predictionResult.exists) {
      setPredictionStatus('Load a prediction first.');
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
    if (!address || !signerPromise) {
      setPredictionStatus('Connect a wallet to decrypt.');
      return;
    }

    setIsDecryptingPrediction(true);
    setPredictionStatus('');

    try {
      const keypair = instance.generateKeypair();
      const handleContractPairs = [
        { handle: predictionResult.priceHandle, contractAddress },
        { handle: predictionResult.directionHandle, contractAddress },
      ];
      const startTimeStamp = Math.floor(Date.now() / 1000).toString();
      const durationDays = '10';
      const contractAddresses = [contractAddress];
      const eip712 = instance.createEIP712(keypair.publicKey, contractAddresses, startTimeStamp, durationDays);
      const signer = await signerPromise;
      const signature = await signer.signTypedData(
        eip712.domain,
        { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
        eip712.message,
      );

      const result = await instance.userDecrypt(
        handleContractPairs,
        keypair.privateKey,
        keypair.publicKey,
        signature.replace('0x', ''),
        contractAddresses,
        address,
        startTimeStamp,
        durationDays,
      );

      const price = result[predictionResult.priceHandle] ?? '0';
      const directionRaw = result[predictionResult.directionHandle] ?? '0';
      const directionLabel = directionRaw === '1' ? 'Higher' : directionRaw === '2' ? 'Lower' : 'Unknown';

      setPredictionDecrypted({ price, direction: directionLabel });
      setPredictionStatus('Decryption complete.');
    } catch (error) {
      setPredictionStatus(error instanceof Error ? error.message : 'Failed to decrypt prediction.');
    } finally {
      setIsDecryptingPrediction(false);
    }
  };

  const renderLatest = (tokenId: number) => {
    const data = latestPrices[tokenId];
    if (!data || !data.isSet) {
      return 'Not set yet';
    }
    return `${data.price.toString()} (day ${data.day.toString()})`;
  };

  return (
    <section className="status-grid">
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">Market snapshot</h3>
          <p className="panel-subtitle">Latest on-chain prices and the current UTC day index.</p>
        </div>
        <div className="status-list">
          <div className="status-row">
            <span>Current day</span>
            <strong>{currentDay !== null ? currentDay.toString() : 'N/A'}</strong>
          </div>
          {TOKENS.map((token) => (
            <div className="status-row" key={token.id}>
              <span>{token.label} latest</span>
              <strong>{renderLatest(token.id)}</strong>
            </div>
          ))}
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">Your encrypted points</h3>
          <p className="panel-subtitle">Points remain encrypted until you decrypt them locally.</p>
        </div>
        <div className="status-list">
          <div className="status-row">
            <span>Encrypted handle</span>
            <strong className="mono">{pointsEncrypted ? `${pointsEncrypted.slice(0, 12)}...` : 'N/A'}</strong>
          </div>
          <div className="status-row">
            <span>Decrypted points (wei)</span>
            <strong>{pointsClear || 'N/A'}</strong>
          </div>
        </div>
        <button className="button ghost" type="button" onClick={handleDecryptPoints} disabled={isDecryptingPoints}>
          {isDecryptingPoints ? 'Decrypting...' : 'Decrypt points'}
        </button>
        {pointsStatus && <p className="hint">{pointsStatus}</p>}
      </div>

      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">Prediction lookup</h3>
          <p className="panel-subtitle">Check your encrypted forecast for a specific day.</p>
        </div>
        <div className="form-grid">
          <label className="field">
            <span>Token</span>
            <select className="input" value={lookupToken} onChange={(event) => setLookupToken(event.target.value)}>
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
              value={lookupDay}
              onChange={(event) => setLookupDay(event.target.value)}
              placeholder={currentDay ? (currentDay + 1n).toString() : '19600'}
            />
          </label>
        </div>
        <div className="button-row">
          <button className="button ghost" type="button" onClick={handleLookupPrediction}>
            Load prediction
          </button>
          <button
            className="button ghost"
            type="button"
            onClick={handleDecryptPrediction}
            disabled={isDecryptingPrediction}
          >
            {isDecryptingPrediction ? 'Decrypting...' : 'Decrypt prediction'}
          </button>
        </div>
        {predictionResult && predictionResult.exists && (
          <div className="status-list">
            <div className="status-row">
              <span>Stake (wei)</span>
              <strong>{predictionResult.stake.toString()}</strong>
            </div>
            <div className="status-row">
              <span>Claimed</span>
              <strong>{predictionResult.claimed ? 'Yes' : 'No'}</strong>
            </div>
            <div className="status-row">
              <span>Decrypted price</span>
              <strong>{predictionDecrypted?.price ?? 'N/A'}</strong>
            </div>
            <div className="status-row">
              <span>Decrypted direction</span>
              <strong>{predictionDecrypted?.direction ?? 'N/A'}</strong>
            </div>
          </div>
        )}
        {predictionStatus && <p className="hint">{predictionStatus}</p>}
      </div>
    </section>
  );
}
