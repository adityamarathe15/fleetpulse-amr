import numpy as np
from scipy.optimize import linear_sum_assignment
from typing import List, Dict, Tuple

def assign_hungarian(
    robots: List[Dict],
    tasks: List[Dict],
    congestion_penalty: float = 0.0,
) -> List[Tuple[str, str, float]]:
    """Optimal assignment minimizing distance + low-battery + congestion cost."""
    if not robots or not tasks:
        return []
    cost = np.zeros((len(robots), len(tasks)))
    for i, r in enumerate(robots):
        rx, ry = r["x"], r["y"]
        bat_pen = max(0.0, (40.0 - r["battery"]) * 0.5)
        for j, t in enumerate(tasks):
            tx, ty = t["pickup"]
            dist = abs(rx - tx) + abs(ry - ty)
            cost[i, j] = dist + bat_pen + congestion_penalty
    row_ind, col_ind = linear_sum_assignment(cost)
    return [
        (robots[i]["id"], tasks[j]["id"], round(float(cost[i, j]), 2))
        for i, j in zip(row_ind, col_ind)
    ]
