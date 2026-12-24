from typing import Dict, List, Tuple

Coord = Tuple[int, int]

def predict_congestion(robots: List[Dict], horizon: int = 5) -> Dict:
    """Analyze upcoming planned robot trajectories over the next N ticks."""
    cell_demand: Dict[Coord, List[str]] = {}
    for r in robots:
        path = r.get("path", [])
        for step_idx in range(1, min(len(path), horizon + 1)):
            node = tuple(path[step_idx])
            cell_demand.setdefault(node, []).append(r["id"])

    hotspots = []
    for node, rids in cell_demand.items():
        if len(rids) >= 2:
            hotspots.append({
                "coord": list(node),
                "robot_count": len(rids),
                "robots": list(dict.fromkeys(rids)),
                "severity": "HIGH" if len(rids) >= 3 else "MEDIUM",
                "recommendation": f"Stagger entry or detour around ({node[0]},{node[1]})",
            })

    hotspots.sort(key=lambda h: h["robot_count"], reverse=True)
    return {
        "horizon_ticks": horizon,
        "predicted_hotspots": hotspots[:10],
        "congestion_score": round(sum(h["robot_count"] for h in hotspots), 1),
    }
