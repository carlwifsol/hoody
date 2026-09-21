import { PythonBridgePayload, WebSocketConnectionState, TelemetryDiagnostics } from '../types';

export type TelemetryEventHandler = (payload: PythonBridgePayload) => void;
export type ConnectionStatusHandler = (
  connected: boolean,
  url: string,
  state: WebSocketConnectionState,
  diagnostics: TelemetryDiagnostics
) => void;

export interface TelemetryServiceOptions {
  wsUrl?: string;
  initialReconnectDelayMs?: number;
  maxReconnectDelayMs?: number;
  backoffMultiplier?: number;
  jitterFactor?: number;
  heartbeatIntervalMs?: number;
  heartbeatTimeoutMs?: number;
  httpPollIntervalMs?: number;
  maxOutboxSize?: number;
}

/**
 * Production-grade WebSocket Telemetry Bridge Client
 * Features:
 * - Exponential backoff reconnection with randomized jitter
 * - Heartbeat keep-alive ping/pong with zombie connection detection & RTT latency tracking
 * - Offline outbox message queueing
 * - Window/network lifecycle listeners (online/offline & visibilitychange)
 * - Dual-layer HTTP snapshot fallback polling with frame deduplication
 * - Complete error isolation to prevent unhandled exceptions from crashing React
 */
export class TelemetryService {
  private static instance: TelemetryService | null = null;

  // Configuration
  private readonly url: string;
  private readonly initialReconnectDelayMs: number;
  private readonly maxReconnectDelayMs: number;
  private readonly backoffMultiplier: number;
  private readonly jitterFactor: number;
  private readonly heartbeatIntervalMs: number;
  private readonly heartbeatTimeoutMs: number;
  private readonly httpPollIntervalMs: number;
  private readonly maxOutboxSize: number;

  // Socket & State
  private socket: WebSocket | null = null;
  private state: WebSocketConnectionState = 'DISCONNECTED';
  private reconnectAttempts = 0;
  private isExplicitlyClosed = false;

  // Timers
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatIntervalTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private httpPollTimer: ReturnType<typeof setInterval> | null = null;
  private telemetryDispatchTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingTelemetryPayload: PythonBridgePayload | null = null;

  // Metrics & Diagnostics
  private connectedAt: number | null = null;
  private lastPingSentTimestamp = 0;
  private latencyMs = 0;
  private totalPacketsReceived = 0;
  private lastPacketTimestamp = 0;
  private lastHeartbeatTimestamp = 0;
  private droppedConnections = 0;

  // Outbox & Listeners
  private outbox: Array<string> = [];
  private eventListeners: Set<TelemetryEventHandler> = new Set();
  private statusListeners: Set<ConnectionStatusHandler> = new Set();

  // Bound browser event listeners for clean unsubscription
  private boundOnOnline: () => void;
  private boundOnOffline: () => void;
  private boundOnVisibilityChange: () => void;

  private constructor(options: TelemetryServiceOptions = {}) {
    this.initialReconnectDelayMs = options.initialReconnectDelayMs ?? 1000;
    this.maxReconnectDelayMs = options.maxReconnectDelayMs ?? 15000;
    this.backoffMultiplier = options.backoffMultiplier ?? 1.5;
    this.jitterFactor = options.jitterFactor ?? 0.2;
    this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? 15000;
    this.heartbeatTimeoutMs = options.heartbeatTimeoutMs ?? 8000;
    this.httpPollIntervalMs = options.httpPollIntervalMs ?? 6000;
    this.maxOutboxSize = options.maxOutboxSize ?? 50;

    if (options.wsUrl) {
      this.url = options.wsUrl;
    } else {
      const isBrowser = typeof window !== 'undefined';
      const protocol = isBrowser && window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const host = isBrowser ? window.location.host || 'localhost:3000' : 'localhost:3000';
      this.url = `${protocol}//${host}/ws`;
    }

    this.boundOnOnline = this.handleOnline.bind(this);
    this.boundOnOffline = this.handleOffline.bind(this);
    this.boundOnVisibilityChange = this.handleVisibilityChange.bind(this);

    this.attachBrowserEvents();
  }

  public static getInstance(options?: TelemetryServiceOptions): TelemetryService {
    if (!TelemetryService.instance) {
      TelemetryService.instance = new TelemetryService(options);
    }
    return TelemetryService.instance;
  }

