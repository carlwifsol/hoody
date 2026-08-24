import React, { useState } from 'react';
import {
  FileText,
  Search,
  Filter,
  Download,
  Trash2,
  CheckCircle,
  AlertTriangle,
  Info,
  Zap,
  Cpu,
  ArrowUpRight,
} from 'lucide-react';
import { ExecutionLog } from '../types';

interface ExecutionLedgerViewProps {
  logs: ExecutionLog[];
  onClearLogs: () => void;
  onAddLog: (log: ExecutionLog) => void;
}

export const ExecutionLedgerView: React.FC<ExecutionLedgerViewProps> = ({
  logs,
  onClearLogs,
  onAddLog,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedType, setSelectedType] = useState<string>('ALL');

  const filteredLogs = logs.filter((l) => {
    const matchesSearch =
      l.message.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (l.tokenMint && l.tokenMint.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesType = selectedType === 'ALL' || l.type === selectedType;
    return matchesSearch && matchesType;
  });

  const handleExportJson = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(logs, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `hoody_execution_ledger_${Date.now()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const getLogBadge = (log: ExecutionLog) => {
    switch (log.type) {
      case 'SWAP':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1">
            <ArrowUpRight className="w-3 h-3" /> SWAP
          </span>
        );
      case 'ML_RANK':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 flex items-center gap-1">
            <Cpu className="w-3 h-3" /> ML RANK
          </span>
        );
      case 'GATE_PASS':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/40 flex items-center gap-1">
            <CheckCircle className="w-3 h-3" /> GATE PASS
          </span>
        );
      case 'GATE_FAIL':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40 flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" /> GATE REJECT
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-700">
            {log.type}
          </span>
        );
    }
  };

  return (
    <div className="space-y-4">
      {/* Control Toolbar */}
      <div className="bg-[#0b1021] border border-white/10 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* Search bar */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search mint, symbol, reason..."
              className="bg-slate-900 border border-slate-700 rounded-lg pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-500 font-mono focus:border-cyan-400 focus:outline-none w-56 sm:w-72"
            />
          </div>

          {/* Type Filter */}
          <div className="flex items-center gap-1.5 text-xs font-mono">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              className="bg-slate-900 border border-slate-700 text-slate-300 rounded px-2.5 py-1.5 focus:border-cyan-400 focus:outline-none"
            >
              <option value="ALL">All Event Types</option>
              <option value="SWAP">Swaps & Executions</option>
              <option value="ML_RANK">ML Rank Inferences</option>
              <option value="GATE_PASS">Gate Passes</option>
              <option value="GATE_FAIL">Gate Rejections</option>
              <option value="SYSTEM">System & Engine</option>
            </select>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-2">
          <button
            onClick={handleExportJson}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>
          <button
            onClick={onClearLogs}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 hover:bg-rose-950/60 hover:text-rose-300 text-slate-400 text-xs font-semibold transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* Logs Table / Stream */}
      <div className="bg-[#0b1021] border border-white/10 rounded-xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto max-h-[560px]">
          <table className="w-full text-xs font-mono text-left">
            <thead className="bg-slate-900/90 text-slate-400 uppercase text-[10px] sticky top-0 z-10 border-b border-white/10">
              <tr>
                <th className="py-2.5 px-4">Timestamp</th>
                <th className="py-2.5 px-4">Event Type</th>
                <th className="py-2.5 px-4">Target Mint</th>
                <th className="py-2.5 px-4">Telemetry / Log Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filteredLogs.map((log) => {
                const dateStr = new Date(log.timestamp).toLocaleTimeString();

                return (
                  <tr key={log.id} className="hover:bg-slate-900/40 transition-colors">
                    <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">{dateStr}</td>
                    <td className="py-2.5 px-4 whitespace-nowrap">{getLogBadge(log)}</td>
                    <td className="py-2.5 px-4 text-cyan-300 font-bold whitespace-nowrap">
                      {log.tokenMint ? `${log.tokenMint.slice(0, 6)}...pump` : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-200">{log.message}</td>
                  </tr>
                );
              })}

              {filteredLogs.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-500 font-mono">
                    No log events matching current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
