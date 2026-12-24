"use client";
import { useEffect, useState, useRef } from "react";
import { Warehouse3D, CameraPreset } from "@/components/Warehouse3D";
import {
  LineChart, Line as RLine, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts";
import {
  Play, Pause, RotateCcw, ShieldCheck, ShieldAlert, Cpu, Gauge,
  AlertTriangle, Activity, Plus, BatteryCharging, Download, Trophy, Terminal, OctagonX, Zap, Radio, Package,
} from "lucide-react";

interface Robot {
  id: string; x: number; y: number; vx?: number; vy?: number; battery: number; status: string;
  priority: number; payload: boolean; estop?: boolean; task_id: string | null;
  goal: [number, number] | null; path: [number, number][]; trajectory?: [number, number][]; distance?: number;
}
interface TaskItem { id: string; pickup: [number, number]; dropoff: [number, number]; status: string; assigned_to: string | null; }
interface SimEvent { tick: number; ts: string; level: string; message: string; }
interface HistoryPoint {
  tick: number; throughput: number; utilization: number; avg_wait: number;
  deadlocks: number; recovery_ms: number; completed: number; distance: number; energy: number;
}
interface SimState {
  tick: number; running: boolean; planner: string; ai_resolution: boolean;
  wait_for_edges?: { from: string; to: string }[];
  last_deadlock?: { tick: number; robots: string[]; conflict: [number, number]; resolution: string; recovery_ms: number } | null;
  warehouse: { width: number; height: number; obstacles: [number, number][]; chargers: [number, number][]; pickups: [number, number][]; dropoffs: [number, number][]; };
  robots: Robot[]; tasks?: TaskItem[]; events: SimEvent[]; heatmap: Record<string, number>; history?: HistoryPoint[];
  metrics: { throughput_pph: number; completed_missions: number; pending_missions: number; deadlock_count: number; avg_recovery_ms: number; avg_wait_ticks?: number; utilization_pct: number; total_distance: number; total_energy: number; collision_events: number; };
}

const API = "http://localhost:8000";
const STATUS_COLOR: Record<string, string> = {
  IDLE: "#64748b", TO_PICKUP: "#38bdf8", TO_DROPOFF: "#34d399", TO_CHARGER: "#fbbf24",
  CHARGING: "#eab308", WAITING: "#a78bfa", COMMITTING: "#22d3ee", DEADLOCK: "#ef4444", ESTOP: "#f43f5e",
};

export default function FleetPulseCommandCenter() {
  const [state, setState] = useState<SimState | null>(null);
  const [connected, setConnected] = useState(false);
  const [tab, setTab] = useState<"command" | "fleet" | "analytics" | "intel" | "arena" | "ros2">("command");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("iso");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [speed, setSpeed] = useState(1);
  const [nav2Yaml, setNav2Yaml] = useState("");
  const [rmfYaml, setRmfYaml] = useState("");
  const [hotspots, setHotspots] = useState<{ coord: number[]; robot_count: number; robots: string[]; severity: string; recommendation: string }[]>([]);
  const [benchRobots, setBenchRobots] = useState(10);
  const [benchTicks, setBenchTicks] = useState(35);
  const [benchRunning, setBenchRunning] = useState(false);
  const [benchResults, setBenchResults] = useState<any[]>([]);
  const [layoutKind, setLayoutKind] = useState<"obstacle" | "charger" | "pickup" | "dropoff">("obstacle");
  const [layoutX, setLayoutX] = useState(5);
  const [layoutY, setLayoutY] = useState(3);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    const ws = new WebSocket("ws://localhost:8000/ws/sim");
    wsRef.current = ws;
    ws.onopen = () => setConnected(true);
    ws.onclose = () => setConnected(false);
    ws.onmessage = (e) => setState(JSON.parse(e.data));
    return () => ws.close();
  }, []);

  useEffect(() => {
    if (tab !== "intel") return;
    const load = () => fetch(`${API}/predict/congestion?horizon=5`).then((r) => r.json()).then((d) => setHotspots(d.predicted_hotspots || [])).catch(() => {});
    load();
    const id = setInterval(load, 1500);
    return () => clearInterval(id);
  }, [tab]);

  useEffect(() => {
    if (tab === "ros2") {
      fetch(`${API}/export/nav2`).then((r) => r.text()).then(setNav2Yaml).catch(() => {});
      fetch(`${API}/export/rmf`).then((r) => r.text()).then(setRmfYaml).catch(() => {});
    }
  }, [tab]);

  async function updateConfig(body: Record<string, unknown>) {
    await fetch(`${API}/config`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
  async function resetSim() { await fetch(`${API}/reset`, { method: "POST" }); }
  async function addMission() { await fetch(`${API}/tasks`, { method: "POST" }); }
  async function triggerDeadlock(scenario = "narrow_aisle") {
    await fetch(`${API}/deadlock/trigger?scenario=${scenario}`, { method: "POST" });
  }
  async function toggleEstop(robot: Robot) {
    const action = robot.estop ? "resume" : "estop";
    await fetch(`${API}/robot/${robot.id}/${action}`, { method: "POST" });
  }
  async function loadScenario(name: string) { await fetch(`${API}/scenario/${name}`, { method: "POST" }); setTab("command"); }
  async function toggleAisleBlock() {
    await fetch(`${API}/obstacle`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ x: 5, y: 3 }) });
  }
  async function runBench() {
    setBenchRunning(true);
    try {
      const res = await fetch(`${API}/benchmark/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ num_robots: benchRobots, ticks: benchTicks, seed: 42, planners: ["astar", "dijkstra", "cooperative_astar", "priority", "cbs"] }),
      }).then((r) => r.json());
      setBenchResults(res.results || []);
    } finally {
      setBenchRunning(false);
    }
  }
  async function applyLayoutEdit() {
    await fetch(`${API}/layout/edit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: layoutKind, x: layoutX, y: layoutY }),
    });
  }
  function downloadText(content: string, filename: string) {
    const blob = new Blob([content], { type: "text/plain" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  }
  async function downloadReport() {
    const data = await fetch(`${API}/export/report`).then((r) => r.json());
    downloadText(JSON.stringify(data, null, 2), "fleetpulse_benchmark_report.json");
  }
  async function downloadCsv() {
    const csv = await fetch(`${API}/export/report/csv`).then((r) => r.text());
    downloadText(csv, "fleetpulse_history.csv");
  }

  const selected = state?.robots.find((r) => r.id === selectedId) ?? state?.robots[0] ?? null;
  const hist = state?.history ?? [];

  return (
    <div className="min-h-screen w-full bg-[#040810] text-slate-100 flex flex-col">
      {/* Edge-to-Edge Industrial Top Bar */}
      <header className="w-full border-b border-slate-800/90 bg-[#09101b] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg border border-cyan-500/40 bg-cyan-500/10 flex items-center justify-center">
            <Cpu className="w-4 h-4 text-cyan-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-wider text-white">FLEETPULSE 3D</h1>
              <span className="text-xs font-mono px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">INDUSTRIAL OS</span>
            </div>
            <p className="text-xs font-mono uppercase tracking-widest text-slate-400">Simulate. Detect. Coordinate. Optimise.</p>
          </div>
        </div>

        <nav className="flex flex-wrap gap-1 rounded-xl border border-slate-800 bg-[#050a12] p-1 text-xs font-mono">
          {[
            { id: "command", label: "Command Center" },
            { id: "fleet", label: "Fleet Manager" },
            { id: "analytics", label: "Analytics" },
            { id: "intel", label: "Intelligence" },
            { id: "arena", label: "Challenge Arena" },
            { id: "ros2", label: "ROS 2 Export" },
          ].map((t) => (
            <button key={t.id} onClick={() => setTab(t.id as typeof tab)} className={`px-3 py-1 rounded-lg transition ${tab === t.id ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-bold" : "text-slate-400 hover:text-white"}`}>{t.label}</button>
          ))}
        </nav>

        <div className="flex items-center gap-2 text-xs">
          <button onClick={() => triggerDeadlock("narrow_aisle")} className="inline-flex items-center gap-1 rounded-lg border border-red-500/60 bg-red-500/20 px-3 py-1.5 font-mono font-bold text-red-300 hover:bg-red-500/30">
            <Zap className="w-3.5 h-3.5" /> TRIGGER DEADLOCK
          </button>
          <span className={`rounded-full px-2.5 py-1 font-mono text-xs border ${connected ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : "border-red-500/40 bg-red-500/10 text-red-300"}`}>
            {connected ? `● LIVE T${state?.tick ?? 0}` : "○ OFFLINE"}
          </span>
          <button onClick={() => updateConfig({ running: !state?.running })} className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 font-bold text-slate-950">
            {state?.running ? <><Pause className="w-3.5 h-3.5" /> Pause</> : <><Play className="w-3.5 h-3.5" /> Resume</>}
          </button>
          <button onClick={resetSim} title="Reset Simulation" className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-200 hover:border-cyan-400"><RotateCcw className="w-3.5 h-3.5" /></button>
        </div>
      </header>

      {/* Main Full-Viewport Workspace */}
      <main className="flex-1 w-full p-3 flex flex-col">
        {/* 1. COMMAND CENTER (3-COLUMN FULL-SCREEN LAYOUT) */}
        {tab === "command" && (
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-[310px_1fr_320px] gap-3 items-stretch">
            {/* LEFT RAIL: ENGINE CONTROLS & LIVE DECISION LOG */}
            <aside className="flex flex-col gap-3">
              <div className="rounded-xl border border-slate-800 bg-[#0a111d] p-3.5 space-y-3">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-mono uppercase text-slate-400">
                    <span>AI Deadlock & Traffic</span>
                    {state?.ai_resolution ? <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> : <ShieldAlert className="w-3.5 h-3.5 text-red-400" />}
                  </div>
                  <button onClick={() => updateConfig({ ai_resolution: !state?.ai_resolution })} className={`w-full rounded-lg border py-2 text-xs font-bold ${state?.ai_resolution ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300" : "border-red-500/60 bg-red-500/15 text-red-300"}`}>
                    {state?.ai_resolution ? "ON — RESERVATION + SIDESTEP" : "OFF — REPRODUCE DEADLOCK"}
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {[{ id: "astar", label: "A*" }, { id: "dijkstra", label: "Dijkstra" }, { id: "cooperative_astar", label: "Coop A*" }].map((p) => (
                    <button key={p.id} onClick={() => updateConfig({ planner: p.id })} className={`rounded-lg py-2 text-xs font-mono border ${state?.planner === p.id ? "border-cyan-400 bg-cyan-500/20 text-cyan-200" : "border-slate-700 bg-slate-900 text-slate-400"}`}>{p.label}</button>
                  ))}
                </div>
                <div>
                  <div className="flex justify-between text-xs text-slate-300 mb-1"><span>Fleet Size</span><span className="font-mono text-cyan-300">{state?.robots.length ?? 8} AMRs</span></div>
                  <input type="range" min={5} max={20} step={1} value={state?.robots.length ?? 8} onChange={(e) => updateConfig({ num_robots: parseInt(e.target.value) })} className="w-full accent-cyan-400" />
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {[1, 2, 5, 10].map((s) => (
                    <button key={s} onClick={() => { setSpeed(s); updateConfig({ speed: s }); }} className={`rounded py-2 text-xs font-mono border ${speed === s ? "border-emerald-400 bg-emerald-500/20 text-emerald-300" : "border-slate-700 bg-slate-900 text-slate-400"}`}>{s}x</button>
                  ))}
                </div>
                <div>
                  <span className="text-xs font-mono uppercase text-slate-400 block mb-1">3D Camera Preset</span>
                  <div className="grid grid-cols-4 gap-1">
                    {(["iso", "top", "aisle", "wide"] as CameraPreset[]).map((c) => (
                      <button key={c} onClick={() => setCameraPreset(c)} className={`rounded py-2 text-xs font-mono uppercase border ${cameraPreset === c ? "border-cyan-400 bg-cyan-500/20 text-cyan-200" : "border-slate-700 bg-slate-900 text-slate-400"}`}>{c}</button>
                    ))}
                  </div>
                </div>
                <button onClick={addMission} className="w-full inline-flex items-center justify-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 py-1.5 text-xs text-cyan-200 hover:bg-cyan-500/25"><Plus className="w-3 h-3" /> Dispatch Mission</button>
              </div>

              {/* Engine Decision Stream (Fills remaining left height) */}
              <div className="flex-1 rounded-xl border border-slate-800 bg-[#0a111d] p-3.5 flex flex-col min-h-[220px]">
                <h3 className="text-xs font-mono uppercase tracking-widest text-slate-400 mb-2">Live Engine Decisions</h3>
                <div className="flex-1 space-y-1.5 overflow-y-auto font-mono text-xs pr-1">
                  {(state?.events ?? []).slice(0, 18).map((ev, i) => (
                    <p key={i} className={`border-b border-slate-800/50 pb-1 ${ev.level === "ALERT" ? "text-red-400" : ev.level === "RESOLVE" ? "text-emerald-300" : ev.level === "WARN" ? "text-amber-300" : "text-slate-300"}`}>[{ev.ts}] {ev.message}</p>
                  ))}
                </div>
              </div>
            </aside>

            {/* CENTER: KPI STRIP + FULL-HEIGHT 3D DIGITAL TWIN */}
            <section className="flex flex-col gap-3">
              <div className="grid grid-cols-2 xl:grid-cols-5 gap-2.5">
                <div className="rounded-xl border border-slate-800 bg-[#0a111d] p-3"><span className="text-xs font-mono text-slate-400 uppercase flex justify-between">Throughput<Gauge className="w-3 h-3 text-emerald-400" /></span><p className="text-2xl font-bold font-mono text-emerald-400 mt-0.5">{state?.metrics.throughput_pph ?? 0} <span className="text-xs text-slate-400 font-normal">p/hr</span></p></div>
                <div className="rounded-xl border border-slate-800 bg-[#0a111d] p-3"><span className="text-xs font-mono text-slate-400 uppercase flex justify-between">Completed<Activity className="w-3 h-3 text-cyan-400" /></span><p className="text-2xl font-bold font-mono text-white mt-0.5">{state?.metrics.completed_missions ?? 0} <span className="text-xs text-slate-400 font-normal">/ {state?.metrics.pending_missions ?? 0}</span></p></div>
                <div className="rounded-xl border border-slate-800 bg-[#0a111d] p-3"><span className="text-xs font-mono text-slate-400 uppercase flex justify-between">Deadlocks<AlertTriangle className="w-3 h-3 text-red-400" /></span><p className="text-2xl font-bold font-mono text-red-400 mt-0.5">{state?.metrics.deadlock_count ?? 0}</p></div>
                <div className="rounded-xl border border-slate-800 bg-[#0a111d] p-3"><span className="text-xs font-mono text-slate-400 uppercase flex justify-between">Avg Recovery<ShieldCheck className="w-3 h-3 text-emerald-400" /></span><p className="text-2xl font-bold font-mono text-cyan-300 mt-0.5">{state?.metrics.avg_recovery_ms ?? 0} <span className="text-xs text-slate-400 font-normal">ms</span></p></div>
                <div className="rounded-xl border border-slate-800 bg-[#0a111d] p-3"><span className="text-xs font-mono text-slate-400 uppercase flex justify-between">Utilization<BatteryCharging className="w-3 h-3 text-amber-400" /></span><p className="text-2xl font-bold font-mono text-indigo-300 mt-0.5">{state?.metrics.utilization_pct ?? 0}%</p></div>
              </div>
              <div className="flex-1 min-h-[540px]">
                {state && (
                  <Warehouse3D
                    warehouse={state.warehouse}
                    robots={state.robots}
                    selectedId={selected?.id ?? null}
                    onSelect={setSelectedId}
                    cameraPreset={cameraPreset}
                    conflictCoord={state.last_deadlock?.conflict ?? null}
                  />
                )}
              </div>
            </section>

            {/* RIGHT RAIL: SELECTED AMR DIAGNOSTICS, WAIT-FOR GRAPH & LIVE FLEET ROSTER */}
            <aside className="flex flex-col gap-3">
              {/* Selected AMR Diagnostics */}
              {selected && (
                <div className="rounded-xl border border-cyan-500/40 bg-[#081523] p-3.5 space-y-2 text-xs font-mono">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-cyan-300 flex items-center gap-1.5"><Radio className="w-3.5 h-3.5" /> {selected.id} TELEMETRY</span>
                    <span className="px-2 py-0.5 rounded text-xs" style={{ background: `${STATUS_COLOR[selected.status] ?? "#475569"}25`, color: STATUS_COLOR[selected.status] ?? "#fff" }}>{selected.status}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-slate-300 bg-[#050b14] p-2 rounded-lg border border-slate-800/80">
                    <span>Pos: ({selected.x}, {selected.y})</span>
                    <span>Bat: <b className={selected.battery < 25 ? "text-red-400" : "text-emerald-400"}>{selected.battery}%</b></span>
                    <span>Vel: ({selected.vx ?? 0}, {selected.vy ?? 0})</span>
                    <span>Goal: {selected.goal ? `(${selected.goal[0]},${selected.goal[1]})` : "—"}</span>
                    <span>Task: {selected.task_id ?? "—"}</span>
                    <span>Prio: P{selected.priority}</span>
                  </div>
                  <button onClick={() => toggleEstop(selected)} className={`w-full inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold border ${selected.estop ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300" : "border-red-500/60 bg-red-500/20 text-red-300"}`}>
                    <OctagonX className="w-3.5 h-3.5" /> {selected.estop ? "Release E-Stop" : "Emergency Stop"}
                  </button>
                </div>
              )}

              {/* Wait-For Graph */}
              <div className="rounded-xl border border-slate-800 bg-[#0a111d] p-3.5 space-y-1.5">
                <h3 className="text-xs font-mono uppercase tracking-widest text-amber-300">Wait-For Graph ({(state?.wait_for_edges ?? []).length})</h3>
                {(state?.wait_for_edges ?? []).length === 0 ? (
                  <p className="text-xs font-mono text-slate-500">Clear — zero blocking dependencies.</p>
                ) : (
                  <div className="space-y-1 font-mono text-xs text-amber-200 max-h-24 overflow-y-auto">
                    {(state?.wait_for_edges ?? []).map((e, i) => <div key={i}>{e.from} → {e.to}</div>)}
                  </div>
                )}
              </div>

              {/* Compact Live Fleet Roster (Click any unit to inspect) */}
              <div className="flex-1 rounded-xl border border-slate-800 bg-[#0a111d] p-3.5 flex flex-col min-h-[200px]">
                <h3 className="text-xs font-mono uppercase tracking-widest text-slate-400 mb-2 flex items-center justify-between">
                  <span>Active Fleet Units</span><span>Click to Inspect</span>
                </h3>
                <div className="flex-1 space-y-1 overflow-y-auto font-mono text-xs pr-1">
                  {(state?.robots ?? []).map((r) => (
                    <button
                      key={r.id}
                      onClick={() => setSelectedId(r.id)}
                      className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg border text-left transition ${selected?.id === r.id ? "border-cyan-500/50 bg-cyan-500/10" : "border-slate-800/70 bg-[#060b13] hover:border-slate-700"}`}
                    >
                      <span className="font-bold text-white">{r.id}</span>
                      <span className="text-xs px-1.5 py-0.5 rounded" style={{ color: STATUS_COLOR[r.status] ?? "#fff", background: `${STATUS_COLOR[r.status] ?? "#475569"}20` }}>{r.status}</span>
                      <span className={r.battery < 25 ? "text-red-400" : "text-emerald-400"}>{r.battery}%</span>
                    </button>
                  ))}
                </div>
              </div>
            </aside>
          </div>
        )}

        {/* 2. FLEET MANAGER (FULL-HEIGHT TABLE + TASK QUEUE) */}
        {tab === "fleet" && (
          <div className="flex-1 grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-3">
            <div className="rounded-xl border border-slate-800 bg-[#0a111d] p-5 overflow-auto">
              <h2 className="text-xs font-mono uppercase tracking-widest text-cyan-300 mb-4">Active AMR Fleet Telemetry ({state?.robots.length ?? 0} Units)</h2>
              <table className="w-full text-xs font-mono text-left">
                <thead className="text-slate-400 border-b border-slate-800">
                  <tr><th className="py-2">ID</th><th>Status</th><th>Position</th><th>Battery</th><th>Payload</th><th>Priority</th><th>Mission</th><th>Distance</th><th>Control</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(state?.robots ?? []).map((r) => (
                    <tr key={r.id} className="hover:bg-slate-900/50">
                      <td className="py-2.5 font-bold text-white">{r.id}</td>
                      <td><span className="px-2 py-0.5 rounded text-xs" style={{ background: `${STATUS_COLOR[r.status] ?? "#475569"}25`, color: STATUS_COLOR[r.status] ?? "#fff" }}>{r.status}</span></td>
                      <td>({r.x}, {r.y})</td>
                      <td className={r.battery < 25 ? "text-red-400 font-bold" : "text-emerald-400"}>{r.battery}%</td>
                      <td>{r.payload ? "Loaded" : "Empty"}</td>
                      <td>P{r.priority}</td>
                      <td>{r.task_id ?? "—"}</td>
                      <td>{r.distance?.toFixed(0) ?? 0} m</td>
                      <td><button onClick={() => toggleEstop(r)} className={`px-2.5 py-1 rounded text-xs border ${r.estop ? "border-emerald-500/40 text-emerald-300" : "border-red-500/40 text-red-300"}`}>{r.estop ? "Resume" : "E-Stop"}</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0a111d] p-5 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-mono uppercase tracking-widest text-emerald-300 flex items-center gap-1.5"><Package className="w-4 h-4" /> Mission Dispatch Queue</h3>
                <button onClick={addMission} className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-2 text-xs font-mono text-cyan-200">+ New</button>
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto font-mono text-xs">
                {(state?.tasks ?? []).slice().reverse().map((t) => (
                  <div key={t.id} className="rounded-lg border border-slate-800 bg-[#060b13] p-2.5 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-white">{t.id}</span>
                      <span className="text-slate-400 ml-2">({t.pickup[0]},{t.pickup[1]}) → ({t.dropoff[0]},{t.dropoff[1]})</span>
                    </div>
                    <span className={`px-2 py-0.5 rounded text-xs ${t.status === "COMPLETED" ? "bg-emerald-500/20 text-emerald-300" : "bg-cyan-500/20 text-cyan-300"}`}>{t.assigned_to ?? t.status}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 3. LIVE ANALYTICS */}
        {tab === "analytics" && (
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-3">
            {[
              { key: "throughput", label: "Fleet Throughput (pallets/hr)", color: "#34d399" },
              { key: "utilization", label: "Robot Utilization (%)", color: "#818cf8" },
              { key: "avg_wait", label: "Average Waiting Time (ticks)", color: "#fbbf24" },
              { key: "deadlocks", label: "Cumulative Deadlocks", color: "#ef4444" },
              { key: "recovery_ms", label: "Avg Deadlock Recovery (ms)", color: "#22d3ee" },
              { key: "energy", label: "Cumulative Battery Energy Used", color: "#f97316" },
            ].map((c) => (
              <div key={c.key} className="rounded-xl border border-slate-800 bg-[#0a111d] p-4 flex flex-col">
                <h3 className="text-xs font-mono uppercase tracking-wider text-slate-300 mb-3">{c.label}</h3>
                <div className="flex-1 min-h-[210px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={hist}>
                      <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                      <XAxis dataKey="tick" stroke="#64748b" fontSize={10} />
                      <YAxis stroke="#64748b" fontSize={10} />
                      <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 11 }} />
                      <RLine type="monotone" dataKey={c.key} stroke={c.color} strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 4. INTELLIGENCE */}
        {tab === "intel" && (
          <div className="flex-1 flex flex-col gap-3">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-800 bg-[#0a111d] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-mono uppercase tracking-widest text-amber-300">Predictive Congestion (5-Tick Horizon)</h3>
                  <span className="text-xs font-mono text-slate-400">{hotspots.length} hotspot(s)</span>
                </div>
                {hotspots.length === 0 ? (
                  <p className="text-xs font-mono text-slate-500">No upcoming multi-robot path collisions predicted.</p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {hotspots.map((h, i) => (
                      <div key={i} className="rounded-lg border border-slate-800 bg-[#060b12] p-2.5 text-xs font-mono flex items-center justify-between gap-2">
                        <div>
                          <span className="text-white font-bold">Cell ({h.coord[0]}, {h.coord[1]})</span>
                          <span className="text-slate-400 ml-2">{h.robots.join(", ")}</span>
                          <p className="text-xs text-slate-400 mt-0.5">{h.recommendation}</p>
                        </div>
                        <span className={`px-2 py-0.5 rounded text-xs font-bold ${h.severity === "HIGH" ? "bg-red-500/20 text-red-300" : "bg-amber-500/20 text-amber-300"}`}>{h.severity}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#0a111d] p-4 space-y-3">
                <h3 className="text-xs font-mono uppercase tracking-widest text-cyan-300">Warehouse Layout Editor & Experiment Reports</h3>
                <div className="grid grid-cols-3 gap-2 text-xs font-mono">
                  <select value={layoutKind} onChange={(e) => setLayoutKind(e.target.value as any)} className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-slate-200">
                    <option value="obstacle">Rack / Obstacle</option>
                    <option value="charger">Charger</option>
                    <option value="pickup">Pickup</option>
                    <option value="dropoff">Dropoff</option>
                  </select>
                  <input type="number" min={0} max={11} value={layoutX} onChange={(e) => setLayoutX(parseInt(e.target.value) || 0)} className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-slate-200" placeholder="X" />
                  <input type="number" min={0} max={7} value={layoutY} onChange={(e) => setLayoutY(parseInt(e.target.value) || 0)} className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-slate-200" placeholder="Y" />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button onClick={applyLayoutEdit} className="rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-4 py-2 text-xs font-mono font-bold text-cyan-200">Toggle Element & Rebuild Graph</button>
                  <button onClick={downloadCsv} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950"><Download className="w-3.5 h-3.5" /> Export CSV</button>
                  <button onClick={downloadReport} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-mono text-slate-200"><Download className="w-3.5 h-3.5" /> Export JSON</button>
                </div>
              </div>
            </div>

            <div className="flex-1 rounded-xl border border-slate-800 bg-[#0a111d] p-4 space-y-3 overflow-x-auto">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-mono uppercase tracking-widest text-emerald-300">Fair Algorithm Benchmark (Seed 42)</h3>
                  <p className="text-xs text-slate-400">Runs identical initial fleet positions and mission queues across all 5 planners.</p>
                </div>
                <div className="flex items-center gap-2 text-xs font-mono">
                  <select value={benchRobots} onChange={(e) => setBenchRobots(parseInt(e.target.value))} className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-200">
                    {[5, 10, 15, 20].map((n) => <option key={n} value={n}>{n} AMRs</option>)}
                  </select>
                  <select value={benchTicks} onChange={(e) => setBenchTicks(parseInt(e.target.value))} className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-200">
                    {[20, 35, 60].map((t) => <option key={t} value={t}>{t} Ticks</option>)}
                  </select>
                  <button onClick={runBench} disabled={benchRunning} className="rounded-lg bg-cyan-500 px-4 py-1.5 font-bold text-slate-950 disabled:opacity-50">
                    {benchRunning ? "Running..." : "Run Benchmark"}
                  </button>
                </div>
              </div>

              {benchResults.length > 0 && (
                <table className="w-full text-xs font-mono text-left mt-2">
                  <thead className="text-slate-400 border-b border-slate-800">
                    <tr><th className="py-2">Planner</th><th>Throughput (p/hr)</th><th>Completed</th><th>Deadlocks</th><th>Recovery (ms)</th><th>Avg Wait</th><th>Distance</th><th>Energy</th><th>Compute (ms)</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {benchResults.map((r) => (
                      <tr key={r.planner} className="hover:bg-slate-900/50">
                        <td className="py-2.5 font-bold text-cyan-300">{r.planner}</td>
                        <td className="text-emerald-400">{r.throughput_pph}</td>
                        <td>{r.completed_missions}</td>
                        <td className="text-red-400">{r.deadlock_count}</td>
                        <td>{r.avg_recovery_ms}</td>
                        <td>{r.avg_wait_ticks}</td>
                        <td>{r.total_distance}</td>
                        <td>{r.total_energy}</td>
                        <td>{r.compute_time_ms}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* 5. CHALLENGE ARENA */}
        {tab === "arena" && (
          <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              { id: "narrow_aisle", title: "1. Narrow Aisle Deadlock", desc: "Two loaded AMRs placed nose-to-nose inside the central aisle (y=3)." },
              { id: "intersection", title: "2. Four-Way Intersection", desc: "8 AMRs competing across the central corridor intersection." },
              { id: "charging_bottleneck", title: "3. Charging Bottleneck", desc: "5 low-battery AMRs simultaneously requesting 2 charging stations." },
              { id: "stress_20", title: "4. 20-AMR Stress Test", desc: "Maximum fleet density with Cooperative A* space-time planning." },
            ].map((s) => (
              <div key={s.id} className="rounded-xl border border-slate-800 bg-[#0a111d] p-5 flex flex-col justify-between gap-4">
                <div><h3 className="text-base font-bold text-white flex items-center gap-2"><Trophy className="w-4 h-4 text-amber-400" /> {s.title}</h3><p className="text-xs text-slate-400 mt-1.5">{s.desc}</p></div>
                <button onClick={() => loadScenario(s.id)} className="w-fit rounded-lg bg-cyan-500/20 border border-cyan-500/40 px-4 py-2 text-xs font-mono font-bold text-cyan-300 hover:bg-cyan-500/30">Launch Scenario</button>
              </div>
            ))}
            <div className="md:col-span-2 rounded-xl border border-slate-800 bg-[#0a111d] p-5 flex flex-wrap gap-3 items-center justify-between">
              <div><h3 className="text-sm font-bold text-white">Failure Lab & Benchmark Export</h3><p className="text-xs text-slate-400">Toggle a dynamic aisle block at (5,3) or export live simulation metrics as JSON.</p></div>
              <div className="flex gap-2">
                <button onClick={toggleAisleBlock} className="rounded-lg border border-orange-500/50 bg-orange-500/15 px-4 py-2 text-xs font-mono text-orange-300">Toggle Block at (5,3)</button>
                <button onClick={downloadReport} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950"><Download className="w-3.5 h-3.5" /> Export Report JSON</button>
              </div>
            </div>
          </div>
        )}

        {/* 6. ROS 2 EXPORT */}
        {tab === "ros2" && (
          <div className="flex-1 grid grid-cols-1 xl:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-800 bg-[#0a111d] overflow-hidden flex flex-col">
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 bg-[#0e1726]">
                <span className="text-xs font-mono font-bold text-cyan-300 flex items-center gap-2"><Terminal className="w-4 h-4" /> Nav2 Parameters (nav2_params.yaml)</span>
                <button onClick={() => downloadText(nav2Yaml, "nav2_params.yaml")} className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-mono text-cyan-200">Download YAML</button>
              </div>
              <pre className="flex-1 p-4 text-xs font-mono text-emerald-300 overflow-auto">{nav2Yaml || "Loading..."}</pre>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0a111d] overflow-hidden flex flex-col">
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 bg-[#0e1726]">
                <span className="text-xs font-mono font-bold text-cyan-300 flex items-center gap-2"><Terminal className="w-4 h-4" /> Open-RMF Fleet (fleet_config.yaml)</span>
                <button onClick={() => downloadText(rmfYaml, "fleet_config.yaml")} className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-mono text-cyan-200">Download YAML</button>
              </div>
              <pre className="flex-1 p-4 text-xs font-mono text-emerald-300 overflow-auto">{rmfYaml || "Loading..."}</pre>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