  /**
   * Connects to the telemetry WebSocket endpoint and initializes HTTP fallback polling.
   */
  public connect(): void {
    this.isExplicitlyClosed = false;

    // Start background HTTP polling fallback to ensure continuous data feed
    this.startHttpPolling();

    // If already active or connecting, no need to spawn duplicate socket
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.setState(this.reconnectAttempts > 0 ? 'RECONNECTING' : 'CONNECTING');

    try {
      this.socket = new WebSocket(this.url);

      this.socket.onopen = this.handleSocketOpen.bind(this);
      this.socket.onmessage = this.handleSocketMessage.bind(this);
      this.socket.onerror = this.handleSocketError.bind(this);
      this.socket.onclose = this.handleSocketClose.bind(this);
    } catch (err) {
      console.warn('[TelemetryService] WebSocket creation failed:', err);
      this.handleSocketClose({ code: 1006, reason: 'Creation exception' } as CloseEvent);
    }
  }

  private handleSocketOpen(): void {
    this.reconnectAttempts = 0;
    this.connectedAt = Date.now();
    this.setState('CONNECTED');

    // Flush offline queued messages
    this.flushOutbox();

    // Start keep-alive heartbeats
    this.startHeartbeat();
  }

  private handleSocketMessage(event: MessageEvent): void {
    try {
      const raw = typeof event.data === 'string' ? event.data : event.data.toString();
      const parsed = JSON.parse(raw);

      // Handle pong heartbeat response
      if (parsed.type === 'pong') {
        this.handleHeartbeatPong(parsed);
        return;
      }

      // Handle raw incoming ping from server
      if (parsed.type === 'ping') {
        this.sendRaw({ type: 'pong', timestamp: Date.now() });
        return;
      }

      // Update telemetry metrics
      this.totalPacketsReceived += 1;
      this.lastPacketTimestamp = parsed.timestamp || Date.now();

      // Dispatch payload to subscribers
      this.notifyListeners(parsed);
    } catch (err) {
      console.warn('[TelemetryService] Error decoding incoming frame:', err);
    }
  }

  private handleSocketError(event: Event): void {
    // Errors will automatically trigger onclose, so we log safely
    console.debug('[TelemetryService] Socket event error encountered:', event);
  }

  private handleSocketClose(event: CloseEvent): void {
    this.stopHeartbeat();

    if (this.state === 'CONNECTED') {
      this.droppedConnections += 1;
    }

    this.socket = null;
    this.connectedAt = null;

    if (this.isExplicitlyClosed) {
      this.setState('DISCONNECTED');
      return;
    }

    this.setState('RECONNECTING');
    this.scheduleReconnect();
  }

