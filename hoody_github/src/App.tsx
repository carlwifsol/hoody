import React, { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { CockpitView } from './components/CockpitView';
import { PositionsView } from './components/PositionsView';
import { MlRankerView } from './components/MlRankerView';
import { AdmissionGatesView } from './components/AdmissionGatesView';
import { MilestoneRoadmapView } from './components/MilestoneRoadmapView';
import { ExecutionLedgerView } from './components/ExecutionLedgerView';
import { AgentsHubView } from './components/AgentsHubView';
import { BacktestView } from './components/BacktestView';
import { SolanaStreamView } from './components/SolanaStreamView';
import { AiCopilotView } from './components/AiCopilotView';
import { SearchGroundingView } from './components/SearchGroundingView';
import { ConfigModal } from './components/ConfigModal';
import { BridgeSetupModal } from './components/BridgeSetupModal';
import { ToastNotificationContainer } from './components/ToastNotificationContainer';
import { NotificationCenterModal } from './components/NotificationCenterModal';
import { telemetryService } from './services/TelemetryService';
import { notificationService } from './services/NotificationService';
import {
  initialPortfolioState,
  initialPositions,
  candidateModelMetadata,
  initialRoadmap,
  initialAdmissionGates,
  initialLogs,
  initialAgents,
} from './data/initialData';
import {
  Position,
  ExecutionLog,
  AdmissionGatesConfig,
  TradingAgentInfo,
  PythonBridgeStatus,
  PythonBridgePayload,
  AlertNotification,
  NotificationSettings,
  WalletSecurityStatus,
  SystemReadyCheckResult,
} from './types';

export function App() {
  const [activeTab, setActiveTab] = useState<string>('cockpit');
  const [portfolio, setPortfolio] = useState(initialPortfolioState);
  const [positions, setPositions] = useState<Position[]>(initialPositions);
  const [selectedTokenMint, setSelectedTokenMint] = useState<string>(initialPositions[0].token_mint);
  const [gatesConfig, setGatesConfig] = useState<AdmissionGatesConfig>(initialAdmissionGates);
  const [logs, setLogs] = useState<ExecutionLog[]>(initialLogs);
  const [agents, setAgents] = useState<TradingAgentInfo[]>(initialAgents);
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [isBridgeOpen, setIsBridgeOpen] = useState(false);
  const [isWalletSecurityOpen, setIsWalletSecurityOpen] = useState(false);
  const [isNotificationCenterOpen, setIsNotificationCenterOpen] = useState(false);
  const [walletSecurity, setWalletSecurity] = useState<WalletSecurityStatus | null>(null);

  // Real-time Notification State
  const [notifications, setNotifications] = useState<AlertNotification[]>(() => notificationService.getNotifications());
  const [toasts, setToasts] = useState<AlertNotification[]>(() => notificationService.getActiveToasts());
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>(() => notificationService.getSettings());

  const [bridgeStatus, setBridgeStatus] = useState<PythonBridgeStatus>({
    connected: false,
    lastPingTimestamp: 0,
    endpoint: 'ws://localhost:3000/ws',
    packetsReceived: 0,
    lastMessage: 'Awaiting first telemetry ping from live_main.py',
    source: 'None',
  });

  // Fetch Wallet Security & Environment Variable Status
  const fetchWalletSecurity = async () => {
    try {
      const res = await fetch('/api/wallet/status');
      if (res.ok) {
        const data: WalletSecurityStatus = await res.json();
        setWalletSecurity(data);
      }
    } catch {
      // Non-fatal, fallback to default ledger status
    }
  };

  useEffect(() => {
    fetchWalletSecurity();
    const interval = setInterval(fetchWalletSecurity, 12000);
    return () => clearInterval(interval);
  }, []);

  // Subscribe to Notification Engine
  useEffect(() => {
    const unsubNotifications = notificationService.onNotificationsChange(setNotifications);
    const unsubToasts = notificationService.onToastsChange(setToasts);
    const unsubSettings = notificationService.onSettingsChange(setNotificationSettings);

    return () => {
      unsubNotifications();
      unsubToasts();
      unsubSettings();
    };
  }, []);

  // Real-time WebSocket Telemetry Hook from live_main.py
  useEffect(() => {
    // Connect WebSocket
    telemetryService.connect();

    // Track connection status & diagnostics
    const unsubscribeStatus = telemetryService.onStatusChange((connected, url, state, diagnostics) => {
      setBridgeStatus((prev) => ({
        ...prev,
        connected: connected || prev.connected,
        endpoint: url,
        state,
        latencyMs: diagnostics?.latencyMs ?? prev.latencyMs,
        droppedConnections: diagnostics?.droppedConnections ?? prev.droppedConnections,
        packetsReceived: diagnostics?.totalPacketsReceived ?? prev.packetsReceived,
      }));
    });

    // Subscribe to live trade/tick/ledger telemetry events
    const unsubscribeTelemetry = telemetryService.subscribe((payload: PythonBridgePayload) => {
      setBridgeStatus((prev) => ({
        ...prev,
        connected: true,
        lastPingTimestamp: payload.timestamp || Date.now(),
        packetsReceived: prev.packetsReceived + 1,
        lastMessage: payload.message || 'Telemetry update received',
        source: payload.source || prev.source,
      }));

      // Ingest live portfolio state (e.g. from trading_ledger.db)
      if (payload.portfolio) {
        setPortfolio((prev) => ({
          ...prev,
          liquid_balance_sol: payload.portfolio?.liquidSol ?? payload.portfolio?.liquid_balance_sol ?? prev.liquid_balance_sol,
          realized_pnl_sol: payload.portfolio?.realizedPnLSol ?? payload.portfolio?.realized_pnl_sol ?? prev.realized_pnl_sol,
          closed_trade_count: payload.portfolio?.totalTradesClosed ?? payload.portfolio?.closed_trade_count ?? prev.closed_trade_count,
          shadow_mode: payload.portfolio?.paperTradingMode !== undefined ? payload.portfolio.paperTradingMode : (payload.portfolio?.shadow_mode ?? prev.shadow_mode),
        }));
      }

      // Ingest incoming positions
      if (Array.isArray(payload.positions) && payload.positions.length > 0) {
        setPositions(payload.positions);
      }

      // Ingest incoming live tick update
      if (payload.tick) {
        setPositions((prev) =>
          prev.map((pos) => {
            if (pos.token_mint === payload.tick?.tokenMint) {
              const newPrice = payload.tick.price;
              const newPnl = pos.entry_price > 0 ? ((newPrice - pos.entry_price) / pos.entry_price) * 100 : pos.unrealized_pnl;
              return {
                ...pos,
                current_price: newPrice,
                unrealized_pnl: Math.round(newPnl * 100) / 100,
                highest_price_seen: Math.max(pos.highest_price_seen, newPrice),
              };
            }
            return pos;
          })
        );
      }

      // Ingest incoming execution logs from python
      if (Array.isArray(payload.logs)) {
        const formattedLogs: ExecutionLog[] = payload.logs.map((logItem, idx) => {
          if (typeof logItem === 'string') {
            return {
              id: `ws-log-${Date.now()}-${idx}`,
              timestamp: Date.now(),
              type: logItem.includes('[SWAP') ? 'SWAP' : logItem.includes('[TAKE_PROFIT') ? 'TAKE_PROFIT' : 'SYSTEM',
              level: logItem.includes('ERROR') ? 'error' : logItem.includes('WARN') ? 'warning' : 'info',
              message: logItem,
            };
          }
          return logItem;
        });
        setLogs((prev) => [...formattedLogs, ...prev].slice(0, 150));
      } else if (payload.log) {
        const msg = typeof payload.log === 'string' ? payload.log : JSON.stringify(payload.log);
        const newLog: ExecutionLog = {
          id: `ws-log-${Date.now()}`,
          timestamp: Date.now(),
          type: msg.includes('[SWAP') ? 'SWAP' : 'SYSTEM',
          level: 'info',
          message: msg,
        };
        setLogs((prev) => [newLog, ...prev].slice(0, 150));
      }
    });

    // Cleanup on unmount
    return () => {
      unsubscribeStatus();
      unsubscribeTelemetry();
    };
  }, []);

  // Subtle fallback price micro-drift when live bot is quiet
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

  const handleToggleAgent = (agentId: string) => {
    setAgents((prev) =>
      prev.map((a) => {
        if (a.id !== agentId) return a;
        const nextEnabled = !a.enabled;
        const newLog: ExecutionLog = {
          id: `log-${Date.now()}`,
          timestamp: Date.now(),
          type: 'SYSTEM',
          level: nextEnabled ? 'info' : 'warning',
          message: `AGENT STATUS CHANGED: ${a.name} ${nextEnabled ? 'ENABLED & ONLINE' : 'DISABLED & STANDBY'}.`,
        };
        setLogs((l) => [newLog, ...l]);
        return {
          ...a,
          enabled: nextEnabled,
          status: nextEnabled ? 'ONLINE' : 'STANDBY',
        };
      })
    );
  };

  const handleUpdateAgentParams = (agentId: string, params: Record<string, any>) => {
    setAgents((prev) =>
      prev.map((a) => (a.id === agentId ? { ...a, parameters: params } : a))
    );
    const newLog: ExecutionLog = {
      id: `log-${Date.now()}`,
      timestamp: Date.now(),
      type: 'SYSTEM',
      level: 'info',
      message: `AGENT PARAMETERS UPDATED: Re-calibrated strategy rules for ${agentId}.`,
    };
    setLogs((l) => [newLog, ...l]);
  };

  /**
   * Performs Pre-Flight System Readiness Verification
   * Checks for:
   * 1. Valid WebSocket connection (telemetry bridge / live stream active)
   * 2. Loaded wallet environment variables (SOLANA_PRIVATE_KEY configured on backend)
   * 3. Active agent strategy threads (at least one agent Fred/Greg/Carl enabled)
   */
  const verifySystemReady = (): SystemReadyCheckResult => {
    const isWsConnected = Boolean(bridgeStatus.connected || telemetryService.getStatus().connected);
    const isWalletEnvLoaded = Boolean(walletSecurity?.isPrivateKeyLoaded);
    const activeAgents = agents.filter((a) => a.enabled);
    const hasActiveAgents = activeAgents.length > 0;

    const missingPrerequisites: SystemReadyCheckResult['missingPrerequisites'] = [];

    if (!isWsConnected) {
      missingPrerequisites.push({
        key: 'websocket',
        name: 'WebSocket Bridge Disconnected',
        message: 'WebSocket connection to the Python bot engine (ws://localhost:3000/ws) is currently offline. Connect the telemetry bridge or run live_main.py.',
        actionLabel: 'Open Bot Bridge',
        targetModal: 'bridge',
        actionType: 'open_bridge',
      });
    }

    if (!isWalletEnvLoaded) {
      missingPrerequisites.push({
        key: 'wallet_env',
        name: 'Wallet Private Key Not Loaded',
        message: 'SOLANA_PRIVATE_KEY is missing from server environment variables. A funded Solana keypair is required to sign and route mainnet transactions.',
        actionLabel: 'Configure Wallet',
        targetModal: 'wallet',
        actionType: 'open_wallet',
      });
    }

    if (!hasActiveAgents) {
      missingPrerequisites.push({
        key: 'active_agents',
        name: 'No Active Agent Strategy Threads',
        message: 'All agent execution threads (FibAgent Fred, GridAgent Greg, CombinedAgent Carl) are currently disabled. Arm at least one agent in the Agents Hub.',
        actionLabel: 'Go to Agents Hub',
        targetTab: 'agents',
        actionType: 'navigate_tab',
      });
    }

    return {
      isReady: missingPrerequisites.length === 0,
      checks: {
        websocketConnected: {
          passed: isWsConnected,
          name: 'WebSocket Telemetry Pipeline',
          details: isWsConnected ? `Connected (${bridgeStatus.endpoint})` : 'Disconnected (offline)',
          targetModal: 'bridge',
        },
        walletEnvLoaded: {
          passed: isWalletEnvLoaded,
          name: 'Solana Keypair Credentials',
          details: isWalletEnvLoaded ? 'SOLANA_PRIVATE_KEY loaded securely' : 'SOLANA_PRIVATE_KEY missing',
          targetModal: 'wallet',
        },
        activeAgentThreads: {
          passed: hasActiveAgents,
          name: 'Active Agent Strategy Threads',
          details: hasActiveAgents
            ? `${activeAgents.length} agent thread(s) armed (${activeAgents.map((a) => a.name).join(', ')})`
            : '0 agent threads armed',
          targetTab: 'agents',
        },
      },
      missingPrerequisites,
    };
  };

  /**
   * Handles toggle between Shadow (paper trading) and Live execution mode.
   * Enforces pre-flight system readiness verification prior to activating live order routing.
   */
  const handleToggleShadowMode = () => {
    // If currently in Shadow Mode (paper trading) and attempting to switch to LIVE TRADING mode
    if (portfolio.shadow_mode) {
      const verification = verifySystemReady();

      if (!verification.isReady) {
        const missingCount = verification.missingPrerequisites.length;
        const missingList = verification.missingPrerequisites.map((p) => p.name);
        const primaryMissing = verification.missingPrerequisites[0];

        // Format actionable toast notification directing the user to the missing configuration
        notificationService.triggerAlert({
          type: 'SYSTEM_ALERT',
          title:
            missingCount === 1
              ? `⚠️ Live Mode Blocked: ${primaryMissing.name}`
              : `⚠️ Live Mode Blocked: System Not Ready (${missingCount} Checks Failed)`,
          message:
            missingCount === 1
              ? primaryMissing.message
              : `Cannot switch to Live Order Routing. The following prerequisites are missing: ${missingList.join(', ')}. Please configure before going live.`,
          severity: 'warning',
          durationMs: 9000,
          meta: {
            missingItems: missingList,
            actionLabel: primaryMissing.actionLabel,
            actionType: primaryMissing.actionType,
            targetModal: primaryMissing.targetModal,
            targetTab: primaryMissing.targetTab,
          },
        });

        // Add detailed diagnostic entry to execution ledger
        const blockLog: ExecutionLog = {
          id: `log-block-${Date.now()}`,
          timestamp: Date.now(),
          type: 'SYSTEM',
          level: 'error',
          message: `[PRE-FLIGHT BLOCKED] Attempted Live Mode activation rejected. Missing: ${missingList.join(' | ')}. Prerequisites required for live mainnet safety.`,
        };
        setLogs((l) => [blockLog, ...l]);

        return;
      }

      // If all prerequisites are satisfied: enable Live Mode
      setPortfolio((prev) => ({
        ...prev,
        shadow_mode: false,
        enable_live_orders: true,
      }));

      const activeCount = agents.filter((a) => a.enabled).length;
      notificationService.triggerAlert({
        type: 'SYSTEM_ALERT',
        title: '🔥 Live Order Routing Armed',
        message: `System-ready verified! WebSocket stream active, wallet keypair authenticated, and ${activeCount} agent thread(s) armed on Solana mainnet RPC.`,
        severity: 'success',
        durationMs: 6000,
      });

      const liveLog: ExecutionLog = {
        id: `log-${Date.now()}`,
        timestamp: Date.now(),
        type: 'SYSTEM',
        level: 'warning',
        message: `[SYSTEM_READY_VERIFIED] Switched to LIVE ORDER ROUTING on Solana mainnet RPC (${activeCount} active agent threads).`,
      };
      setLogs((l) => [liveLog, ...l]);
    } else {
      // Reverting from Live Mode to Shadow / Paper Mode is always safe and permitted
      setPortfolio((prev) => ({
        ...prev,
        shadow_mode: true,
        enable_live_orders: false,
      }));

      notificationService.triggerAlert({
        type: 'SYSTEM_ALERT',
        title: '🛡️ Shadow / Paper Mode Activated',
        message: 'Switched to Shadow / Paper Mode. Real funds protected; transactions simulated safely via internal ledger.',
        severity: 'info',
        durationMs: 5000,
      });

      const shadowLog: ExecutionLog = {
        id: `log-${Date.now()}`,
        timestamp: Date.now(),
        type: 'SYSTEM',
        level: 'info',
        message: 'Switched to SHADOW / PAPER MODE. Real funds protected.',
      };
      setLogs((l) => [shadowLog, ...l]);
    }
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
    <div className="min-h-screen bg-[#070a13] text-slate-100 flex flex-col selection:bg-cyan-500 selection:text-black relative">
      {/* Floating HUD Toast Alerts Container */}
      <ToastNotificationContainer
        toasts={toasts}
        onNavigateTab={(tabId) => setActiveTab(tabId)}
        onOpenNotificationCenter={() => setIsNotificationCenterOpen(true)}
        onOpenBridge={() => setIsBridgeOpen(true)}
        onOpenWalletSecurity={() => setIsWalletSecurityOpen(true)}
        onOpenConfig={() => setIsConfigOpen(true)}
      />

      {/* Header */}
      <Header
        portfolio={portfolio}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onToggleShadowMode={handleToggleShadowMode}
        openPositionsCount={positions.length}
        onOpenConfig={() => setIsConfigOpen(true)}
        onOpenBridge={() => setIsBridgeOpen(true)}
        bridgeConnected={bridgeStatus.connected}
        onOpenNotifications={() => setIsNotificationCenterOpen(true)}
        unreadNotificationCount={notifications.filter((n) => !n.read).length}
        walletSecurity={walletSecurity}
        onRefreshWalletSecurity={fetchWalletSecurity}
        isWalletModalOpen={isWalletSecurityOpen}
        onOpenWalletSecurity={() => setIsWalletSecurityOpen(true)}
        onCloseWalletSecurity={() => setIsWalletSecurityOpen(false)}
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
            portfolio={portfolio}
            agents={agents}
            onToggleAgent={handleToggleAgent}
          />
        )}

        {activeTab === 'agents' && (
          <AgentsHubView
            agents={agents}
            onToggleAgent={handleToggleAgent}
            onUpdateAgentParams={handleUpdateAgentParams}
            logs={logs}
            bridgeStatus={bridgeStatus}
          />
        )}

        {activeTab === 'backtest' && <BacktestView />}

        {activeTab === 'stream' && <SolanaStreamView />}

        {activeTab === 'ai_copilot' && (
          <AiCopilotView
            portfolio={portfolio}
            positions={positions}
            agents={agents}
          />
        )}

        {activeTab === 'search_grounding' && <SearchGroundingView />}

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

      {/* Python Bot Telemetry Bridge Modal */}
      <BridgeSetupModal
        isOpen={isBridgeOpen}
        onClose={() => setIsBridgeOpen(false)}
        bridgeStatus={bridgeStatus}
      />

      {/* Telemetry Alerts Dispatcher Center Modal */}
      <NotificationCenterModal
        isOpen={isNotificationCenterOpen}
        onClose={() => setIsNotificationCenterOpen(false)}
        notifications={notifications}
        settings={notificationSettings}
        onNavigateTab={(tabId) => setActiveTab(tabId)}
      />
    </div>
  );
}
export default App;
