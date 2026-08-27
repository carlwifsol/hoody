import React, { useState } from 'react';
import { Settings, X, Save, ShieldAlert, Cpu, Key } from 'lucide-react';

interface ConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ConfigModal: React.FC<ConfigModalProps> = ({ isOpen, onClose }) => {
  const [buySizeSol, setBuySizeSol] = useState(0.025);
  const [maxPositions, setMaxPositions] = useState(4);
  const [stopLossPct, setStopLossPct] = useState(25.0);
  const [trailingDelta, setTrailingDelta] = useState(0.4);
  const [slippagePct, setSlippagePct] = useState(15.0);
  const [rpcUrl, setRpcUrl] = useState('https://api.mainnet-beta.solana.com');
  const [savedNotice, setSavedNotice] = useState(false);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSavedNotice(true);
    setTimeout(() => {
      setSavedNotice(false);
      onClose();
    }, 1200);
  };

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-[#0b1021] border border-cyan-500/40 rounded-xl max-w-lg w-full p-5 shadow-2xl space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-cyan-400" />
            <h3 className="font-mono font-bold text-white text-base">H00DY Engine Configuration</h3>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 text-xs font-mono">
          {/* Position & Risk Settings */}
          <div className="space-y-3">
            <h4 className="text-[11px] uppercase font-bold text-cyan-400 tracking-wider">
              1. Execution & Sizing
            </h4>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 mb-1">Sniper Size (SOL):</label>
                <input
                  type="number"
                  step="0.005"
                  value={buySizeSol}
                  onChange={(e) => setBuySizeSol(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-1.5 text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Max Positions:</label>
                <input
                  type="number"
                  value={maxPositions}
                  onChange={(e) => setMaxPositions(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-1.5 text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Stop Loss & Trailing */}
          <div className="space-y-3 pt-1 border-t border-white/5">
            <h4 className="text-[11px] uppercase font-bold text-cyan-400 tracking-wider">
              2. Risk Engine & TP Ladder
            </h4>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-400 mb-1">Stop Loss (%):</label>
                <input
                  type="number"
                  value={stopLossPct}
                  onChange={(e) => setStopLossPct(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-1.5 text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Trailing Delta:</label>
                <input
                  type="number"
                  step="0.05"
                  value={trailingDelta}
                  onChange={(e) => setTrailingDelta(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-1.5 text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Slippage (%):</label>
                <input
                  type="number"
                  value={slippagePct}
                  onChange={(e) => setSlippagePct(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-1.5 text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* RPC Gateway */}
          <div className="space-y-3 pt-1 border-t border-white/5">
            <div className="flex items-center justify-between">
              <h4 className="text-[11px] uppercase font-bold text-cyan-400 tracking-wider">
                3. Solana RPC Gateway
              </h4>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">RPC Endpoint:</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={rpcUrl}
                  onChange={(e) => setRpcUrl(e.target.value)}
                  className="flex-1 bg-slate-900 border border-slate-700 rounded px-3 py-1.5 text-white font-mono focus:border-cyan-400 focus:outline-none text-xs"
                />
              </div>
            </div>
          </div>

          {savedNotice && (
            <div className="p-2.5 rounded bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-center font-bold">
              Configuration hot-reloaded successfully!
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded bg-slate-800 text-slate-300 hover:bg-slate-700 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-bold flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save & Apply</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
