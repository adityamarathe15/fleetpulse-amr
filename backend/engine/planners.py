import networkx as nx
from typing import List, Tuple, Set, Optional

Coord = Tuple[int, int]

def manhattan(a: Coord, b: Coord) -> float:
    return abs(a[0] - b[0]) + abs(a[1] - b[1])

def plan_dijkstra(graph: nx.DiGraph, start: Coord, goal: Coord, blocked: Set[Coord] = None) -> List[Coord]:
    blocked = blocked or set()
    g = graph.copy()
    for node in blocked:
        if node != start and node != goal and node in g:
            g.remove_node(node)
    try:
        return nx.shortest_path(g, start, goal, weight="weight")
    except (nx.NetworkXNoPath, nx.NodeNotFound):
        return []

def plan_astar(graph: nx.DiGraph, start: Coord, goal: Coord, blocked: Set[Coord] = None) -> List[Coord]:
    blocked = blocked or set()
    g = graph.copy()
    for node in blocked:
        if node != start and node != goal and node in g:
            g.remove_node(node)
    try:
        return nx.astar_path(g, start, goal, heuristic=manhattan, weight="weight")
    except (nx.NetworkXNoPath, nx.NodeNotFound):
        return []

def plan_cooperative_astar(
    graph: nx.DiGraph,
    start: Coord,
    goal: Coord,
    reserved_positions: Set[Tuple[Coord, int]],
    start_time: int = 0,
) -> List[Coord]:
    """Space-time A* reserving (node, timestep) to avoid head-on and vertex collisions."""
    import heapq
    open_set = [(manhattan(start, goal), 0, start, start_time, [start])]
    visited = set()

    while open_set:
        _, g_cost, curr, t, path = heapq.heappop(open_set)
        if curr == goal:
            return path
        if (curr, t) in visited or t > start_time + 40:
            continue
        visited.add((curr, t))

        # Option to move to neighbor or wait in place
        candidates = list(graph.neighbors(curr)) + [curr]
        for nxt in candidates:
            nt = t + 1
            if (nxt, nt) in reserved_positions:
                continue
            step_cost = 1.0 if nxt != curr else 1.1
            heapq.heappush(
                open_set,
                (g_cost + step_cost + manhattan(nxt, goal), g_cost + step_cost, nxt, nt, path + [nxt]),
            )
    return plan_astar(graph, start, goal)
