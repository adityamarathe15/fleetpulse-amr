import sys, os, yaml
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from engine.warehouse import WarehouseMap
from engine.planners import plan_astar, plan_dijkstra
from engine.deadlock import detect_wait_for_cycles, choose_yield_robot
from engine.allocator import assign_hungarian
from engine.simulator import FleetSimulator
from ros2.exporters import generate_nav2_yaml, generate_rmf_fleet_yaml

def test_planners_find_valid_path():
    wh = WarehouseMap()
    p_astar = plan_astar(wh.graph, (0, 3), (11, 3))
    p_dijk = plan_dijkstra(wh.graph, (0, 3), (11, 3))
    assert len(p_astar) > 0 and len(p_dijk) > 0
    assert p_astar[0] == (0, 3) and p_astar[-1] == (11, 3)

def test_wait_for_deadlock_detection():
    cycles = detect_wait_for_cycles({"AMR-01": "AMR-02", "AMR-02": "AMR-01"})
    assert len(cycles) == 1
    assert choose_yield_robot(cycles[0], {"AMR-01": 2, "AMR-02": 1}) == "AMR-02"

def test_hungarian_allocation():
    robots = [{"id": "AMR-01", "x": 0, "y": 0, "battery": 90}, {"id": "AMR-02", "x": 10, "y": 6, "battery": 85}]
    tasks = [{"id": "T1", "pickup": (1, 0)}, {"id": "T2", "pickup": (9, 6)}]
    pairs = {(r, t) for r, t, _ in assign_hungarian(robots, tasks)}
    assert ("AMR-01", "T1") in pairs and ("AMR-02", "T2") in pairs

def test_simulator_estop_and_history():
    sim = FleetSimulator(num_robots=5)
    sim.set_estop("AMR-01", True)
    assert sim.robots[0]["status"] == "ESTOP"
    sim.step()
    assert len(sim.history) == 1
    assert sim.robots[0]["status"] == "ESTOP"

def test_ros2_yaml_exporters_valid():
    sim = FleetSimulator(num_robots=5)
    nav2 = yaml.safe_load(generate_nav2_yaml("AMR-01", sim.wh.width, sim.wh.height))
    rmf = yaml.safe_load(generate_rmf_fleet_yaml(sim.robots, sim.wh.chargers))
    assert "/amr_01/bt_navigator" in nav2
    assert "rmf_fleet" in rmf and len(rmf["rmf_fleet"]["robots"]) == 5


def test_traffic_reservation_prevents_conflict():
    from engine.traffic import TrafficManager
    tm = TrafficManager()
    assert tm.reserve("AMR-01", (5, 3), 10) is True
    assert tm.reserve("AMR-02", (5, 3), 10) is False
    assert tm.request_narrow_aisle("AMR-01", 1) is True
    assert tm.request_narrow_aisle("AMR-02", -1) is False
    tm.release_narrow_aisle("AMR-01")
    assert tm.request_narrow_aisle("AMR-02", -1) is True

def test_predictive_congestion_detects_hotspot():
    from engine.predictor import predict_congestion
    robots = [
        {"id": "AMR-01", "path": [(3, 3), (4, 3), (5, 3)]},
        {"id": "AMR-02", "path": [(7, 3), (6, 3), (5, 3)]},
    ]
    res = predict_congestion(robots, horizon=4)
    assert len(res["predicted_hotspots"]) == 1
    assert res["predicted_hotspots"][0]["coord"] == [5, 3]

def test_20_amr_stress_stability():
    sim = FleetSimulator(num_robots=20, planner="cooperative_astar", ai_resolution=True)
    for _ in range(15):
        sim.step()
    assert len(sim.robots) == 20
    assert sim.tick == 15
    assert len(sim.history) == 15

def test_benchmark_reproducibility():
    from engine.benchmark import run_benchmark
    res = run_benchmark(num_robots=6, ticks=10, seed=42, planners=["astar", "dijkstra"])
    assert len(res) == 2
    assert res[0]["planner"] == "astar" and res[1]["planner"] == "dijkstra"
    assert res[0]["compute_time_ms"] >= 0
