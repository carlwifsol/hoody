import React, { useEffect, useState } from 'react';
import { EphemeralWalletManager } from '../utils/EphemeralWalletManager';

interface EphemeralWalletModalProps {
  isOpen: boolean;
  onClose: () => void;
  onWalletStateChanged?: (publicKey: string | null) => void;
}

export const EphemeralWalletModal: React.FC<EphemeralWalletModalProps> = ({
  isOpen,
  onClose,
  onWalletStateChanged,
}) => {
  const [activePublicKey, setActivePublicKey] = useState<string | null>(null);
  const [savedWallets, setSavedWallets] = useState<string[]>([]);
  const [selectedWallet, setSelectedWallet] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [exportedKey, setExportedKey] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const refreshWallets = async () => {
    const wallets = await EphemeralWalletManager.listLocalWallets();
    setSavedWallets(wallets);
    setSelectedWallet((current) => wallets.includes(current) ? current : (wallets[0] ?? ''));
    setIsCreating(wallets.length === 0);
  };

  useEffect(() => {
    if (!isOpen) return;
    void refreshWallets();
    setActivePublicKey(EphemeralWalletManager.getActivePublicKey());
    setMessage(null);
    setExportedKey(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const requirePassphrase = (): boolean => {
    if (passphrase.length >= 6) return true;
    setMessage('PIN/passphrase must be at least 6 characters.');
    return false;
  };

  const handleCreate = async () => {
    if (!requirePassphrase() || isBusy) return;
    setIsBusy(true);
    try {
      const { publicKey } = await EphemeralWalletManager.createAndRegisterWallet(passphrase);
      setActivePublicKey(publicKey);
      setPassphrase('');
      setIsCreating(false);
      setMessage('Encrypted Solana wallet created and unlocked.');
      onWalletStateChanged?.(publicKey);
      await refreshWallets();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not create Solana wallet.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleUnlock = async () => {
    if (!selectedWallet || !requirePassphrase() || isBusy) return;
    setIsBusy(true);
    try {
      const keypair = await EphemeralWalletManager.unlockWallet(selectedWallet, passphrase);
      const publicKey = keypair.publicKey.toBase58();
      setActivePublicKey(publicKey);
      setPassphrase('');
      setMessage('Solana wallet unlocked for this session.');
      onWalletStateChanged?.(publicKey);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not unlock Solana wallet.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleExport = async () => {
    if (!activePublicKey || !requirePassphrase() || isBusy) return;
    setIsBusy(true);
    try {
      setExportedKey(await EphemeralWalletManager.exportPrivateKeyBase58(activePublicKey, passphrase));
      setPassphrase('');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not export private key.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleLock = () => {
    EphemeralWalletManager.lock();
    setActivePublicKey(null);
    setExportedKey(null);
    setMessage('Solana wallet locked and private key cleared from memory.');
    onWalletStateChanged?.(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 font-mono text-slate-100" role="dialog" aria-modal="true" aria-labelledby="solana-wallet-title">
      <div className="w-full max-w-lg rounded-2xl border border-cyan-500/30 bg-[#0a0f1d] shadow-[0_0_40px_rgba(0,240,255,0.15)]">
        <div className="h-1.5 w-full rounded-t-2xl bg-gradient-to-r from-cyan-500 via-emerald-400 to-indigo-500" />
        <div className="space-y-4 p-6">
          <div className="flex items-start justify-between border-b border-slate-800 pb-3">
            <div><h3 id="solana-wallet-title" className="text-base font-bold text-white">Solana Session Wallet</h3><p className="text-xs text-slate-400">Client-side AES-GCM encrypted Solana keypair</p></div>
            <button type="button" onClick={onClose} className="text-xs text-slate-400 hover:text-white">Close</button>
          </div>
          {message && <p className="rounded border border-cyan-500/30 bg-cyan-950/30 p-3 text-xs text-cyan-200">{message}</p>}
          {activePublicKey ? (
            <div className="space-y-3">
              <p className="rounded border border-emerald-500/30 bg-emerald-950/20 p-3 break-all text-xs text-emerald-200">{activePublicKey}</p>
              {exportedKey ? <p className="rounded border border-amber-500/40 bg-black/50 p-3 break-all text-xs text-amber-300">{exportedKey}</p> : <div className="flex gap-2"><input type="password" value={passphrase} onChange={(event) => setPassphrase(event.target.value)} placeholder="Confirm PIN to export" className="min-w-0 flex-1 rounded border border-slate-700 bg-[#070b16] px-3 py-2 text-xs" /><button type="button" onClick={() => void handleExport()} disabled={isBusy} className="rounded bg-slate-800 px-3 py-2 text-xs">Export</button></div>}
              <button type="button" onClick={handleLock} className="w-full rounded border border-rose-800/60 bg-rose-950/40 py-2 text-xs font-bold text-rose-300">Lock Solana Wallet</button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex rounded border border-slate-800 p-1 text-xs"><button type="button" onClick={() => setIsCreating(false)} disabled={!savedWallets.length} className={`w-1/2 rounded py-2 ${!isCreating ? 'bg-cyan-500 text-black' : 'text-slate-400'}`}>Unlock saved</button><button type="button" onClick={() => setIsCreating(true)} className={`w-1/2 rounded py-2 ${isCreating ? 'bg-cyan-500 text-black' : 'text-slate-400'}`}>Create Solana wallet</button></div>
              {!isCreating && <select value={selectedWallet} onChange={(event) => setSelectedWallet(event.target.value)} className="w-full rounded border border-slate-700 bg-[#070b16] px-3 py-2 text-xs">{savedWallets.map((wallet) => <option key={wallet} value={wallet}>{wallet.slice(0, 10)}...{wallet.slice(-6)}</option>)}</select>}
              <input type="password" value={passphrase} onChange={(event) => setPassphrase(event.target.value)} placeholder="PIN/passphrase (minimum 6 characters)" className="w-full rounded border border-slate-700 bg-[#070b16] px-3 py-2 text-xs" />
              <button type="button" onClick={() => void (isCreating ? handleCreate() : handleUnlock())} disabled={isBusy} className="w-full rounded bg-cyan-500 py-3 text-xs font-bold text-black">{isBusy ? 'Working...' : isCreating ? 'Create encrypted Solana wallet' : 'Unlock Solana wallet'}</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default EphemeralWalletModal;
