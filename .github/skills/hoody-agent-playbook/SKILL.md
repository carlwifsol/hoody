---
name: hoody-agent-playbook
description: Define the live mission, goals, and decision rules for the Hoody agent runtime so each strategy knows what it is trying to achieve and how success is measured.
---

# Hoody Agent Playbook

This is the human-readable mission statement for the live agent runtime. It exists to make the system’s purpose explicit without changing the execution model.

## Mission statement

The live runtime is agent-first and strategy-driven. The goal is to:

- scan token telemetry for valid entry conditions
- let each agent form its own BUY/SELL/HOLD signal from the data
- accumulate positions only when the setup is strong enough
- keep the strategy focused on maximizing profitable 2.0x+ take-profit events
- require proof before calling any strategy complete

This mission is encoded in the actual runtime logic in [swarm_worker.py](C:/Users/Charl/hoOdy/hoody/swarm_worker.py), not in slash commands.

## Why this exists

The runtime does not require literal `/plan` or `/goals` commands to act. The agent behavior is already defined by:

- the `evaluate()` methods for each strategy
- the confidence and score thresholds
- the proof gate and completion logic
- the machine-readable contract fields such as `looking_for`, `next_required_action`, `proof_of_edge`, and `completion_gate`

That means the actual mission is already operational and live, even without chat-based goals.

## Agent goals by strategy

### 1) FibonacciStrategyAgent goal

Primary objective:
- find a retracement setup with alignment, trend support, and buy pressure

What it is looking for:
- valid price and market cap
- Fibonacci support or retracement zone alignment
- trend that is not collapsing
- strong enough buy pressure to support entry
- liquidity that makes the setup tradeable

Operational rule:
- BUY when a fib zone is aligned with strong price support and sustained demand
- SELL when the setup breaks down or the retracement becomes weaker than the risk setup allows
- HOLD when the conditions are not strong enough to justify entry

Purpose:
- precision entries around pullback and demand confluence

### 2) AdaptiveGridStrategyAgent goal

Primary objective:
- find a structured volatility regime that supports a profitable grid-like execution path

What it is looking for:
- healthy volatility
- acceptable grid spacing
- trend that remains valid
- buy pressure and acceleration confirming momentum
- valid market cap and liquidity conditions

Operational rule:
- BUY in a stable but active regime where volume, spacing, and trend all line up
- SELL when the regime looks unstable or the trend reverses under pressure
- HOLD when the market is too noisy or the grid structure is not valid

Purpose:
- accumulate in active ranges while retaining strict risk-aware exits

### 3) CombinedStrategyAgent goal

Primary objective:
- combine both strategies into one risk-adjusted decision path

What it is looking for:
- agreement between Fibonacci and grid logic
- or a strong lead from one strategy when the other is neutral
- evidence that momentum remains favorable without over-allocating risk

Operational rule:
- BUY when both agree or one strategy clearly dominates the setup
- SELL when both agree on exit pressure or one strategy strongly dominates a reversal
- HOLD when the combined evidence remains too weak

Purpose:
- maximize quality of entries while reducing false positives and excess sizing

## Success metric

The runtime’s completion rule is explicit:

- no strategy is complete until it has verified evidence that the trade reached or exceeded the minimum 2.0x take-profit threshold
- lower outcomes do not satisfy the strategy mission
- the system tracks `completion_gate` and `proof_status` to determine whether the edge is proven

This is the true “goal” encoded in the runtime: accumulate valid setups and prove they convert into repeated 2.0x+ winning outcomes.

## Execution flow without slash commands

The live path works like this:

1. telemetry arrives
2. each agent evaluates the token
3. each agent emits BUY/SELL/HOLD with score and confidence
4. the combined strategy resolves the most credible outcome
5. the runtime records the contract, proof fields, and completion status
6. only a verified 2.0x+ outcome qualifies as strategy completion

This means there is no need for an artificial `/plan` command to make the agents “work on goals.” The purpose is already embedded in the strategy logic and proof gate.

## Recommended human playbook

If you want the system to feel explicit and governable, use this operational playbook:

- Fibonacci agent: pursue retracement and demand confluence setups
- AdaptiveGrid agent: pursue active and structured range regimes
- Combined agent: prefer agreement-first execution and strong single-agent dominance when appropriate
- Completion target: verify 2.0x+ outcomes before treating a strategy as complete
- Hold rule: do not force entries when the evidence is weak or the market regime is unstable

## Practical interpretation

The agents are not aimless. Their real mission is:

- find the highest-quality token opportunities
- buy only when the setup matches their regime
- protect against reversal and breakdown conditions
- keep proving the edge by producing repeated profitable outcomes
- treat 2.0x+ as the minimum proof of valid strategy success

This is the actual playbook the runtime follows today.
