import React, { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { CockpitView } from './components/CockpitView';
import { PositionsView } from './components/PositionsView';
import { MlRankerView } from './components/MlRankerView';
import { AdmissionGatesView } from './components/AdmissionGatesView';
import { MilestoneRoadmapView } from './components/MilestoneRoadmapView';
import { ExecutionLedgerView } from './components/ExecutionLedgerView';
import { ConfigModal } from './components/ConfigModal';
import {
  initialPortfolioState,
  initialPositions,
  candidateModelMetadata,
  initialRoadmap,
  initialAdmissionGates,
  initialLogs,
} from './data/initialData';
import { Position, ExecutionLog, AdmissionGatesConfig } from './types';

export function App() {
  const [activeTab, setActiveTab] = useState<string>('cockpit');
  const [portfolio, setPortfolio] = useState(initialPortfolioState);
  const [positions, setPositions] = useState<Position[]>(initialPositions);
  const [selectedTokenMint, setSelectedTokenMint] = useState<string>(initialPositions[0].token_mint);
  const [gatesConfig, setGatesConfig] = useState<AdmissionGatesConfig>(initialAdmissionGates);
  const [logs, setLogs] = useState<ExecutionLog[]>(initialLogs);
  const [isConfigOpen, setIsConfigOpen] = useState(false);

  // Periodic telemetry simulation: subtle price & PnL updates
  useEffect(() => {
    const interval = setInterval(() => {
      setPositions((prev) =>
        prev.map((pos) => {
          const delta = (Math.random() - 0.48) * 0.8;
          const newPnl = Math.max(-25.0, pos.unrealized_pnl + delta);
          const newPrice = pos.entry_price * (1 + newPnl / 100);
          return {
            ...pos,
            current_price: newPrice,
            unrealized_pnl: Math.round(newPnl * 100) / 100,
            highest_price_seen: Math.max(pos.highest_price_seen, newPrice),
          };
        })
      );
    }, 3000);

    return () => clearInterval(interval);
  }, []);

  const handleToggleShadowMode = () => {
    setPortfolio((prev) => {
      const nextShadow = !prev.shadow_mode;
      const newLog: ExecutionLog = {
        id: `log-${Date.now()}`,
        timestamp: Date.now(),
        type: 'SYSTEM',
        level: nextShadow ? 'info' : 'warning',
        message: nextShadow
          ? 'Switched to SHADOW / PAPER MODE. Real funds protected.'
          : 'WARNING: Switched to LIVE ORDER ROUTING on Solana mainnet RPC.',
      };
      setLogs((l) => [newLog, ...l]);
      return {
        ...prev,
        shadow_mode: nextShadow,
        enable_live_orders: !nextShadow,
      };
    });
  };

  const handleQuickTrade = (mint: string, action: 'BUY' | 'SELL', sizeSol: number) => {
    if (action === 'BUY') {
      const newLog: ExecutionLog = {
        id: `log-${Date.now()}`,
        timestamp: Date.now(),
        type: 'SWAP',
        level: 'success',
        tokenMint: mint,
        message: `MANUAL ${portfolio.shadow_mode ? 'SHADOW ' : ''}BUY: Injected ${sizeSol} SOL order for ${mint.slice(0, 6)}...`,
      };
      setLogs((l) => [newLog, ...l]);
      setPortfolio((p) => ({
        ...p,
        liquid_balance_sol: Math.max(0, p.liquid_balance_sol - sizeSol),
      }));
    } else {
      const targetPos = positions.find((p) => p.token_mint === mint);
      const pnl = targetPos ? targetPos.unrealized_pnl : 0;
      const profitSol = targetPos ? targetPos.position_size_sol * (pnl / 100) : 0;

      const newLog: ExecutionLog = {
        id: `log-${Date.now()}`,
        timestamp: Date.now(),
        type: 'SWAP',
        level: pnl >= 0 ? 'success' : 'warning',
        tokenMint: mint,
        message: `MARKET EXIT: Sold position with ${pnl >= 0 ? '+' : ''}${pnl.toFixed(1)}% PnL (${profitSol >= 0 ? '+' : ''}${profitSol.toFixed(4)} SOL).`,
      };
      setLogs((l) => [newLog, ...l]);
      setPortfolio((p) => ({
        ...p,
        liquid_balance_sol: p.liquid_balance_sol + (targetPos?.position_size_sol || 0.025) + profitSol,
        realized_pnl_sol: p.realized_pnl_sol + profitSol,
        closed_trade_count: p.closed_trade_count + 1,
      }));
      setPositions((prev) => prev.filter((p) => p.token_mint !== mint));
      if (positions.length > 1) {
        const remaining = positions.filter((p) => p.token_mint !== mint);
        setSelectedTokenMint(remaining[0].token_mint);
      }
    }
  };

  const handleExecuteRung = (tokenMint: string, rungIndex: number) => {
    setPositions((prev) =>
      prev.map((pos) => {
        if (pos.token_mint !== tokenMint) return pos;
        const updatedRungs = [...pos.rungs];
        const rung = updatedRungs[rungIndex];
        if (rung) {
          rung.executed = true;
          rung.execution_price = pos.current_price;
        }
        return { ...pos, rungs: updatedRungs };
      })
    );

    const newLog: ExecutionLog = {
      id: `log-${Date.now()}`,
      timestamp: Date.now(),
      type: 'TAKE_PROFIT',
      level: 'success',
      tokenMint,
      message: `RUNG ${rungIndex + 1} EXECUTED: Realized take-profit multiple on ${tokenMint.slice(0, 6)}...`,
    };
    setLogs((l) => [newLog, ...l]);
  };

  const handleClosePosition = (tokenMint: string) => {
    handleQuickTrade(tokenMint, 'SELL', 0.025);
  };

  const handleAddPosition = (newPos: Position) => {
    setPositions((prev) => [newPos, ...prev]);
    setSelectedTokenMint(newPos.token_mint);
    const newLog: ExecutionLog = {
      id: `log-${Date.now()}`,
      timestamp: Date.now(),
      type: 'SWAP',
      level: 'success',
      tokenMint: newPos.token_mint,
      message: `NEW POSITION INITIALIZED: Opened 0.025 SOL long on ${newPos.token_mint.slice(0, 8)}...`,
    };
    setLogs((l) => [newLog, ...l]);
  };

  return (
    <div className="min-h-screen bg-[#070a13] text-slate-100 flex flex-col selection:bg-cyan-500 selection:text-black">
      {/* Header */}
      <Header
        portfolio={portfolio}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onToggleShadowMode={handleToggleShadowMode}
        openPositionsCount={positions.length}
        onOpenConfig={() => setIsConfigOpen(true)}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6">
        {activeTab === 'cockpit' && (
          <CockpitView
            positions={positions}
            selectedTokenMint={selectedTokenMint}
            onSelectToken={setSelectedTokenMint}
            gatesConfig={gatesConfig}
            onQuickTrade={handleQuickTrade}
          />
        )}

        {activeTab === 'positions' && (
          <PositionsView
            positions={positions}
            solPriceUsd={portfolio.sol_price_usd}
            onExecuteRung={handleExecuteRung}
            onClosePosition={handleClosePosition}
            onAddPosition={handleAddPosition}
          />
        )}

        {activeTab === 'ml_ranker' && <MlRankerView modelMeta={candidateModelMetadata} />}

        {activeTab === 'gates' && (
          <AdmissionGatesView
            gatesConfig={gatesConfig}
            onUpdateGatesConfig={setGatesConfig}
          />
        )}

        {activeTab === 'milestones' && <MilestoneRoadmapView roadmap={initialRoadmap} />}

        {activeTab === 'ledger' && (
          <ExecutionLedgerView
            logs={logs}
            onClearLogs={() => setLogs([])}
            onAddLog={(log) => setLogs((l) => [log, ...l])}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-white/5 bg-[#090d1a] py-3 px-4 text-center text-xs text-slate-500 font-mono">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>H00DY v2.4 Solana Autonomous Alpha Intelligence Cockpit</span>
          <div className="flex items-center gap-4">
            <span>Deterministic Gates: <strong>ONLINE</strong></span>
            <span>ML Model: <strong>RF 8-Feat (Calibrated)</strong></span>
            <span>Shadow Mode: <strong className="text-cyan-400">{portfolio.shadow_mode ? 'ACTIVE' : 'OFF'}</strong></span>
          </div>
        </div>
      </footer>

      {/* Config Modal */}
      <ConfigModal isOpen={isConfigOpen} onClose={() => setIsConfigOpen(false)} />
    </div>
  );
}
export default App;
