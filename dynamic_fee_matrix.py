import requests
import os
from dotenv import load_dotenv

load_dotenv()

def calculate_optimal_tip(expected_profit_sol: float) -> float:
    """
    Queries Helius for block congestion, calculates the 75th percentile fee, 
    and caps the tip at 15% of expected profit to mathematically preserve EV.
    """
    helius_key = os.getenv("HELIUS_API_KEY")
    if not helius_key:
        return 0.005 # Fallback

    rpc_url = f"https://mainnet.helius-rpc.com/?api-key={helius_key}"
    
    try:
        payload = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "getRecentPrioritizationFees",
            "params": []
        }
        
        response = requests.post(rpc_url, json=payload, timeout=5)
        fees = response.json().get('result', [])
        
        if not fees:
            return 0.001
            
        recent_fees = sorted([f['prioritizationFee'] for f in fees[-20:] if f['prioritizationFee'] > 0])
        
        if not recent_fees:
            return 0.001
            
        # Calculate 75th percentile manually for competitive block inclusion
        index = int(len(recent_fees) * 0.75)
        p75_micro_lamports = recent_fees[index]
        
        # Convert microLamports per Compute Unit to SOL (assuming ~100k CU for Pump.fun swap)
        p75_sol = (p75_micro_lamports * 100_000) / 1_000_000_000_000_000
        
        baseline_fee = max(0.001, p75_sol)
        
        # Tip = Baseline + (EV_Delta * 0.15)
        max_allowable_tip = expected_profit_sol * 0.15
        
        optimal_tip = min(baseline_fee, max_allowable_tip)
        return round(optimal_tip, 6)
        
    except Exception:
        return 0.005

if __name__ == "__main__":
    # Test execution for a standard 0.03 SOL entry aiming for a 2x (0.03 SOL profit)
    tip = calculate_optimal_tip(0.03)
    print(f"Optimal Dynamic Tip Calculated: {tip} SOL")