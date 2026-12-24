import asyncio
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse, JSONResponse
from pydantic import BaseModel
from engine.simulator import FleetSimulator
from ros2.exporters import generate_nav2_yaml, generate_rmf_fleet_yaml

app = FastAPI(title="FleetPulse 3D Simulation Engine")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

sim = FleetSimulator(num_robots=8, planner="astar", ai_resolution=True)

class ConfigReq(BaseModel):
    num_robots: int | None = None
    planner: str | None = None
    ai_resolution: bool | None = None
    running: bool | None = None
    speed: float | None = None

class ObstacleReq(BaseModel):
    x: int
    y: int
    action: str = "toggle"

@app.get("/health")
def health():
    return {"status": "ok", "tick": sim.tick, "robots": len(sim.robots)}

@app.get("/state")
def get_state():
    return sim.snapshot()

@app.post("/config")
def update_config(cfg: ConfigReq):
    if cfg.num_robots is not None:
        sim.spawn_fleet(cfg.num_robots)
    if cfg.planner is not None and cfg.planner in ("astar", "dijkstra", "cooperative_astar"):
        sim.planner_name = cfg.planner
    if cfg.ai_resolution is not None:
        sim.ai_resolution = cfg.ai_resolution
    if cfg.running is not None:
        sim.running = cfg.running
    if cfg.speed is not None:
        sim.speed = max(0.5, min(10.0, cfg.speed))
    return sim.snapshot()

@app.post("/reset")
def reset_sim():
    global sim
    sim = FleetSimulator(
        num_robots=len(sim.robots),
        planner=sim.planner_name,
        ai_resolution=sim.ai_resolution,
    )
    return sim.snapshot()

@app.post("/tasks")
def add_task():
    t = sim.create_task()
    return {"task": t, "state": sim.snapshot()}

@app.post("/obstacle")
def toggle_obstacle(req: ObstacleReq):
    coord = (req.x, req.y)
    if coord in sim.wh.obstacles:
        sim.wh.obstacles.remove(coord)
        sim._log("INFO", f"Cleared dynamic obstacle at {coord}")
    else:
        sim.wh.obstacles.add(coord)
        sim._log("WARN", f"Injected dynamic obstacle / aisle block at {coord}")
    sim.wh.rebuild_graph()
    return sim.snapshot()

@app.post("/scenario/{name}")
def load_scenario(name: str):
    global sim
    if name == "narrow_aisle":
        sim = FleetSimulator(num_robots=5, planner="astar", ai_resolution=sim.ai_resolution)
        sim.robots[0].update({"x": 1, "y": 3, "goal": (10, 3), "status": "TO_DROPOFF", "priority": 2, "payload": True})
        sim.robots[1].update({"x": 10, "y": 3, "goal": (1, 3), "status": "TO_DROPOFF", "priority": 1, "payload": True})
        for r in sim.robots[:2]:
            r["path"] = sim._plan_path((r["x"], r["y"]), r["goal"], set(), set())
        sim._log("WARN", "Scenario loaded: Narrow Aisle Head-On Deadlock")
    elif name == "intersection":
        sim = FleetSimulator(num_robots=8, planner="astar", ai_resolution=sim.ai_resolution)
        sim._log("WARN", "Scenario loaded: Four-Way Intersection Congestion")
    elif name == "charging_bottleneck":
        sim = FleetSimulator(num_robots=8, planner="astar", ai_resolution=sim.ai_resolution)
        for r in sim.robots[:5]:
            r["battery"] = 18.0
            r["status"] = "IDLE"
        sim._log("WARN", "Scenario loaded: Charging Station Bottleneck (5 low-battery AMRs)")
    elif name == "stress_20":
        sim = FleetSimulator(num_robots=20, planner="cooperative_astar", ai_resolution=sim.ai_resolution)
        sim._log("WARN", "Scenario loaded: 20-AMR High-Density Stress Test")
    return sim.snapshot()

@app.get("/export/nav2", response_class=PlainTextResponse)
def export_nav2(robot_id: str = "AMR-01"):
    return generate_nav2_yaml(robot_id, sim.wh.width, sim.wh.height)

@app.get("/export/rmf", response_class=PlainTextResponse)
def export_rmf():
    return generate_rmf_fleet_yaml(sim.robots, sim.wh.chargers)

@app.get("/export/report")
def export_report():
    snap = sim.snapshot()
    return JSONResponse({
        "platform": "FleetPulse 3D",
        "tick": snap["tick"],
        "planner": snap["planner"],
        "ai_resolution": snap["ai_resolution"],
        "fleet_size": len(snap["robots"]),
        "metrics": snap["metrics"],
        "recent_decisions": snap["events"][:15],
    })

@app.websocket("/ws/sim")
async def websocket_sim(ws: WebSocket):
    await ws.accept()
    try:
        while True:
            sim.step()
            await ws.send_json(sim.snapshot())
            await asyncio.sleep(max(0.05, 0.35 / sim.speed))
    except WebSocketDisconnect:
        pass
