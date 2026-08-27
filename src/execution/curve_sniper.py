"""On-Chain Execution Routing and RPC Broadcaster (Module 3: Sniper)."""

import logging
import json
import os
import urllib.request
import urllib.error
import base64
import time
import asyncio
from enum import Enum
from typing import Dict, Any, Optional, Tuple

try:
    from dynamic_fee_matrix import calculate_optimal_tip
except ImportError:
    calculate_optimal_tip = None
    logger = logging.getLogger("orchestrator.curve_sniper")
    logger.warning("dynamic_fee_matrix not available — optimal tip calculation disabled")

try:
    from order_flow_toxicity import is_flow_toxic
except ImportError:
    is_flow_toxic = None
    if 'logger' not in dir():
        logger = logging.getLogger("orchestrator.curve_sniper")
    logger.warning("order_flow_toxicity not available — flow toxicity check disabled")

try:
    import dotenv
    dotenv.load_dotenv()
except ImportError:
    def _fallback_load_dotenv(dotenv_path=".env"):
        if os.path.exists(dotenv_path):
            try:
                with open(dotenv_path, "r", encoding="utf-8") as f:
                    for line in f:
                        line = line.strip()
                        if not line or line.startswith("#") or "=" not in line:
                            continue
                        k, v = line.split("=", 1)
                        k = k.strip()
                        v = v.strip().strip('"').strip("'")
                        if k and k not in os.environ:
                            os.environ[k] = v
            except Exception:
                pass
    _fallback_load_dotenv()
    _fallback_load_dotenv(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), ".env"))

try:
    from solders.keypair import Keypair
    from solders.transaction import VersionedTransaction
    from solders.message import to_bytes_versioned
    import base58
    SOLANA_SDK_AVAILABLE = True
except ImportError:
    Keypair = None
    VersionedTransaction = None
    to_bytes_versioned = None
    base58 = None
    SOLANA_SDK_AVAILABLE = False

logger = logging.getLogger("orchestrator.curve_sniper")

# --- RESTORED MISSING DEFINITIONS TO RESOLV PYLANCE ERRORS ---
class ExecutionStrategy(Enum):
    SUB_SECOND_SNIPE = "SUB_SECOND_SNIPE"
    MOMENTUM_BREAKOUT = "MOMENTUM_BREAKOUT"

class ExecutionResult:
    def __init__(self, success: bool, signature: Optional[str] = None, metadata: Optional[Dict[str, Any]] = None):
        self.success: bool = success
        self.transaction_signature: Optional[str] = signature
        self.metadata: Dict[str, Any] = metadata or {}
# -------------------------------------------------------------

