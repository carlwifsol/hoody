---
name: hoody-agent-strategies
description: Explain the three live strategy agents, their exact screening criteria, and the base strategy logic they use when deciding BUY, SELL, or HOLD.
---

# Hoody Agent Strategies

This skill captures the current runtime strategy logic used by the three live strategy agents in [swarm_worker.py](C:/Users/Charl/hoOdy/hoody/swarm_worker.py): Fibonacci, AdaptiveGrid, and CombinedFibonacciGrid.

## Core runtime idea

The live system is agent-first: each agent evaluates the same telemetry and produces its own decision. The decision logic is not a hidden safety override; it is a strategy output. The runtime records these decisions into the agent contract and logs them for proof.

## 1) FibonacciStrategyAgent

What it is looking for:
- A valid price and market cap
- A Fibonacci retracement zone near a strong support/resistance area
- Trend strength that is not collapsing
- Buy pressure that is strong enough to show real demand
- Liquidity depth that supports a valid entry

Exact base logic:
- Reads:
  - `price`
  - `swing_high`, `swing_low`
  - `trend_strength`
  - `fib_alignment` / `fib_score`
  - `fib_retracement_level`
  - `market_cap_usd`
  - buy-pressure metrics from `_extract_buy_pressure()`
  - `initial_liquidity_sol_depth`
- Builds a retracement proximity score using the nearest Fibonacci level (`0.382`, `0.5`, `0.618`)
- Computes a weighted score from:
  - fib zone score
  - market score
  - trend score
  - buy pressure + liquidity

BUY condition:
- `fib_zone_score >= 55`
- `trend_strength >= -0.10`
- `pressure_score >= 40`
- `market_cap_usd > 0`

SELL condition:
- `fib_zone_score >= 70`
- and one of the following is true:
  - `trend_strength <= -0.15`
  - `pressure_score <= 30`
  - `fib_level >= 0.786`

Interpretation:
- This agent wants a setup where price is near an attractive Fibonacci retracement while momentum and buying pressure remain healthy.
- It exits when momentum weakens or the retracement becomes too stretched.

## 2) AdaptiveGridStrategyAgent

What it is looking for:
- A healthy volatility regime
- Grid spacing that is consistent with an exploitable range
- Trend direction that is not broken down
- Buy pressure and acceleration that confirm momentum

Exact base logic:
- Reads:
  - `price`
  - `volatility`
  - `trend_strength`
  - `grid_spacing_pct`
  - `market_cap_usd`
  - buy-pressure metrics
  - acceleration information
- Creates a score from:
  - volatility score
  - spacing score
  - trend score
  - pressure + acceleration score

BUY condition:
- `volatility_score >= 55`
- `spacing_score >= 45`
- `trend_strength >= -0.05`
- `pressure_score >= 35`
- `market_cap_usd > 0`

SELL condition:
- `volatility_score >= 70`
- and one of the following is true:
  - `trend_strength <= -0.20`
  - `acceleration_score <= 35`
  - `pressure_score <= 30`

Interpretation:
- This agent wants a market that is volatile enough to create a usable grid but not so unstable that it is breaking down.
- It likes structured, directional, range-aware momentum followed by controlled exits.

## 3) CombinedStrategyAgent

What it is looking for:
- Agreement between Fibonacci and grid logic
- Or a strong single-agent lead when the other is neutral
- A combined signal that keeps sizing reduced when both agents agree

Exact base logic:
- Evaluates both child agents first
- Then chooses the strongest combined outcome:

BUY if both agents agree:
- `fib_decision.action == "BUY" and grid_decision.action == "BUY"`
- combined score = weighted blend of both scores
- sizing is reduced to keep risk controlled

SELL if both agents agree:
- `fib_decision.action == "SELL" and grid_decision.action == "SELL"`
- combined score = weighted blend

Single-agent dominance rules:
- Fibonacci exit dominates when:
  - fib score >= 72
  - pressure score <= 40
  - trend <= -0.05
- Grid exit dominates when:
  - grid score >= 72
  - pressure score <= 40
  - volatility >= 0.45
- Fibonacci buy leads when:
  - fib score >= 72
  - pressure score >= 50
  - market cap > 0
- Grid buy leads when:
  - grid score >= 72
  - pressure score >= 45
  - market cap > 0

Interpretation:
- This is the risk-aware combined view: if both agents agree, it acts with higher confidence and less sizing.
- If only one agent is strong, it allows that agent to lead while still checking pressure, market cap, and trend regime.

## Base strategy summary

The three agents are not random; they follow a structured pattern:

- Fibonacci: precision pullback + trend + demand confirmation
- AdaptiveGrid: volatility + spacing + acceleration + pressure confirmation
- Combined: agreement-first, strong single-agent lead second, hold otherwise

## What they are trying to maximize

Your stated objective is:
- scan tokens for high-probability entries
- accumulate positions only when the signal is strong enough
- trigger as many profitable exits as possible
- minimum acceptable move is 2.0x
- higher multiples are better
- consistent 2x results are acceptable evidence for completion

The current runtime logic already reflects that target in the proof gate and completion logic in [swarm_worker.py](C:/Users/Charl/hoOdy/hoody/swarm_worker.py): the strategy contract marks a trade as complete only after verified evidence and minimum 2.0x take-profit logic is met.

## Practical usage

If the user needs to reason about which strategy to test first:
- Start with Fibonacci when it is a clean retracement + trend + buy-pressure setup
- Start with AdaptiveGrid when the market is range-like but still active and volatile
- Use Combined when both agents agree or when one agent is clearly dominating
