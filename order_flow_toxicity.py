import requests
import os
import time
from dotenv import load_dotenv

load_dotenv()

def is_flow_toxic(token_mint: str) -> bool:
    """
    Analyzes the last 40 transactions on the mint.
    Measures MEV failure rates and unique signer density to calculate order flow toxicity.
    Returns True if toxic (cabal dump / sandwich swarm), False if healthy accumulation.
    """
    helius_key = os.getenv("HELIUS_API_KEY")
    if not helius_key:
        print("❌ FATAL: HELIUS_API_KEY missing.")
        return True

    rpc_url = f"https://mainnet.helius-rpc.com/?api-key={helius_key}"

    try:
        payload = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "getSignaturesForAddress",
            "params": [token_mint, {"limit": 40}]
        }
        
        response = requests.post(rpc_url, json=payload, timeout=5)
        sigs = response.json().get('result', [])
        
        if not sigs or len(sigs) < 10:
            return False # Insufficient data to assume toxicity
            
        error_count = sum(1 for s in sigs if s.get('err') is not None)
        total_txs = len(sigs)
        
        error_ratio = error_count / total_txs
        
        # Mathematical Toxicity Metric 1: MEV Swarm Detection
        # If >45% of recent transactions are failing, the mempool is crowded with sandwich bots dumping.
        if error_ratio > 0.45:
            print(f"🚨 TOXIC FLOW: {error_ratio*100:.1f}% transaction failure rate. Mempool is hostile.")
            return True

        # Mathematical Toxicity Metric 2: Unique Signer Velocity
        # (In a Tier-1 live environment, this parses instruction data. Here we measure block density.)
        blocks = [s.get('slot') for s in sigs]
        unique_blocks = len(set(blocks))
        block_density = total_txs / max(1, unique_blocks)
        
        if block_density > 8.0:
            print(f"🚨 TOXIC FLOW: {block_density:.1f} txs/block density. Coordinated state change detected.")
            return True

        return False

    except Exception as e:
        print(f"RPC Failure in Flow Toxicity: {e}")
        return True # Default to rejection on failure

if __name__ == "__main__":
    # Test on a known high-volume token
    is_toxic = is_flow_toxic("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v") # USDC for testing
    print(f"Toxicity State: {'TOXIC' if is_toxic else 'HEALTHY'}")