import time
import random
from typing import Dict, List, Tuple, Optional, Set
from .warehouse import WarehouseMap
from .planners import plan_astar, plan_dijkstra, plan_cooperative_astar
from .deadlock import detect_wait_for_cycles, choose_yield_robot
from .allocator import assign_hungarian
from .traffic import TrafficManager

Coord = Tuple[int, int]

class FleetSimulator:
    def __init__(self, num_robots: int = 8, planner: str = "astar", ai_resolution: bool = True):
        self.wh = WarehouseMap()
        self.traffic = TrafficManager(narrow_aisle_y=3)
        self.planner_name = planner
        self.ai_resolution = ai_resolution
        self.tick = 0
        self.running = True
        self.speed = 1.0
        self.robots: List[Dict] = []
        self.tasks: List[Dict] = []
        self.events: List[Dict] = []
        self.heatmap: Dict[str, int] = {}
        self.history: List[Dict] = []
        self.last_wait_edges: Dict[str, str] = {}
        self.last_deadlock_info: Optional[Dict] = None
        self.completed_missions = 0
        self.deadlock_count = 0
        self.recovery_times_ms: List[float] = []
        self.total_distance = 0.0
        self.total_energy = 0.0
        self.collision_events = 0
        self._task_seq = 1
        self.spawn_fleet(num_robots)
        self._seed_tasks(6)

    def spawn_fleet(self, num_robots: int):
        num_robots = max(5, min(20, num_robots))
        free_nodes = [n for n in self.wh.graph.nodes() if n not in self.wh.obstacles]
        random.shuffle(free_nodes)
        self.robots = []
        for i in range(num_robots):
            x, y = free_nodes[i % len(free_nodes)]
            self.robots.append({
                "id": f"AMR-{i+1:02d}",
                "x": x,
                "y": y,
                "vx": 0.0,
                "vy": 0.0,
                "battery": round(random.uniform(55.0, 100.0), 1),
                "status": "IDLE",
                "priority": random.randint(1, 3),
                "payload": False,
                "estop": False,
                "task_id": None,
                "goal": None,
                "path": [],
                "trajectory": [[x, y]],
                "wait_ticks": 0,
                "distance": 0.0,
            })

    def _seed_tasks(self, count: int):
        for _ in range(count):
            self.create_task()

    def create_task(self, pickup: Optional[Coord] = None, dropoff: Optional[Coord] = None, priority: int = 1):
        p = pickup or random.choice(self.wh.pickups)
        d = dropoff or random.choice(self.wh.dropoffs)
        tid = f"M-{self._task_seq:04d}"
        self._task_seq += 1
        task = {
            "id": tid,
            "pickup": p,
            "dropoff": d,
            "priority": priority,
            "status": "PENDING",
            "assigned_to": None,
            "created_tick": self.tick,
        }
        self.tasks.append(task)
        return task

    def set_estop(self, robot_id: str, active: bool) -> Optional[Dict]:
        for r in self.robots:
            if r["id"] == robot_id:
                r["estop"] = active
                r["vx"] = 0.0
                r["vy"] = 0.0
                if active:
                    r["status"] = "ESTOP"
                    self._log("ALERT", f"EMERGENCY STOP engaged on {robot_id}")
                else:
                    r["status"] = "TO_DROPOFF" if r["payload"] else ("TO_PICKUP" if r["task_id"] else "IDLE")
                    self._log("INFO", f"Emergency stop released on {robot_id}")
                return r
        return None

    def trigger_deadlock(self, scenario: str = "narrow_aisle") -> Dict:
        if len(self.robots) < 2:
            self.spawn_fleet(5)
        r1, r2 = self.robots[0], self.robots[1]
        r1["estop"], r2["estop"] = False, False
        if scenario == "intersection":
            r1.update({"x": 4, "y": 3, "goal": (7, 3), "status": "TO_DROPOFF", "priority": 2, "payload": True})
            r2.update({"x": 5, "y": 2, "goal": (5, 4), "status": "TO_DROPOFF", "priority": 1, "payload": True})
            conflict = [5, 3]
        else:
            r1.update({"x": 4, "y": 3, "goal": (9, 3), "status": "TO_DROPOFF", "priority": 2, "payload": True})
            r2.update({"x": 5, "y": 3, "goal": (1, 3), "status": "TO_DROPOFF", "priority": 1, "payload": True})
            conflict = [4, 3]
        r1["path"] = self._plan_path((r1["x"], r1["y"]), r1["goal"], set(), set())
        r2["path"] = self._plan_path((r2["x"], r2["y"]), r2["goal"], set(), set())
        r1["trajectory"].append([r1["x"], r1["y"]])
        r2["trajectory"].append([r2["x"], r2["y"]])
        self.last_deadlock_info = {
            "tick": self.tick,
            "scenario": scenario,
            "robots": [r1["id"], r2["id"]],
            "conflict": conflict,
            "resolution": "Pending next tick",
            "recovery_ms": 0.0,
        }
        self._log("ALERT", f"Triggered {scenario} deadlock: {r1['id']} vs {r2['id']} at {tuple(conflict)}")
        return self.snapshot()

    def _log(self, level: str, message: str):
        self.events.insert(0, {
            "tick": self.tick,
            "ts": time.strftime("%H:%M:%S"),
            "level": level,
            "message": message,
        })
        self.events = self.events[:30]

    def _plan_path(self, start: Coord, goal: Coord, reserved: Set[Tuple[Coord, int]], blocked: Set[Coord]) -> List[Coord]:
        if self.planner_name == "dijkstra":
            return plan_dijkstra(self.wh.graph, start, goal, blocked=blocked)
        if self.planner_name == "cooperative_astar":
            return plan_cooperative_astar(self.wh.graph, start, goal, reserved, start_time=self.tick)
        return plan_astar(self.wh.graph, start, goal, blocked=blocked)

    def step(self):
        if not self.running:
            return
        self.tick += 1
        self.traffic.clear_expired(self.tick)

        pending = [t for t in self.tasks if t["status"] == "PENDING"]
        if len(pending) < 4:
            self.create_task()
            pending = [t for t in self.tasks if t["status"] == "PENDING"]

        idle_robots = [r for r in self.robots if r["status"] == "IDLE" and not r["estop"] and r["battery"] > 20.0]
        if idle_robots and pending:
            assignments = assign_hungarian(idle_robots, pending, congestion_penalty=0.0)
            rmap = {r["id"]: r for r in self.robots}
            tmap = {t["id"]: t for t in pending}
            for rid, tid, cost in assignments:
                r = rmap[rid]
                t = tmap[tid]
                r["task_id"] = tid
                r["goal"] = t["pickup"]
                r["status"] = "TO_PICKUP"
                busy_cells = {(o["x"], o["y"]) for o in self.robots if o["id"] != r["id"]}
                r["path"] = self._plan_path((r["x"], r["y"]), r["goal"], set(), busy_cells)
                t["status"] = "ASSIGNED"
                t["assigned_to"] = rid
                self._log("INFO", f"Hungarian assigned {tid} -> {rid} (cost {cost})")

        for r in self.robots:
            if r["status"] == "IDLE" and not r["estop"] and r["battery"] <= 20.0:
                charger = min(self.wh.chargers, key=lambda c: abs(c[0] - r["x"]) + abs(c[1] - r["y"]))
                r["goal"] = charger
                r["status"] = "TO_CHARGER"
                r["path"] = self._plan_path((r["x"], r["y"]), charger, set(), set())
                self._log("WARN", f"{r['id']} battery low ({r['battery']}%) -> routing to charger {charger}")

        occ: Dict[Coord, str] = {(r["x"], r["y"]): r["id"] for r in self.robots}
        wait_edges: Dict[str, str] = {}
        reserved: Set[Tuple[Coord, int]] = set()

        for r in self.robots:
            if r["estop"]:
                continue
            if r["status"] == "CHARGING":
                r["battery"] = min(100.0, round(r["battery"] + 4.5, 1))
                if r["battery"] >= 95.0:
                    r["status"] = "IDLE"
                    r["goal"] = None
                    self._log("INFO", f"{r['id']} charged to {r['battery']}% -> IDLE")
                continue

            if len(r["path"]) <= 1:
                if r["goal"] and (r["x"], r["y"]) == r["goal"]:
                    if r["status"] == "TO_PICKUP":
                        task = next((t for t in self.tasks if t["id"] == r["task_id"]), None)
                        if task:
                            r["payload"] = True
                            r["goal"] = task["dropoff"]
                            r["status"] = "TO_DROPOFF"
                            r["path"] = self._plan_path((r["x"], r["y"]), r["goal"], reserved, set())
                    elif r["status"] == "TO_DROPOFF":
                        task = next((t for t in self.tasks if t["id"] == r["task_id"]), None)
                        if task:
                            task["status"] = "COMPLETED"
                        r["payload"] = False
                        r["task_id"] = None
                        r["goal"] = None
                        r["status"] = "IDLE"
                        r["path"] = []
                        self.completed_missions += 1
                    elif r["status"] == "TO_CHARGER":
                        r["status"] = "CHARGING"
                        r["path"] = []
                continue

            nxt = r["path"][1]
            holder = occ.get(nxt)
            if (holder and holder != r["id"]) or (self.ai_resolution and not self.traffic.reserve(r["id"], nxt, self.tick)):
                wait_edges[r["id"]] = holder
                r["wait_ticks"] += 1
                if r["wait_ticks"] >= 2:
                    r["status"] = "DEADLOCK" if not self.ai_resolution else "WAITING"
                continue

            old = (r["x"], r["y"])
            occ.pop(old, None)
            r["vx"] = float(nxt[0] - r["x"])
            r["vy"] = float(nxt[1] - r["y"])
            r["x"], r["y"] = nxt
            r["path"].pop(0)
            r["trajectory"].append([nxt[0], nxt[1]])
            r["trajectory"] = r["trajectory"][-20:]
            r["wait_ticks"] = 0
            r["distance"] += 1.0
            self.total_distance += 1.0
            drain = 0.35 if r["payload"] else 0.2
            r["battery"] = max(0.0, round(r["battery"] - drain, 1))
            self.total_energy += drain
            occ[nxt] = r["id"]
            reserved.add((nxt, self.tick + 1))

            key = f"{nxt[0]},{nxt[1]}"
            self.heatmap[key] = self.heatmap.get(key, 0) + 1

        self.last_wait_edges = wait_edges
        cycles = detect_wait_for_cycles(wait_edges)
        if cycles:
            self.deadlock_count += len(cycles)
            t0 = time.perf_counter()
            priorities = {r["id"]: r["priority"] for r in self.robots}
            rmap = {r["id"]: r for r in self.robots}
            for cycle in cycles:
                victim_id = choose_yield_robot(cycle, priorities)
                victim = rmap[victim_id]
                if self.ai_resolution and not victim["estop"]:
                    blocked = {(rmap[rid]["x"], rmap[rid]["y"]) for rid in cycle if rid != victim_id}
                    vx, vy = victim["x"], victim["y"]
                    sidestep_candidates = [
                        n for n in self.wh.graph.neighbors((vx, vy))
                        if n not in occ and n not in self.wh.obstacles
                    ]
                    sidestep_candidates.sort(key=lambda c: (1 if c[1] == 3 else 0))
                    if sidestep_candidates:
                        sx, sy = sidestep_candidates[0]
                        occ.pop((vx, vy), None)
                        victim["vx"] = float(sx - vx)
                        victim["vy"] = float(sy - vy)
                        victim["x"], victim["y"] = sx, sy
                        victim["trajectory"].append([sx, sy])
                        victim["trajectory"] = victim["trajectory"][-20:]
                        occ[(sx, sy)] = victim_id
                        action = f"sidestepped to ({sx},{sy})"
                    else:
                        action = "replanned in place"
                    if victim["goal"]:
                        alt = self._plan_path((victim["x"], victim["y"]), victim["goal"], reserved, blocked)
                        if alt:
                            victim["path"] = alt
                            victim["wait_ticks"] = 0
                            victim["status"] = "COMMITTING"
                    rec_ms = round((time.perf_counter() - t0) * 1000, 2)
                    self.recovery_times_ms.append(rec_ms)
                    msg = f"Cycle {cycle} -> {victim_id} {action} & replanned via {self.planner_name} ({rec_ms} ms)"
                    self.last_deadlock_info = {
                        "tick": self.tick,
                        "robots": cycle,
                        "conflict": [vx, vy],
                        "resolution": msg,
                        "recovery_ms": rec_ms,
                    }
                    self._log("RESOLVE", msg)
                else:
                    victim["status"] = "DEADLOCK"
                    self._log("ALERT", f"DEADLOCK cycle {cycle} (AI Resolution OFF)")

        # Record real time-series analytics point every tick (keep last 60)
        avg_wait = round(sum(r["wait_ticks"] for r in self.robots) / max(1, len(self.robots)), 2)
        busy = len([r for r in self.robots if r["status"] not in ("IDLE", "CHARGING", "ESTOP")])
        util = round((busy / max(1, len(self.robots))) * 100, 1)
        throughput = round((self.completed_missions / max(1, self.tick)) * 3600, 1)
        avg_rec = round(sum(self.recovery_times_ms) / len(self.recovery_times_ms), 2) if self.recovery_times_ms else 0.0
        self.history.append({
            "tick": self.tick,
            "throughput": throughput,
            "utilization": util,
            "avg_wait": avg_wait,
            "deadlocks": self.deadlock_count,
            "recovery_ms": avg_rec,
            "completed": self.completed_missions,
            "distance": round(self.total_distance, 1),
            "energy": round(self.total_energy, 2),
        })
        self.history = self.history[-60:]

    def snapshot(self) -> Dict:
        active_tasks = len([t for t in self.tasks if t["status"] in ("PENDING", "ASSIGNED")])
        avg_rec = round(sum(self.recovery_times_ms) / len(self.recovery_times_ms), 2) if self.recovery_times_ms else 0.0
        avg_wait = round(sum(r["wait_ticks"] for r in self.robots) / max(1, len(self.robots)), 2)
        throughput = round((self.completed_missions / max(1, self.tick)) * 3600, 1)
        busy = len([r for r in self.robots if r["status"] not in ("IDLE", "CHARGING", "ESTOP")])
        util = round((busy / max(1, len(self.robots))) * 100, 1)
        return {
            "tick": self.tick,
            "running": self.running,
            "planner": self.planner_name,
            "ai_resolution": self.ai_resolution,
            "wait_for_edges": [{"from": k, "to": v} for k, v in self.last_wait_edges.items()],
            "last_deadlock": self.last_deadlock_info,
            "warehouse": {
                "width": self.wh.width,
                "height": self.wh.height,
                "obstacles": list(self.wh.obstacles),
                "chargers": self.wh.chargers,
                "pickups": self.wh.pickups,
                "dropoffs": self.wh.dropoffs,
            },
            "robots": self.robots,
            "tasks": self.tasks[-12:],
            "events": self.events,
            "heatmap": self.heatmap,
            "history": self.history,
            "metrics": {
                "throughput_pph": throughput,
                "completed_missions": self.completed_missions,
                "pending_missions": active_tasks,
                "deadlock_count": self.deadlock_count,
                "avg_recovery_ms": avg_rec,
                "avg_wait_ticks": avg_wait,
                "utilization_pct": util,
                "total_distance": round(self.total_distance, 1),
                "total_energy": round(self.total_energy, 2),
                "collision_events": self.collision_events,
            },
        }
