import time
import random

class IngestionAgent:
    def __init__(self):
        print("[INIT] Ingestion & Filter Agent Online.")
        print("[CONFIG] Gates: Min 22 Buys | Min 8 Wallets | Min 1.2 SOL Density")

    def evaluate_stream(self, token_name, buys, wallets, sol_density, market_cap):
        print(f"\n[SCAN] Ingesting telemetry for ${token_name}...")
        time.sleep(0.8)
        
        # Check admission gates
        passed_gates = buys >= 22 and wallets >= 8 and sol_density >= 1.2 and market_cap <= 50000
        
        if passed_gates:
            print(f"[MATCH] 🟢 ${token_name} passed all admission gates!")
            print(f"        Snapshot -> Buys: {buys} | Wallets: {wallets} | Density: {sol_density} SOL | MC: ${market_cap:,.2f}")
            return True
        else:
            print(f"[REJECT] 🔴 ${token_name} failed gates. Criteria not met.")
            return False

class LifecycleAgent:
    def __init__(self):
        print("[INIT] Execution & Lifecycle Agent Online.")
        self.risk_floor = -0.25 # Hard 25% Stop-Loss
        self.tp_rung_1 = 1.00   # +100% Take-Profit

    def run_trade_simulation(self, token_name, entry_mc):
        print(f"[EXECUTE] 🛡️ Shadow Guard Initiating Position for ${token_name}...")
        print(f"[TRACKING] Entry Market Cap: ${entry_mc:,.2f} | Risk Floor: {self.risk_floor*100}%")
        
        current_mc = entry_mc
        peak_mc = entry_mc
        position_active = True
        step = 0
        
        # Simulating market ticks
        while position_active and step < 5:
            step += 1
            time.sleep(1)
            
            # Simulate a volatile price movement vector
            if step == 1: current_mc *= 1.40  # Pump
            elif step == 2: current_mc *= 1.50 # Pump to Rung 1
            elif step == 3: current_mc *= 0.90 # Dip
            elif step == 4: current_mc *= 0.40 # Dump
            
            if current_mc > peak_mc:
                peak_mc = current_mc
                
            pnl_pct = (current_mc - entry_mc) / entry_mc
            print(f"  ↳ Tick {step}: Current MC: ${current_mc:,.2f} | Live PnL: {pnl_pct*+100:.1f}%")
            
            # Check Profit Maximization Rung 1
            if pnl_pct >= self.tp_rung_1:
                print(f"[⚡ TRIGGER] TP Rung 1 Breached at {pnl_pct*100:.1f}%! Selling 50% of allocation for profit.")
                # Adjust entry baseline to secure remaining moonbag
                entry_mc = current_mc * 0.5 
                self.tp_rung_1 = 999.0 # Deactivate Rung 1
                
            # Check Hard Static Risk Floor
            if pnl_pct <= self.risk_floor:
                print(f"[🛑 TRIGGER] Hard Static Risk Floor violated at {pnl_pct*100:.1f}%! Exiting position instantly.")
                position_active = False
                
        print(f"[TERMINATE] Simulation completed for ${token_name}. Peak Multiple Hit: {peak_mc/entry_mc:.2fx}\n")

# Run the live agent pipeline test execution
if __name__ == "__main__":
    print("=== STARTING AGENT PIPELINE INTEGRATION TEST ===")
    ingestion = IngestionAgent()
    lifecycle = LifecycleAgent()
    
    # Test 1: A token that fails to pass the gates
    ingestion.evaluate_stream("SLOWCOIN", buys=12, wallets=5, sol_density=0.4, market_cap=25000)
    
    # Test 2: A high-velocity token that clears gates and fires the execution agent
    if ingestion.evaluate_stream("ALPHA", buys=28, wallets=12, sol_density=1.65, market_cap=41000):
        lifecycle.run_trade_simulation("ALPHA", entry_mc=41000)
        
    print("=== TEST SEQUENCE COMPLETE ===")