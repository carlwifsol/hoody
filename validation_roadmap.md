# H00DY-OS Validation Roadmap

## 1. Out-of-Sample Backtesting
- **Action:** Replay 7 days of raw `HeliusHistoricalPriceProvider` data through `fib_telemetry_adapter.py`.
- **Acceptance Gate:** Minimum 300 simulated trades generating `fib_eligible=True`.

## 2. Slippage & Fee Calibration
- **Action:** Apply a strict 1% slippage penalty and 0.002 SOL network fee to all shadow-forced entries.
- **Acceptance Gate:** The shadow PnL must maintain a positive expected value (EV > 1.10) after accounting for maximum adversarial slippage.

## 3. Shadow/Paper Live Forward Testing
- **Action:** Run the Fibonacci adapter on Mainnet with `shadow_forced=True` and `MOCK_SHADOW_MODE=True` for 72 hours.
- **Acceptance Gate:** Ensure `fib_reason` logs accurately match real-time TradingView charts without crashing the async event loop.