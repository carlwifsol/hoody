import React, { useState } from 'react';
import { Radio, CheckCircle2, AlertCircle, Copy, Check, Terminal, RefreshCw, Zap, Cpu, Activity } from 'lucide-react';
import { PythonBridgeStatus } from '../types';
import { telemetryService } from '../services/TelemetryService';

interface BridgeSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  bridgeStatus: PythonBridgeStatus;
  onTriggerTestPing?: () => void;
}

export const BridgeSetupModal: React.FC<BridgeSetupModalProps> = ({
  isOpen,
  onClose,
  bridgeStatus,
  onTriggerTestPing,
}) => {
  const [copiedSection, setCopiedSection] = useState<string | null>(null);
  const [testPingLoading, setTestPingLoading] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [isReconnecting, setIsReconnecting] = useState(false);

  if (!isOpen) return null;

  const handleForceReconnect = () => {
    setIsReconnecting(true);
    telemetryService.forceReconnect();
    setTimeout(() => setIsReconnecting(false), 1200);
  };

  const pythonSnippet = `# === Add this helper into your live_main.py (or SwarmWorker) ===
import asyncio
import json
import urllib.request

COCKPIT_TELEMETRY_URL = "http://localhost:3000/api/telemetry"
COCKPIT_WS_URL = "ws://localhost:3000/ws"

def broadcast_to_cockpit(payload: dict):
    """Synchronously or asynchronously sends state/ticks to Hoody Web Cockpit."""
    try:
        data = json.dumps(payload).encode('utf-8')
        req = urllib.request.Request(
            COCKPIT_TELEMETRY_URL,
            data=data,
            headers={"Content-Type": "application/json"}
        )
        with urllib.request.urlopen(req, timeout=1.0) as resp:
            return resp.status == 200
    except Exception as e:
        # Non-blocking if cockpit is offline
        return False

# Example: Call after restoring ledger in live_main.py:
# broadcast_to_cockpit({
#     "source": "live_main.py (SwarmWorker)",
#     "portfolio": {
#         "liquidSol": 9.616425,
#         "realizedPnLSol": -0.383575,
#         "totalTradesClosed": 8,
#         "paperTradingMode": True
#     },
#     "logs": ["[SwarmWorker] Restored liquid 9.616425 SOL | realized PnL -0.383575 SOL"]
# })
`;

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedSection(id);
    setTimeout(() => setCopiedSection(null), 2000);
  };

  const handleTestPing = async (packetType: string = 'standard') => {
    setTestPingLoading(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/telemetry/test-packet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packetType }),
      });
      const data = await res.json();
      if (data.success) {
        setTestResult(`Test frame [${packetType}] delivered! Check HUD toasts & alerts.`);
        if (onTriggerTestPing) onTriggerTestPing();
      } else {
        setTestResult(`Error: ${data.error || 'Failed to dispatch test packet'}`);
      }
    } catch (err: any) {
      setTestResult(`Failed to reach telemetry endpoint: ${err.message}`);
    } finally {
      setTestPingLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-[#0b101e] border border-cyan-500/30 rounded-xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl shadow-cyan-950/50">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-slate-900/50">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
              <Radio className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                Python Telemetry Bridge & WebSocket Sync
              </h2>
              <p className="text-xs text-slate-400">
                Bridge <code className="text-cyan-300">live_main.py</code> to the Web Cockpit for real-time paper & live execution
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-sm">
          {/* Connection Status Card */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <div className="p-4 rounded-lg bg-slate-900/70 border border-white/10 flex items-center gap-3">
              <div className={`p-2.5 rounded-full ${bridgeStatus.connected ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : bridgeStatus.state === 'RECONNECTING' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40 animate-pulse' : 'bg-slate-800 text-slate-400 border border-slate-700'}`}>
                {bridgeStatus.connected ? <CheckCircle2 className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Bridge Status</div>
                <div className={`text-sm font-bold font-mono ${bridgeStatus.connected ? 'text-emerald-400' : bridgeStatus.state === 'RECONNECTING' ? 'text-amber-400' : 'text-slate-300'}`}>
                  {bridgeStatus.connected ? 'ACTIVE & LIVE' : (bridgeStatus.state || 'LISTENING')}
                </div>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-slate-900/70 border border-white/10">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">RTT Latency</div>
              <div className="text-sm font-bold text-cyan-300 font-mono flex items-center gap-1.5 mt-1">
                <Activity className="w-4 h-4 text-cyan-400" />
                {bridgeStatus.latencyMs && bridgeStatus.latencyMs > 0 ? `${bridgeStatus.latencyMs} ms` : '< 5 ms'}
              </div>
            </div>

            <div className="p-4 rounded-lg bg-slate-900/70 border border-white/10">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Frames Received</div>
              <div className="text-sm font-bold text-cyan-300 font-mono flex items-center gap-1.5 mt-1">
                <Zap className="w-4 h-4 text-cyan-400" />
                {bridgeStatus.packetsReceived} frames
              </div>
            </div>

            <div className="p-4 rounded-lg bg-slate-900/70 border border-white/10 flex flex-col justify-between">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Socket Control</div>
                <div className="text-xs font-mono text-slate-300 truncate mt-0.5" title={bridgeStatus.endpoint}>
                  {bridgeStatus.endpoint.replace('http://', '').replace('ws://', '')}
                </div>
              </div>
              <button
                onClick={handleForceReconnect}
                disabled={isReconnecting}
                className="mt-2 text-[11px] font-mono px-2 py-1 bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 rounded flex items-center justify-center gap-1 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${isReconnecting ? 'animate-spin' : ''}`} />
                {isReconnecting ? 'Reconnecting...' : 'Force Reconnect'}
              </button>
            </div>
          </div>

          {/* Test Bridge Action */}
          <div className="space-y-3 p-4 rounded-lg bg-cyan-950/20 border border-cyan-500/20">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-cyan-300 flex items-center gap-1.5">
                  <Cpu className="w-4 h-4" /> Simulate Live Bot Telemetry Ping & Alerts
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Inject verified payload frames from <code className="text-cyan-300">live_main.py</code> to test real-time WebSocket sync and HUD visual alerts.
                </p>
              </div>
              <button
                onClick={() => handleTestPing('standard')}
                disabled={testPingLoading}
                className="px-3.5 py-1.5 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-semibold rounded-lg text-xs flex items-center gap-2 shadow-lg shadow-cyan-950/60 disabled:opacity-50 transition-all cursor-pointer"
              >
                {testPingLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                Standard Ping
              </button>
            </div>

            {/* Event specific trigger buttons */}
            <div className="pt-2 border-t border-white/5 flex items-center gap-2 flex-wrap text-xs">
              <span className="text-slate-400 text-[11px]">Trigger Specific Alert:</span>
              <button
                onClick={() => handleTestPing('take_profit_2x')}
                disabled={testPingLoading}
                className="px-2.5 py-1 rounded bg-emerald-950/70 hover:bg-emerald-900 text-emerald-300 border border-emerald-500/40 text-[11px] font-mono font-bold cursor-pointer transition-colors"
              >
                🎯 2x Take Profit
              </button>
              <button
                onClick={() => handleTestPing('take_profit_5x')}
                disabled={testPingLoading}
                className="px-2.5 py-1 rounded bg-emerald-950/70 hover:bg-emerald-900 text-emerald-300 border border-emerald-400/50 text-[11px] font-mono font-bold cursor-pointer transition-colors"
              >
                🚀 5.0x Moon Bag
              </button>
              <button
                onClick={() => handleTestPing('low_balance')}
                disabled={testPingLoading}
                className="px-2.5 py-1 rounded bg-amber-950/70 hover:bg-amber-900 text-amber-300 border border-amber-500/40 text-[11px] font-mono font-bold cursor-pointer transition-colors"
              >
                ⚠️ Low SOL (&lt;1.0)
              </button>
              <button
                onClick={() => handleTestPing('execution_failure')}
                disabled={testPingLoading}
                className="px-2.5 py-1 rounded bg-rose-950/70 hover:bg-rose-900 text-rose-300 border border-rose-500/40 text-[11px] font-mono font-bold cursor-pointer transition-colors"
              >
                🛑 Swap Failure
              </button>
            </div>
          </div>

          {testResult && (
            <div className="p-3 rounded-lg bg-slate-900/80 border border-emerald-500/30 text-emerald-300 text-xs font-mono flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{testResult}</span>
            </div>
          )}

          {/* Quick Integration Guide */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-white flex items-center gap-2">
                <Terminal className="w-4 h-4 text-cyan-400" /> Python Hook Integration (live_main.py)
              </h3>
              <button
                onClick={() => copyToClipboard(pythonSnippet, 'pySnippet')}
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedSection === 'pySnippet' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Code</span>
                  </>
                )}
              </button>
            </div>

            <div className="bg-[#050811] border border-white/10 rounded-lg p-4 font-mono text-xs text-slate-300 overflow-x-auto">
              <pre>{pythonSnippet}</pre>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-white/10 bg-slate-900/50">
          <span className="text-xs text-slate-500 font-mono">
            Last ping: {bridgeStatus.lastPingTimestamp > 0 ? new Date(bridgeStatus.lastPingTimestamp).toLocaleTimeString() : 'None'}
          </span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
