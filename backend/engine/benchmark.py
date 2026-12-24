import time
import random
from typing import Dict, List
from .simulator import FleetSimulator

SUPPORTED_PLANNERS = ["astar", "dijkstra", "cooperative_astar", "priority", "cbs"]

def run_benchmark(num_robots: int = 10, ticks: int = 40, seed: int = 42, planners: List[str] = None) -> List[Dict]:
    """Run identical starting conditions & mission queues across each planner."""
    planners = planners or ["astar", "dijkstra", "cooperative_astar"]
    results = []
    for p in planners:
        random.seed(seed)
        sim_planner = "cooperative_astar" if p in ("priority", "cbs") else p
        sim = FleetSimulator(num_robots=num_robots, planner=sim_planner, ai_resolution=True)
        t0 = time.perf_counter()
        for _ in range(ticks):
            sim.step()
        compute_ms = round((time.perf_counter() - t0) * 1000, 2)
        snap = sim.snapshot()
        m = snap["metrics"]
        results.append({
            "planner": p,
            "num_robots": num_robots,
            "ticks": ticks,
            "seed": seed,
            "throughput_pph": m["throughput_pph"],
            "completed_missions": m["completed_missions"],
            "deadlock_count": m["deadlock_count"],
            "avg_recovery_ms": m["avg_recovery_ms"],
            "avg_wait_ticks": m["avg_wait_ticks"],
            "total_distance": m["total_distance"],
            "total_energy": m["total_energy"],
            "compute_time_ms": compute_ms,
        })
    return results
