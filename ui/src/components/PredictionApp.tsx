import { useMemo, useState } from 'react';
import { useAccount, useChainId } from 'wagmi';
import { isAddress } from 'ethers';
import { Header } from './Header';
import { PredictionActions } from './PredictionActions';
import { PredictionStatus } from './PredictionStatus';
import { DEFAULT_CONTRACT_ADDRESS } from '../config/contract';
import { useZamaInstance } from '../hooks/useZamaInstance';
import { useEthersSigner } from '../hooks/useEthersSigner';
import '../styles/PredictionApp.css';

const SEPOLIA_CHAIN_ID = 11155111;
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

export function PredictionApp() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { instance, isLoading: zamaLoading, error: zamaError } = useZamaInstance();
  const signerPromise = useEthersSigner();
  const [contractAddress, setContractAddress] = useState(DEFAULT_CONTRACT_ADDRESS);
  const [refreshKey, setRefreshKey] = useState(0);

  const isContractAddressValid = useMemo(
    () => isAddress(contractAddress) && contractAddress.toLowerCase() !== ZERO_ADDRESS,
    [contractAddress],
  );
  const chainMismatch = isConnected && chainId !== SEPOLIA_CHAIN_ID;

  return (
    <div className="app-shell">
      <Header />
      <main className="main">
        <section className="hero">
          <div className="hero-card">
            <p className="eyebrow">Encrypted Price Arena</p>
            <h2 className="hero-title">Predict tomorrow. Earn encrypted points.</h2>
            <p className="hero-subtitle">
              Submit your ETH/BTC/SOL forecasts with Zama encryption, lock in your stake, and confirm after the daily
              UTC price update.
            </p>
            <div className="hero-meta">
              <div className="meta-pill">
                <span className="meta-label">Network</span>
                <span>{chainMismatch ? 'Wrong network' : 'Sepolia'}</span>
              </div>
              <div className="meta-pill">
                <span className="meta-label">Wallet</span>
                <span>{address ? `${address.slice(0, 6)}...${address.slice(-4)}` : 'Not connected'}</span>
              </div>
              <div className="meta-pill">
                <span className="meta-label">Relayer</span>
                <span>{zamaLoading ? 'Connecting' : zamaError ? 'Unavailable' : 'Ready'}</span>
              </div>
            </div>
          </div>
          <div className="hero-art">
            <div className="orb orb-one" />
            <div className="orb orb-two" />
            <div className="orb orb-three" />
          </div>
        </section>

        <section className="panel contract-panel">
          <div>
            <h3 className="panel-title">Contract access</h3>
            <p className="panel-subtitle">Paste the deployed HorizonixPrediction address (Sepolia).</p>
          </div>
          <div className="contract-input">
            <input
              className="input"
              placeholder="0x..."
              value={contractAddress}
              onChange={(event) => setContractAddress(event.target.value.trim())}
            />
            <button
              className="button ghost"
              onClick={() => setRefreshKey((prev) => prev + 1)}
              type="button"
            >
              Refresh data
            </button>
          </div>
          <div className={`hint ${isContractAddressValid ? 'hint-ok' : 'hint-warn'}`}>
            {isContractAddressValid ? 'Contract address looks valid.' : 'Enter a valid Sepolia address.'}
          </div>
        </section>

        <PredictionActions
          address={address}
          chainMismatch={chainMismatch}
          contractAddress={contractAddress}
          isContractAddressValid={isContractAddressValid}
          instance={instance}
          signerPromise={signerPromise}
          zamaError={zamaError}
          zamaLoading={zamaLoading}
          onActionComplete={() => setRefreshKey((prev) => prev + 1)}
        />

        <PredictionStatus
          address={address}
          contractAddress={contractAddress}
          isContractAddressValid={isContractAddressValid}
          instance={instance}
          refreshKey={refreshKey}
          signerPromise={signerPromise}
          zamaError={zamaError}
          zamaLoading={zamaLoading}
        />
      </main>
    </div>
  );
}
