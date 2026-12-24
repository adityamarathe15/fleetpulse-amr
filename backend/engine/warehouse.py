import networkx as nx
from typing import Dict, List, Tuple

class WarehouseMap:
    def __init__(self, width: int = 12, height: int = 8):
        self.width = width
        self.height = height
        self.graph = nx.DiGraph()
        self.obstacles = set()
        self.chargers: List[Tuple[int, int]] = [(0, 0), (11, 0)]
        self.pickups: List[Tuple[int, int]] = [(0, 3), (0, 6)]
        self.dropoffs: List[Tuple[int, int]] = [(11, 3), (11, 6)]
        self._build_default_layout()

    def _build_default_layout(self):
        # Rack blocks creating narrow central aisle (y=3) & cross intersection (x=5..6)
        racks = [
            (2, 1), (3, 1), (2, 2), (3, 2),
            (8, 1), (9, 1), (8, 2), (9, 2),
            (2, 5), (3, 5), (2, 6), (3, 6),
            (8, 5), (9, 5), (8, 6), (9, 6),
        ]
        self.obstacles = set(racks)
        self.rebuild_graph()

    def rebuild_graph(self):
        self.graph.clear()
        for x in range(self.width):
            for y in range(self.height):
                if (x, y) not in self.obstacles:
                    self.graph.add_node((x, y))
        for x, y in list(self.graph.nodes()):
            for dx, dy in [(1, 0), (-1, 0), (0, 1), (0, -1)]:
                nx_, ny_ = x + dx, y + dy
                if (nx_, ny_) in self.graph:
                    # Slight penalty in central narrow aisle to reflect contention
                    weight = 1.2 if (4 <= x <= 7 and y == 3) else 1.0
                    self.graph.add_edge((x, y), (nx_, ny_), weight=weight)
