import React from 'react';
import { TradingAgentInfo } from '../types';

export type AgentStatusMode = 'active' | 'idle' | 'error' | 'buy' | 'sell' | 'take_profit';

export interface AgentRobotIconProps {
  agentOrId: string | TradingAgentInfo;
  status?: AgentStatusMode | string;
  enabled?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showPulseHalo?: boolean;
  className?: string;
  onClick?: () => void;
}

/**
 * Robot Sentinel Archetype - Fred (Fibonacci 0.618 Sniper Unit)
 * Built on Carl's Sentinel Crown chassis, customized with:
 * - Cybernetic Amber / Golden Pocket armor
 * - Asymmetric Sniper Crosshair Reticle & Precision Rangefinder Visor
 * - Top Harmonic Golden Ratio Antenna Beacon
 * - Stepped Fibonacci series vocoder vents (1, 2, 3, 5)
 */
export const FredRobotSvg: React.FC<{
  statusMode: AgentStatusMode;
  colorScheme: { primary: string; secondary: string; glow: string; eye: string };
  sizePx: number;
}> = ({ statusMode, colorScheme, sizePx }) => {
  const isActive = statusMode === 'active' || statusMode === 'buy' || statusMode === 'take_profit';

  return (
    <svg
      width={sizePx}
      height={sizePx}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0 transition-transform duration-300 group-hover:scale-105"
    >
      <defs>
        <linearGradient id={`fred-grad-${statusMode}`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={colorScheme.primary} stopOpacity={0.9} />
          <stop offset="100%" stopColor={colorScheme.secondary} stopOpacity={0.6} />
        </linearGradient>
        <filter id={`fred-soft-glow-${statusMode}`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="1.5" result="blur" />
          <feComposite in="SourceGraphic" in2="blur" operator="over" />
        </filter>
      </defs>

      {/* Sentinel Crown Shielded Chassis - Cybernetic Amber Edition */}
      <path
        d="M26 12L32 6L38 12H48L52 24L48 54L32 58L16 54L12 24L16 12H26Z"
        fill="#0a0f1d"
        stroke={colorScheme.primary}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />

      {/* Fred's Top 0.618 Precision Range Antenna */}
      <path d="M32 6V1M30 1H34" stroke={colorScheme.primary} strokeWidth="2" strokeLinecap="round" />
      <circle cx="32" cy="1" r="2" fill={colorScheme.eye} className={isActive ? 'animate-pulse' : ''} />

      {/* Forehead Golden Pocket Hex-Core Crystal */}
      <polygon
        points="32,13 37,16 37,22 32,25 27,22 27,16"
        fill="#040711"
        stroke={colorScheme.primary}
        strokeWidth="1.5"
      />
      {/* 0.618 Micro Reticle in Core */}
      <circle cx="32" cy="19" r="2.5" fill={colorScheme.eye} className={isActive ? 'animate-pulse' : ''} />
      <line x1="32" y1="16.5" x2="32" y2="21.5" stroke="#040711" strokeWidth="0.8" />
      <line x1="29.5" y1="19" x2="34.5" y2="19" stroke="#040711" strokeWidth="0.8" />

      {/* Fred's Unique Sniper Asymmetric Visor Mask */}
      <path
        d="M17 28L32 30L47 28L44 40L32 42L20 40L17 28Z"
        fill="#040711"
        stroke={colorScheme.secondary}
        strokeWidth="1.5"
      />

      {/* Left Optical Sensor: 0.618 Precision Targeting Reticle */}
      <circle cx="25" cy="35" r="4.5" stroke={colorScheme.eye} strokeWidth="1.5" />
      <circle cx="25" cy="35" r="2" fill={colorScheme.eye} className={isActive ? 'animate-pulse' : ''} />
      <line x1="25" y1="29.5" x2="25" y2="40.5" stroke={colorScheme.eye} strokeWidth="1" strokeDasharray="1 1" />
      <line x1="19.5" y1="35" x2="30.5" y2="35" stroke={colorScheme.eye} strokeWidth="1" strokeDasharray="1 1" />

      {/* Right Optical Sensor: Sharp High-Resolution Harmonic Slit */}
      <path d="M36 33.5H43L41 36.5H38L36 33.5Z" fill={colorScheme.eye} className={isActive ? 'animate-pulse' : ''} />

      {/* Fibonacci Stepped Resonance Vocoder (1, 2, 3, 5) */}
      <line x1="26" y1="46" x2="38" y2="46" stroke={colorScheme.primary} strokeWidth="1.5" strokeLinecap="round" />
      <line x1="28" y1="49" x2="36" y2="49" stroke={colorScheme.secondary} strokeWidth="1.5" strokeLinecap="round" />
      <line x1="30" y1="52" x2="34" y2="52" stroke={colorScheme.primary} strokeWidth="1.5" strokeLinecap="round" />

      {/* Cheek Sniper Nodes */}
      <circle cx="14" cy="30" r="1.5" fill={colorScheme.primary} />
      <circle cx="50" cy="30" r="1.5" fill={colorScheme.primary} />
    </svg>
  );
};

/**
 * Robot Sentinel Archetype - Greg (Dynamic Geometric Grid Matrix Unit)
 * Built on Carl's Sentinel Crown chassis, customized with:
 * - Electric Neon Purple / Plasma Violet armor
 * - Dynamic Volatility Equalizer Multi-Bar Visor Matrix
 * - Dual Volatility Stabilization Horns
 * - Geometric dotted spread matrix vocoder
 */
export const GregRobotSvg: React.FC<{
  statusMode: AgentStatusMode;
  colorScheme: { primary: string; secondary: string; glow: string; eye: string };
  sizePx: number;
}> = ({ statusMode, colorScheme, sizePx }) => {
  const isActive = statusMode === 'active' || statusMode === 'buy' || statusMode === 'take_profit';

  return (
    <svg
      width={sizePx}
      height={sizePx}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0 transition-transform duration-300 group-hover:scale-105"
    >
      <defs>
        <linearGradient id={`greg-grad-${statusMode}`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={colorScheme.primary} stopOpacity={0.9} />
          <stop offset="100%" stopColor={colorScheme.secondary} stopOpacity={0.6} />
        </linearGradient>
      </defs>

      {/* Sentinel Crown Shielded Chassis - Electric Neon Purple Edition */}
      <path
        d="M26 12L32 6L38 12H48L52 24L48 54L32 58L16 54L12 24L16 12H26Z"
        fill="#0a0f1d"
        stroke={colorScheme.primary}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />

      {/* Dual Volatility Antenna Horns */}
      <path d="M19 12L15 4M45 12L49 4" stroke={colorScheme.primary} strokeWidth="2" strokeLinecap="round" />
      <circle cx="15" cy="4" r="2" fill={colorScheme.eye} className={isActive ? 'animate-pulse' : ''} />
      <circle cx="49" cy="4" r="2" fill={colorScheme.eye} className={isActive ? 'animate-pulse' : ''} />

      {/* Forehead Matrix Flux Hex-Core */}
      <polygon
        points="32,13 37,16 37,22 32,25 27,22 27,16"
        fill="#040711"
        stroke={colorScheme.primary}
        strokeWidth="1.5"
      />
      {/* 4-Square Grid Matrix Flux Node */}
      <rect x="29.5" y="16.5" width="2" height="2" fill={colorScheme.eye} />
      <rect x="32.5" y="16.5" width="2" height="2" fill={colorScheme.eye} />
      <rect x="29.5" y="19.5" width="2" height="2" fill={colorScheme.eye} />
      <rect x="32.5" y="19.5" width="2" height="2" fill={colorScheme.eye} />

      {/* Greg's Volatility Equalizer Multi-Bar Visor Matrix */}
      <rect x="18" y="28" width="28" height="14" rx="3" fill="#040711" stroke={colorScheme.secondary} strokeWidth="1.5" />

      {/* 5-Bar Oscillating Volatility Equalizer Matrix */}
      <rect x="21" y="32" width="3" height="6" rx="0.5" fill={colorScheme.eye} className={isActive ? 'animate-pulse' : ''} />
      <rect x="26" y="30" width="3" height="10" rx="0.5" fill={colorScheme.eye} className={isActive ? 'animate-pulse' : ''} />
      <rect x="31" y="29" width="3" height="12" rx="0.5" fill={colorScheme.eye} className={isActive ? 'animate-pulse' : ''} />
      <rect x="36" y="30" width="3" height="10" rx="0.5" fill={colorScheme.eye} className={isActive ? 'animate-pulse' : ''} />
      <rect x="41" y="32" width="3" height="6" rx="0.5" fill={colorScheme.eye} className={isActive ? 'animate-pulse' : ''} />

      {/* Geometric Dotted Spread Grid Vocoder */}
      <line x1="24" y1="47" x2="40" y2="47" stroke={colorScheme.primary} strokeWidth="2" strokeLinecap="round" strokeDasharray="2 3" />
      <line x1="27" y1="51" x2="37" y2="51" stroke={colorScheme.secondary} strokeWidth="1.5" strokeLinecap="round" strokeDasharray="2 2" />

      {/* Lateral Grid Heat Fins */}
      <line x1="12" y1="24" x2="16" y2="24" stroke={colorScheme.primary} strokeWidth="1.5" strokeLinecap="round" />
      <line x1="12" y1="28" x2="16" y2="28" stroke={colorScheme.primary} strokeWidth="1.5" strokeLinecap="round" />
      <line x1="48" y1="24" x2="52" y2="24" stroke={colorScheme.primary} strokeWidth="1.5" strokeLinecap="round" />
      <line x1="48" y1="28" x2="52" y2="28" stroke={colorScheme.primary} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
};

/**
 * Robot Sentinel Archetype - Carl (Consensus & ML Alpha Master Core Synth)
 * Master Sentinel Crown chassis, customized with:
 * - Radiant Emerald Jade / Mint armor
 * - Panoramic Wide Visor Array with Dual Quantum Neural Core Beam Optics
 * - Central Quantum Neural Hexagon Core with Synaptic Node
 * - Smooth Acoustic Harmonic Vocoder
 */
export const CarlRobotSvg: React.FC<{
  statusMode: AgentStatusMode;
  colorScheme: { primary: string; secondary: string; glow: string; eye: string };
  sizePx: number;
}> = ({ statusMode, colorScheme, sizePx }) => {
  const isActive = statusMode === 'active' || statusMode === 'buy' || statusMode === 'take_profit';

  return (
    <svg
      width={sizePx}
      height={sizePx}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0 transition-transform duration-300 group-hover:scale-105"
    >
      {/* Central Crown Sentinel Crest - Radiant Emerald Edition */}
      <path
        d="M26 12L32 6L38 12H48L52 24L48 54L32 58L16 54L12 24L16 12H26Z"
        fill="#0a0f1d"
        stroke={colorScheme.primary}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />

      {/* Quantum Consensus Forehead Core (Hexagon) */}
      <polygon
        points="32,13 37,16 37,22 32,25 27,22 27,16"
        fill="#040711"
        stroke={colorScheme.primary}
        strokeWidth="1.5"
      />
      <circle
        cx="32"
        cy="19"
        r="2.5"
        fill={colorScheme.eye}
        className={isActive ? 'animate-pulse' : ''}
        style={{ transformOrigin: '32px 19px' }}
      />

      {/* High-Tech Panoramic Wide Visor Array */}
      <path
        d="M18 29L32 32L46 29L43 39L32 41L21 39L18 29Z"
        fill="#040711"
        stroke={colorScheme.secondary}
        strokeWidth="1.5"
      />

      {/* Multi-Agent Dual Core Beam Optics with Synaptic Bridge */}
      <ellipse
        cx="26"
        cy="35"
        rx="4"
        ry="2.5"
        fill={colorScheme.eye}
        className={isActive ? 'animate-pulse' : ''}
      />
      <ellipse
        cx="38"
        cy="35"
        rx="4"
        ry="2.5"
        fill={colorScheme.eye}
        className={isActive ? 'animate-pulse' : ''}
      />
      {/* Neural Synaptic Beam Connecting Both Optics */}
      <line x1="30" y1="35" x2="34" y2="35" stroke={colorScheme.eye} strokeWidth="1" strokeDasharray="1 1" />

      {/* Consensus Audio / Logic Vocoder Filter */}
      <line x1="26" y1="46" x2="38" y2="46" stroke={colorScheme.primary} strokeWidth="2" strokeLinecap="round" />
      <line x1="28" y1="50" x2="36" y2="50" stroke={colorScheme.secondary} strokeWidth="1.5" strokeLinecap="round" />

      {/* Side Neural Nodes */}
      <circle cx="14" cy="30" r="1.5" fill={colorScheme.primary} />
      <circle cx="50" cy="30" r="1.5" fill={colorScheme.primary} />
    </svg>
  );
};

/**
 * Robot Sentinel Archetype - Admission Gate / Zero-Tolerance Risk Sentinel
 * Built on Carl's Sentinel Crown chassis, customized with:
 * - Amethyst / Violet Royal Guard armor
 * - Fortified Aegis Security Visor & Shield Core
 */
export const GateRobotSvg: React.FC<{
  statusMode: AgentStatusMode;
  colorScheme: { primary: string; secondary: string; glow: string; eye: string };
  sizePx: number;
}> = ({ statusMode, colorScheme, sizePx }) => {
  const isActive = statusMode === 'active' || statusMode === 'buy' || statusMode === 'take_profit';

  return (
    <svg
      width={sizePx}
      height={sizePx}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0 transition-transform duration-300 group-hover:scale-105"
    >
      <path
        d="M26 12L32 6L38 12H48L52 24L48 54L32 58L16 54L12 24L16 12H26Z"
        fill="#0a0f1d"
        stroke={colorScheme.primary}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <polygon
        points="32,13 37,16 37,22 32,25 27,22 27,16"
        fill="#040711"
        stroke={colorScheme.primary}
        strokeWidth="1.5"
      />
      <circle cx="32" cy="19" r="2.5" fill={colorScheme.eye} className={isActive ? 'animate-pulse' : ''} />
      {/* Aegis Lock Visor */}
      <rect x="21" y="29" width="22" height="10" rx="2" fill="#040711" stroke={colorScheme.secondary} strokeWidth="1.5" />
      <circle cx="32" cy="34" r="3" fill={colorScheme.eye} className={isActive ? 'animate-pulse' : ''} />
      <path d="M26 47H38M29 51H35" stroke={colorScheme.primary} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
};

/**
 * Primary Agent Robot-Icon Component.
 * Unified on Carl's Sentinel-Crown master architecture, with distinctive facial plates & tactical color signatures:
 * - Fred: Cyber Gold / Amber with 0.618 Crosshair Sniper Reticle & Beacon
 * - Greg: Electric Neon Purple / Plasma Violet with 5-Band Volatility Equalizer Grid Visor
 * - Carl: Radiant Emerald Jade with Quantum Dual-Beam Optics & Consensus Neural Core
 * - Gate: Cobalt Sapphire / Security Blue with Aegis Security Visor
 *
 * Implements smooth, non-flashing ambient breathing animations designed for visual comfort and continuous engagement.
 */
export const AgentRobotIcon: React.FC<AgentRobotIconProps> = ({
  agentOrId,
  status,
  enabled = true,
  size = 'md',
  showPulseHalo = true,
  className = '',
  onClick,
}) => {
  const str =
    typeof agentOrId === 'string'
      ? agentOrId
      : `${agentOrId.id} ${agentOrId.type || ''} ${agentOrId.name || ''}`;
  const lower = str.toLowerCase();

  // Determine Agent Identity
  const isFred = lower.includes('fred') || lower.includes('fib');
  const isGreg = lower.includes('greg') || lower.includes('grid');
  const isCarl = lower.includes('carl') || lower.includes('combined') || lower.includes('ml');
  const isGate = lower.includes('gate') || lower.includes('admission');

  // Derive status mode
  let statusMode: AgentStatusMode = 'idle';
  if (!enabled) {
    statusMode = 'idle';
  } else if (typeof status === 'string') {
    const s = status.toLowerCase();
    if (s.includes('buy') || s === 'active_buy') {
      statusMode = 'buy';
    } else if (s.includes('tp') || s.includes('profit') || s.includes('harvest')) {
      statusMode = 'take_profit';
    } else if (s.includes('err') || s.includes('sell') || s.includes('stop') || s.includes('alert')) {
      statusMode = 'error';
    } else if (s.includes('active') || s.includes('online') || s.includes('running') || s.includes('scanning')) {
      statusMode = 'active';
    } else {
      statusMode = 'idle';
    }
  } else if (enabled) {
    statusMode = 'active';
  }

  // Size mapping
  const sizeMap = {
    xs: { px: 24, container: 'w-7 h-7', dot: 'w-1.5 h-1.5' },
    sm: { px: 32, container: 'w-9 h-9', dot: 'w-2 h-2' },
    md: { px: 44, container: 'w-12 h-12', dot: 'w-2.5 h-2.5' },
    lg: { px: 56, container: 'w-16 h-16', dot: 'w-3 h-3' },
    xl: { px: 72, container: 'w-20 h-20', dot: 'w-3.5 h-3.5' },
  };
  const sizeConfig = sizeMap[size] || sizeMap.md;

  // Color theme definition based on Agent Signature & Status
  const getTheme = () => {
    // Determine Base Signature Colors for this specific Agent
    const agentBase = isFred
      ? {
          primary: '#f59e0b',
          secondary: '#b45309',
          eye: '#fbbf24',
          glow: 'rgba(245, 158, 11, 0.4)',
          haloClass: 'bg-amber-500/15 border-amber-500/40 shadow-[0_0_15px_rgba(245,158,11,0.25)]',
          dotClass: 'bg-amber-400',
          pingClass: 'bg-amber-400',
          labelColor: 'text-amber-400',
        }
      : isGreg
      ? {
          primary: '#a855f7',
          secondary: '#7e22ce',
          eye: '#c084fc',
          glow: 'rgba(168, 85, 247, 0.4)',
          haloClass: 'bg-purple-500/15 border-purple-500/40 shadow-[0_0_15px_rgba(168,85,247,0.25)]',
          dotClass: 'bg-purple-400',
          pingClass: 'bg-purple-400',
          labelColor: 'text-purple-400',
        }
      : isCarl
      ? {
          primary: '#10b981',
          secondary: '#059669',
          eye: '#34d399',
          glow: 'rgba(16, 185, 129, 0.4)',
          haloClass: 'bg-emerald-500/15 border-emerald-500/40 shadow-[0_0_15px_rgba(16,185,129,0.25)]',
          dotClass: 'bg-emerald-400',
          pingClass: 'bg-emerald-400',
          labelColor: 'text-emerald-400',
        }
      : {
          primary: '#3b82f6',
          secondary: '#1d4ed8',
          eye: '#60a5fa',
          glow: 'rgba(59, 130, 246, 0.4)',
          haloClass: 'bg-blue-500/15 border-blue-500/40 shadow-[0_0_15px_rgba(59,130,246,0.25)]',
          dotClass: 'bg-blue-400',
          pingClass: 'bg-blue-400',
          labelColor: 'text-blue-400',
        };

    switch (statusMode) {
      case 'take_profit':
        return {
          ...agentBase,
          labelText: 'HARVESTING TP',
        };
      case 'buy':
        return {
          ...agentBase,
          labelText: 'ACTIVE BUY',
        };
      case 'active':
        return {
          ...agentBase,
          labelText: 'ACTIVE / TRADING',
        };
      case 'error':
        return {
          primary: '#f43f5e',
          secondary: '#be123c',
          glow: 'rgba(244, 63, 94, 0.4)',
          eye: '#f43f5e',
          haloClass: 'bg-rose-500/20 border-rose-500/50 shadow-[0_0_15px_rgba(244,63,94,0.35)]',
          dotClass: 'bg-rose-400',
          pingClass: 'bg-rose-400',
          labelText: 'RISK / STOP LOSS',
          labelColor: 'text-rose-400',
        };
      case 'idle':
      default:
        return {
          primary: '#64748b',
          secondary: '#334155',
          glow: 'rgba(100, 116, 139, 0.2)',
          eye: '#94a3b8',
          haloClass: 'bg-slate-800/60 border-slate-700/60 shadow-none',
          dotClass: 'bg-slate-400',
          pingClass: 'bg-slate-400',
          labelText: 'IDLE / STANDBY',
          labelColor: 'text-slate-400',
        };
    }
  };

  const theme = getTheme();

  return (
    <div
      onClick={onClick}
      className={`relative inline-flex items-center justify-center group ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      {/* Soft Soothing Ambient Pulse Ring (Smooth 2s easing, non-flashing) */}
      {showPulseHalo && statusMode !== 'idle' && (
        <span
          className={`absolute -inset-1 rounded-2xl opacity-40 animate-pulse ${theme.pingClass}`}
          style={{ animationDuration: '2.5s' }}
        />
      )}

      {/* Cybernetic Container Shell */}
      <div
        className={`${sizeConfig.container} rounded-2xl border flex items-center justify-center transition-all duration-300 relative z-10 ${theme.haloClass}`}
      >
        {/* Render Specific Agent Sentinel Variant */}
        {isFred && <FredRobotSvg statusMode={statusMode} colorScheme={theme} sizePx={sizeConfig.px} />}
        {isGreg && <GregRobotSvg statusMode={statusMode} colorScheme={theme} sizePx={sizeConfig.px} />}
        {isCarl && <CarlRobotSvg statusMode={statusMode} colorScheme={theme} sizePx={sizeConfig.px} />}
        {isGate && <GateRobotSvg statusMode={statusMode} colorScheme={theme} sizePx={sizeConfig.px} />}
        {!isFred && !isGreg && !isCarl && !isGate && (
          <CarlRobotSvg statusMode={statusMode} colorScheme={theme} sizePx={sizeConfig.px} />
        )}

        {/* Status Indicator LED Core in bottom-right corner */}
        <span className="absolute -bottom-0.5 -right-0.5 flex h-2.5 w-2.5 items-center justify-center">
          {statusMode !== 'idle' && (
            <span
              className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-60 ${theme.dotClass}`}
              style={{ animationDuration: '2s' }}
            />
          )}
          <span
            className={`relative inline-flex rounded-full h-2 w-2 border border-[#0a0f1d] ${theme.dotClass}`}
          />
        </span>
      </div>
    </div>
  );
};
