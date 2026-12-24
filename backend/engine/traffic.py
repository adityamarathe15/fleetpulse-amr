from typing import Dict, List, Tuple, Set, Optional

Coord = Tuple[int, int]

class TrafficManager:
    """Prevents intersection & narrow-aisle conflicts via time-windowed reservations."""
    def __init__(self, narrow_aisle_y: int = 3):
        self.narrow_aisle_y = narrow_aisle_y
        self.reservations: Dict[Tuple[Coord, int], str] = {}
        self.aisle_lock: Optional[str] = None
        self.aisle_direction: Optional[int] = None  # +1 east, -1 west

    def clear_expired(self, current_tick: int):
        self.reservations = {k: v for k, v in self.reservations.items() if k[1] >= current_tick}

    def can_reserve(self, robot_id: str, node: Coord, tick: int) -> bool:
        holder = self.reservations.get((node, tick))
        return holder is None or holder == robot_id

    def reserve(self, robot_id: str, node: Coord, tick: int) -> bool:
        if self.can_reserve(robot_id, node, tick):
            self.reservations[(node, tick)] = robot_id
            return True
        return False

    def request_narrow_aisle(self, robot_id: str, direction: int) -> bool:
        """Allow multiple robots in same direction, block opposing head-on entry."""
        if self.aisle_lock is None or self.aisle_direction == direction:
            self.aisle_lock = robot_id
            self.aisle_direction = direction
            return True
        return False

    def release_narrow_aisle(self, robot_id: str):
        if self.aisle_lock == robot_id:
            self.aisle_lock = None
            self.aisle_direction = None
