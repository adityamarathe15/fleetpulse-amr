import networkx as nx
from typing import Dict, List, Tuple

def detect_wait_for_cycles(wait_edges: Dict[str, str]) -> List[List[str]]:
    """Build directed Wait-For Graph (robot_a -> robot_b) and return all deadlock cycles."""
    wfg = nx.DiGraph()
    for waiter, holder in wait_edges.items():
        if holder and holder != waiter:
            wfg.add_edge(waiter, holder)
    return list(nx.simple_cycles(wfg))

def choose_yield_robot(cycle: List[str], priorities: Dict[str, int]) -> str:
    """Lowest priority robot in the cycle yields / replans to break circular wait."""
    return min(cycle, key=lambda rid: priorities.get(rid, 0))