class CurveSniper:
    TP_EXECUTION_LAG_FACTOR: float = 0.97

    def __init__(self, config: Optional[Dict[str, Any]] = None):
        self.config: Dict[str, Any] = config or {}
        global_settings: Dict[str, Any] = self.config.get("GLOBAL_SETTINGS", {}) or {}
        risk_management: Dict[str, Any] = self.config.get("RISK_MANAGEMENT", {}) or {}

        self.position_size_sol: float = float(global_settings.get("INITIAL_POSITION_SIZE_SOL", 0.5))
        self.max_price_impact: float = float(global_settings.get("MAX_PRICE_IMPACT_PCT", 5.0)) / 100.0
        self.mock_mode: bool = bool(global_settings.get("MOCK_SHADOW_MODE", True))
        
        # Pulling the optimized -5% stop loss from config.json
        self.stop_loss_pct: float = float(risk_management.get("stop_loss_pct", 0.05))
        self.stop_loss_multiple: float = 1.0 - self.stop_loss_pct 

        # Pulling Helius RPC securely from env
        self.helius_api_key = self._get_env_key("HELIUS_API_KEY")
        self.helius_rpc_url = f"https://mainnet.helius-rpc.com/?api-key={self.helius_api_key}"

    def _sanitize_env_var(self, value: Optional[str]) -> str:
        if not value:
            return ""
        return value.strip().strip('"').strip("'").lstrip("=")

    def _get_env_key(self, key_name: str, fallback_key: Optional[str] = None, default_val: str = "") -> str:
        val = os.getenv(key_name)
        if not val and fallback_key:
            val = os.getenv(fallback_key)
        return self._sanitize_env_var(val if val is not None else default_val)

    def _detect_cabal_bundle(self, token_mint: str) -> bool:
        if not self.helius_api_key:
            # Fail OPEN (allow trade) when Helius key is missing - don't block all tokens
            logger.warning("HELIUS_API_KEY not found. Cabal detection skipped (fail-open).")
            return False

        try:
            payload = {
                "jsonrpc": "2.0",
                "id": 1,
                "method": "getTokenLargestAccounts",
                "params": [token_mint]
            }
            response = requests.post(self.helius_rpc_url, json=payload, timeout=5)
            accounts = response.json().get('result', {}).get('value', [])

            if not accounts:
                # No account data available - fail open, don't block
                logger.warning(f"No largest accounts data for {token_mint[:12]}, cabal check skipped")
                return False

            top_wallets = [acc['address'] for acc in accounts[:10]]
            cluster_map = {}

            for wallet in top_wallets:
                sig_payload = {
                    "jsonrpc": "2.0",
                    "id": 1,
                    "method": "getSignaturesForAddress",
                    "params": [wallet, {"limit": 5}]
                }
                sig_res = requests.post(self.helius_rpc_url, json=sig_payload, timeout=5)
                sigs = sig_res.json().get('result', [])

                if sigs:
                    cluster_map[wallet] = sigs[-1].get('blockTime', 0)

                time.sleep(0.05)

            tx_times = sorted([t for t in cluster_map.values() if t > 0])

            if len(tx_times) >= 5:
                time_delta = tx_times[4] - tx_times[0]
                if time_delta <= 60:
                    print(f"CABAL DETECTED: {token_mint} | 5+ top holders funded within {time_delta}s of each other.")
                    return True

            return False

        except Exception as e:
            # Fail OPEN on RPC errors - don't block all tokens due to network issues
            logger.warning(f"RPC failure during bundle detection (non-blocking): {e}")
            return False

    def classify_strategy(self, age_seconds: float, assigned_tier: int) -> ExecutionStrategy:
        if age_seconds <= 3.0 and assigned_tier >= 900:
            return ExecutionStrategy.SUB_SECOND_SNIPE
        return ExecutionStrategy.MOMENTUM_BREAKOUT

    def calculate_dynamic_exit_slippage(self, position_size_sol: float, virtual_sol_reserves: float) -> int:
        impact_ratio = position_size_sol / max(1.0, virtual_sol_reserves)
        base_slippage = int(self.max_price_impact * 100)
        
        if impact_ratio > 0.02:
            return min(15, int(base_slippage * 1.5))
        return base_slippage

    def calculate_constant_product_output(self, delta_x: float, x_reserves: float, y_reserves: float, fee_multiplier: float = 0.99) -> Tuple[float, float]:
        gamma_delta_x = delta_x * fee_multiplier
        delta_y = (gamma_delta_x * y_reserves) / (x_reserves + gamma_delta_x)
        
        if delta_y <= 0:
            return 0.0, 1.0

        executed_rate = gamma_delta_x / delta_y
        initial_rate = x_reserves / y_reserves
        price_impact = (executed_rate - initial_rate) / initial_rate
        return delta_y, price_impact

    def _sign_and_broadcast_trade(self, payload: Dict[str, Any], max_retries: int = 3) -> ExecutionResult:
        private_key_b58 = self._get_env_key("SENDER_PRIVATE_KEY", "SOLANA_PRIVATE_KEY")
        rpc_url = self._get_env_key("SOLANA_RPC_URL", default_val="https://api.mainnet-beta.solana.com")
        public_key = self._get_env_key("SENDER_PUBLIC_KEY")

        if not private_key_b58 or not rpc_url:
            return ExecutionResult(success=False, metadata={"abort_reason": "Missing Credentials"})

        if not SOLANA_SDK_AVAILABLE or Keypair is None or VersionedTransaction is None or base58 is None:
            return ExecutionResult(success=False, metadata={"abort_reason": "Missing Dependencies"})

        try:
            keypair = Keypair.from_bytes(base58.b58decode(private_key_b58))
            if not payload.get("publicKey"):
                payload["publicKey"] = public_key if public_key else str(keypair.pubkey())

            for attempt in range(1, max_retries + 1):
                req = urllib.request.Request(
                    "https://pumpportal.fun/api/trade-local",
                    data=json.dumps(payload).encode("utf-8"),
                    headers={"Content-Type": "application/json"}
                )

                try:
                    with urllib.request.urlopen(req, timeout=5) as response:
                        tx_data = response.read()
                        versioned_tx = VersionedTransaction.from_bytes(tx_data)
                        if to_bytes_versioned is not None:
                            sig = keypair.sign_message(to_bytes_versioned(versioned_tx.message))
                            versioned_tx.signatures = [sig]
                        else:
                            versioned_tx = VersionedTransaction(versioned_tx.message, [keypair])

                        b64_tx = base64.b64encode(bytes(versioned_tx)).decode("utf-8")
                        broadcast_payload = {
                            "jsonrpc": "2.0",
                            "id": 1,
                            "method": "sendTransaction",
                            "params": [b64_tx, {"encoding": "base64", "preflightCommitment": "confirmed"}]
                        }

                        broadcast_req = urllib.request.Request(
                            rpc_url,
                            data=json.dumps(broadcast_payload).encode("utf-8"),
                            headers={"Content-Type": "application/json"}
                        )

                        with urllib.request.urlopen(broadcast_req, timeout=5) as broadcast_res:
                            res_json = json.loads(broadcast_res.read().decode("utf-8"))
                            if "result" in res_json:
                                signature = str(res_json["result"])
                                return ExecutionResult(success=True, signature=signature, metadata={"priority_fee_sol": payload.get("priorityFee")})
                except Exception:
                    pass

                time.sleep(2.0 ** (attempt - 1))

            return ExecutionResult(success=False, metadata={"abort_reason": "RPC Broadcast Retries Exhausted"})
        except Exception as e:
            return ExecutionResult(success=False, metadata={"abort_reason": str(e)})

    def execute_offensive_routing(
        self, 
        token_mint: str, 
        x_sol: float, 
        y_tokens: float, 
        score: int,
        telemetry: Optional[Dict[str, Any]] = None
    ) -> ExecutionResult:
        telemetry_payload = telemetry or {}
        
        # --- CABAL BUNDLE DETECTION (config-controlled) ---
        # Runs in both mock and live mode so shadow testing validates the filter
        cabal_enabled = bool(self.config.get("ADMISSION_GATES", {}).get("enable_cabal_detection", False))
        if cabal_enabled:
            try:
                if self._detect_cabal_bundle(token_mint):
                    return ExecutionResult(success=False, metadata={"abort_reason": "Cabal Bundle Detected"})
            except Exception as e:
                logger.warning(f"Cabal detection error (non-blocking): {e}")

        # --- ORDER FLOW TOXICITY CHECK (config-controlled, graceful fallback) ---
        toxicity_enabled = bool(self.config.get("ADMISSION_GATES", {}).get("enable_flow_toxicity_check", False))
        if toxicity_enabled:
            try:
                if is_flow_toxic and is_flow_toxic(token_mint, telemetry_payload):
                    return ExecutionResult(success=False, metadata={"abort_reason": "Order Flow Toxicity Detected"})
            except Exception as e:
                logger.warning(f"Flow toxicity check error (non-blocking): {e}")

        tokens_out, price_impact = self.calculate_constant_product_output(self.position_size_sol, x_sol, y_tokens)
        
        if price_impact > self.max_price_impact:
            return ExecutionResult(success=False, metadata={"abort_reason": "Price Impact Breach"})

        token_age = float(telemetry_payload.get("token_age_seconds", 30.0))
        strategy = self.classify_strategy(token_age, score)
        
        if calculate_optimal_tip is not None:
            priority_fee = calculate_optimal_tip(self.position_size_sol)
        else:
            priority_fee = 0.001  # fallback tip when dynamic_fee_matrix unavailable

        if self.mock_mode:
            mock_signature = f"paper_buy_{token_mint[:8]}_{int(time.time())}"
            return ExecutionResult(
                success=True, 
                signature=mock_signature, 
                metadata={
                    "rent_swept_sol": 0.002, 
                    "mode": "PAPER_TRADING", 
                    "tokens_acquired": tokens_out,
                    "strategy": strategy.value
                }
            )

        payload: Dict[str, Any] = {
            "action": "buy",
            "mint": token_mint,
            "amount": self.position_size_sol,
            "denominatedInSol": "true",
            "slippage": int(self.max_price_impact * 100),
            "priorityFee": priority_fee,
            "pool": "pump"
        }
        return self._sign_and_broadcast_trade(payload, max_retries=3)

    def execute_exit_routing(
        self, 
        token_mint: str, 
        token_amount: float, 
        is_final_rung: bool,
        virtual_sol_reserves: float = 30.0
    ) -> ExecutionResult:
        dynamic_slippage = self.calculate_dynamic_exit_slippage(self.position_size_sol, virtual_sol_reserves)

        if self.mock_mode:
            mock_signature = f"paper_sell_{token_mint[:8]}_{int(time.time())}"
            return ExecutionResult(
                success=True, 
                signature=mock_signature, 
                metadata={"rent_swept_sol": 0.002, "mode": "PAPER_TRADING", "applied_slippage": dynamic_slippage}
            )

        payload: Dict[str, Any] = {
            "action": "sell",
            "mint": token_mint,
            "amount": "100%" if is_final_rung else str(int(token_amount)),
            "denominatedInSol": "false",
            "slippage": dynamic_slippage,
            "priorityFee": calculate_optimal_tip(token_amount * 0.5), 
            "pool": "pump"
        }
        return self._sign_and_broadcast_trade(payload, max_retries=3)

    async def execute_swap_entry(
        self, 
        token_mint: str, 
        amount_sol: float, 
        current_score: int, 
        pool_state: Dict[str, Any]
    ) -> ExecutionResult:
        # Cabal bundle detection and order flow toxicity checks are now
        # config-controlled and executed inside execute_offensive_routing.
        # Enable via ADMISSION_GATES.enable_cabal_detection and enable_flow_toxicity_check.

        if amount_sol > 0:
            self.position_size_sol = amount_sol
            
        sol_volume_30s = float(pool_state.get("buy_sol_total_30s", pool_state.get("sol_amount", 0.0)))
        x_reserves = max(30.0, 30.0 + sol_volume_30s)
        virtual_k = 32_190_000_000.0
        y_reserves = virtual_k / x_reserves

        return await asyncio.to_thread(
            self.execute_offensive_routing, 
            token_mint, 
            x_reserves, 
            y_reserves, 
            current_score,
            pool_state
        )