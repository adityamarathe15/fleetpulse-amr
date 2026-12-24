import sys, os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from engine.warehouse import WarehouseMap
from engine.planners import plan_astar, plan_dijkstra
from engine.deadlock import detect_wait_for_cycles, choose_yield_robot
from engine.allocator import assign_hungarian

def test_planners_find_valid_path():
    wh = WarehouseMap()
    p_astar = plan_astar(wh.graph, (0, 3), (11, 3))
    p_dijk = plan_dijkstra(wh.graph, (0, 3), (11, 3))
    assert len(p_astar) > 0
    assert len(p_dijk) > 0
    assert p_astar[0] == (0, 3) and p_astar[-1] == (11, 3)

def test_wait_for_deadlock_detection():
    cycles = detect_wait_for_cycles({"AMR-01": "AMR-02", "AMR-02": "AMR-01"})
    assert len(cycles) == 1
    victim = choose_yield_robot(cycles[0], {"AMR-01": 2, "AMR-02": 1})
    assert victim == "AMR-02"

def test_hungarian_allocation():
    robots = [
        {"id": "AMR-01", "x": 0, "y": 0, "battery": 90},
        {"id": "AMR-02", "x": 10, "y": 6, "battery": 85},
    ]
    tasks = [
        {"id": "T1", "pickup": (1, 0)},
        {"id": "T2", "pickup": (9, 6)},
    ]
    assignments = assign_hungarian(robots, tasks)
    pairs = {(r, t) for r, t, _ in assignments}
    assert ("AMR-01", "T1") in pairs
    assert ("AMR-02", "T2") in pairs