  /**
   * Calculates exponential backoff with randomized jitter to prevent thundering-herd issues.
   */
  private scheduleReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.isExplicitlyClosed) return;

    // Check if network is offline in browser
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      console.info('[TelemetryService] Device is offline; postponing reconnect until network returns.');
      this.setState('DISCONNECTED');
      return;
    }

    this.reconnectAttempts += 1;

    // Base exponential backoff: initial * (multiplier ^ attempts)
    const baseDelay = Math.min(
      this.initialReconnectDelayMs * Math.pow(this.backoffMultiplier, Math.min(this.reconnectAttempts, 8)),
      this.maxReconnectDelayMs
    );

    // Add jitter: ±jitterFactor
    const jitter = 1 + (Math.random() * 2 - 1) * this.jitterFactor;
    const delay = Math.round(baseDelay * jitter);

    console.debug(`[TelemetryService] Scheduling reconnect attempt #${this.reconnectAttempts} in ${delay}ms...`);

    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, delay);
  }

  /**
   * Keep-Alive Heartbeat: Periodically sends ping and verifies pong within timeout.
   */
  private startHeartbeat(): void {
    this.stopHeartbeat();

    this.heartbeatIntervalTimer = setInterval(() => {
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        this.lastPingSentTimestamp = Date.now();

        // Send ping frame with client timestamp
        const sent = this.sendRaw({
          type: 'ping',
          timestamp: this.lastPingSentTimestamp,
        });

        if (sent) {
          // Set heartbeat timeout timer to detect zombie / half-open TCP connections
          if (this.heartbeatTimeoutTimer) clearTimeout(this.heartbeatTimeoutTimer);
          this.heartbeatTimeoutTimer = setTimeout(() => {
            console.warn('[TelemetryService] Heartbeat timeout: No pong received. Terminating dead socket...');
            if (this.socket) {
              try {
                this.socket.close(4000, 'Heartbeat timeout');
              } catch {}
            }
          }, this.heartbeatTimeoutMs);
        }
      }
    }, this.heartbeatIntervalMs);
  }

  private handleHeartbeatPong(pongData: { timestamp?: number; clientTimestamp?: number }): void {
    // Clear the zombie timeout timer
    if (this.heartbeatTimeoutTimer) {
      clearTimeout(this.heartbeatTimeoutTimer);
      this.heartbeatTimeoutTimer = null;
    }

    this.lastHeartbeatTimestamp = Date.now();

    // Calculate latency / RTT
    const refTimestamp = pongData.clientTimestamp || this.lastPingSentTimestamp;
    if (refTimestamp > 0) {
      this.latencyMs = Math.max(1, Date.now() - refTimestamp);
    }
  }

  private stopHeartbeat(): void {
    if (this.heartbeatIntervalTimer) {
      clearInterval(this.heartbeatIntervalTimer);
      this.heartbeatIntervalTimer = null;
    }
    if (this.heartbeatTimeoutTimer) {
      clearTimeout(this.heartbeatTimeoutTimer);
      this.heartbeatTimeoutTimer = null;
    }
  }

  /**
   * Dual-layer HTTP Polling synchronization for fallback & initial snapshot delivery.
   */
  private startHttpPolling(): void {
    if (this.httpPollTimer) return;

    // Run initial snapshot fetch immediately
    this.fetchTelemetrySnapshot();

    this.httpPollTimer = setInterval(() => {
      if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
        this.fetchTelemetrySnapshot();
      }
    }, this.httpPollIntervalMs);
  }

  private async fetchTelemetrySnapshot(): Promise<void> {
    try {
      const res = await fetch('/api/telemetry');
      if (!res.ok) return;

      const data = await res.json();
      if (data && data.timestamp && data.timestamp !== this.lastPacketTimestamp) {
        this.lastPacketTimestamp = data.timestamp;
        this.totalPacketsReceived += 1;

        // If Python bridge is active on server, update latency or state if applicable
        if (data.bridge?.connected && this.state !== 'CONNECTED') {
          // Socket might be connecting or blocked, but backend has live bridge
          this.notifyStatus();
        }

        this.notifyListeners(data);
      }
    } catch {}
  }

  /**
   * Send payload or queue in outbox if socket is not open.
   */
  public send(data: any): boolean {
    const serialized = typeof data === 'string' ? data : JSON.stringify(data);

    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      return this.sendRaw(serialized);
    }

    // Queue in offline outbox
    if (this.outbox.length >= this.maxOutboxSize) {
      this.outbox.shift(); // Drop oldest message if buffer full
    }
    this.outbox.push(serialized);
    return false;
  }

  private sendRaw(data: any): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return false;
    try {
      const message = typeof data === 'string' ? data : JSON.stringify(data);
      this.socket.send(message);
      return true;
    } catch (err) {
      console.warn('[TelemetryService] Failed to send socket message:', err);
      return false;
    }
  }

  private flushOutbox(): void {
    if (this.outbox.length === 0) return;
    const items = [...this.outbox];
    this.outbox = [];

    for (const item of items) {
      this.sendRaw(item);
    }
  }

  /**
   * Browser & Network Event Handlers
   */
  private attachBrowserEvents(): void {
    if (typeof window === 'undefined') return;

    window.addEventListener('online', this.boundOnOnline);
    window.addEventListener('offline', this.boundOnOffline);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.boundOnVisibilityChange);
    }
  }

  private detachBrowserEvents(): void {
    if (typeof window === 'undefined') return;

    window.removeEventListener('online', this.boundOnOnline);
    window.removeEventListener('offline', this.boundOnOffline);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.boundOnVisibilityChange);
    }
  }

  private handleOnline(): void {
    console.info('[TelemetryService] Network connection restored. Forcing immediate reconnect...');
    this.reconnectAttempts = 0;
    this.connect();
  }

  private handleOffline(): void {
    console.warn('[TelemetryService] Network connection lost.');
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.setState('DISCONNECTED');
  }

  private handleVisibilityChange(): void {
    if (typeof document === 'undefined') return;

    if (document.visibilityState === 'visible') {
      // Tab became active again; check if socket is dead and fetch fresh snapshot
      this.fetchTelemetrySnapshot();
      if (!this.socket || this.socket.readyState === WebSocket.CLOSED || this.socket.readyState === WebSocket.CLOSING) {
        this.reconnectAttempts = 0;
        this.connect();
      }
    }
  }

  /**
   * State Management & Event Broadcasting
   */
  private setState(newState: WebSocketConnectionState): void {
    if (this.state !== newState) {
      this.state = newState;
      this.notifyStatus();
    }
  }

  public subscribe(handler: TelemetryEventHandler): () => void {
    this.eventListeners.add(handler);
    return () => {
      this.eventListeners.delete(handler);
    };
  }

  public onStatusChange(handler: ConnectionStatusHandler): () => void {
    this.statusListeners.add(handler);
    // Emit current status immediately upon subscription
    try {
      handler(this.state === 'CONNECTED', this.url, this.state, this.getDiagnostics());
    } catch {}

    return () => {
      this.statusListeners.delete(handler);
    };
  }

  private notifyListeners(payload: PythonBridgePayload): void {
    this.pendingTelemetryPayload = payload;
    if (this.telemetryDispatchTimer) return;

    this.telemetryDispatchTimer = setTimeout(() => {
      this.telemetryDispatchTimer = null;
      const latestPayload = this.pendingTelemetryPayload;
      this.pendingTelemetryPayload = null;
      if (!latestPayload) return;

      this.eventListeners.forEach((fn) => {
        try {
          fn(latestPayload);
        } catch (err) {
          console.error('[TelemetryService] Error in subscriber listener:', err);
        }
      });
    }, 500);
  }

  private notifyStatus(): void {
    const isConnected = this.state === 'CONNECTED';
    const diagnostics = this.getDiagnostics();

    this.statusListeners.forEach((fn) => {
      try {
        fn(isConnected, this.url, this.state, diagnostics);
      } catch (err) {
        console.error('[TelemetryService] Error in status listener:', err);
      }
    });
  }

  /**
   * Diagnostic & Control API
   */
  public getStatus(): { connected: boolean; url: string; state: WebSocketConnectionState } {
    return {
      connected: this.state === 'CONNECTED',
      url: this.url,
      state: this.state,
    };
  }

  public getDiagnostics(): TelemetryDiagnostics {
    return {
      state: this.state,
      connected: this.state === 'CONNECTED',
      url: this.url,
      latencyMs: this.latencyMs,
      reconnectAttempts: this.reconnectAttempts,
      totalPacketsReceived: this.totalPacketsReceived,
      lastPacketTimestamp: this.lastPacketTimestamp,
      lastHeartbeatTimestamp: this.lastHeartbeatTimestamp,
      droppedConnections: this.droppedConnections,
      queuedMessagesCount: this.outbox.length,
      connectedAt: this.connectedAt,
      uptimeMs: this.connectedAt ? Date.now() - this.connectedAt : 0,
    };
  }

  /**
   * Manually trigger a fresh reconnect cycle.
   */
  public forceReconnect(): void {
    this.reconnectAttempts = 0;
    this.disconnect();
    this.connect();
  }

  /**
   * Cleanly closes the WebSocket connection and halts reconnect timers.
   */
  public disconnect(): void {
    this.isExplicitlyClosed = true;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.stopHeartbeat();

    if (this.httpPollTimer) {
      clearInterval(this.httpPollTimer);
      this.httpPollTimer = null;
    }

    if (this.telemetryDispatchTimer) {
      clearTimeout(this.telemetryDispatchTimer);
      this.telemetryDispatchTimer = null;
    }
    this.pendingTelemetryPayload = null;

    if (this.socket) {
      try {
        this.socket.close(1000, 'Client disconnected');
      } catch {}
      this.socket = null;
    }

    this.setState('DISCONNECTED');
  }

  /**
   * Completely tears down the service and cleans up all event listeners.
   */
  public destroy(): void {
    this.disconnect();
    this.detachBrowserEvents();
    this.eventListeners.clear();
    this.statusListeners.clear();
    this.outbox = [];
  }
}

export const telemetryService = TelemetryService.getInstance();
