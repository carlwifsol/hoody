"""H00DY-OS ML Optimizer — Compatibility Wrapper.

This file has been consolidated into master_calibrator.py as the canonical
unified optimization pipeline. This wrapper exists for backward compatibility
with any external scripts or cron jobs that call agent_optimizer.py directly.

All optimization logic now lives in master_calibrator.run_master_calibration_cycle().
"""

from master_calibrator import run_master_calibration_cycle as run_autonomous_optimization

if __name__ == "__main__":
    import time
    import logging
    logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] (AgentOptimizer) %(message)s")

    while True:
        run_autonomous_optimization()
        logging.info("💤 Optimizer sleeping for 5 minutes...")
        time.sleep(300)
