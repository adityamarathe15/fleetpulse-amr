"use client";
import { useEffect, useState, useRef } from "react";
import { Warehouse3D } from "@/components/Warehouse3D";
import {
  Play, Pause, RotateCcw, ShieldCheck, ShieldAlert, Cpu, Gauge,
  AlertTriangle, Activity, Flame, Plus, BatteryCharging, Download, Trophy, Terminal,
} from "lucide-react";

interface Robot {
  id: string; x: number; y: number; battery: number; status: string;
  priority: number; payload: boolean; task_id: string | null;
  goal: [number, number] | null; path: [number, number][]; distance?: number;
}
interface SimEvent { tick: number; ts: string; level: string; message: string; }
interface SimState {
  tick: number; running: boolean; planner: string; ai_resolution: boolean;
  warehouse: { width: number; height: number; obstacles: [number, number][]; chargers: [number, number][]; pickups: [number, number][]; dropoffs: [number, number][]; };
  robots: Robot[]; events: SimEvent[]; heatmap: Record<string, number>;
  metrics: { throughput_pph: number; completed_missions: number; pending_missions: number; deadlock_count: number; avg_recovery_ms: number; utilization_pct: number; total_distance: number; total_energy: number; collision_events: number; };
}

const API = "http://localhost:8000";
const CELL = 56;
const STATUS_COLOR: Record<string, string> = {
  IDLE: "#64748b", TO_PICKUP: "#38bdf8", TO_DROPOFF: "#34d399", TO_CHARGER: "#fbbf24",
  CHARGING: "#eab308", WAITING: "#a78bfa", COMMITTING: "#22d3ee", DEADLOCK: "#ef4444",
};

export default function FleetPulseCommandCenter() {
  const [state, setState] = useState<SimState | null>(null);
  const [connected, setConnected] = useState(false);
  const [tab, setTab] = useState<"command" | "fleet" | "arena" | "ros2">("command");
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [viewMode, setViewMode] = useState<"3d" | "2d">("3d");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [speed, setSpeed] = useState(1);
  const [nav2Yaml, setNav2Yaml] = useState("");
  const [rmfYaml, setRmfYaml] = useState("");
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
  async function loadScenario(name: string) { await fetch(`${API}/scenario/${name}`, { method: "POST" }); setTab("command"); }
  async function toggleAisleBlock() {
    await fetch(`${API}/obstacle`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ x: 5, y: 3 }) });
  }
  function downloadText(content: string, filename: string) {
    const blob = new Blob([content], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  }
  async function downloadReport() {
    const data = await fetch(`${API}/export/report`).then((r) => r.json());
    downloadText(JSON.stringify(data, null, 2), "fleetpulse_benchmark_report.json");
  }

  const maxHeat = state ? Math.max(1, ...Object.values(state.heatmap)) : 1;

  return (
    <div className="min-h-screen bg-[#050a12] text-slate-100 p-4 lg:p-5">
      <div className="max-w-[1600px] mx-auto space-y-4">
        {/* Top Command Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0a121d] px-5 py-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl border border-cyan-500/40 bg-cyan-500/10 flex items-center justify-center">
              <Cpu className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white">FLEETPULSE 3D</h1>
              <p className="text-[10px] font-mono uppercase tracking-widest text-slate-400">Simulate. Detect. Coordinate. Optimise.</p>
            </div>
          </div>

          {/* Primary Navigation Tabs */}
          <nav className="flex flex-wrap gap-1 rounded-xl border border-slate-800 bg-[#060b12] p-1 text-xs font-mono">
            {[
              { id: "command", label: "Command Center" },
              { id: "fleet", label: "Fleet Manager" },
              { id: "arena", label: "Challenge Arena" },
              { id: "ros2", label: "ROS 2 Export" },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id as typeof tab)}
                className={`px-3 py-1.5 rounded-lg transition ${tab === t.id ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40" : "text-slate-400 hover:text-white"}`}
              >
                {t.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 text-xs">
            <span className={`rounded-full px-3 py-1 font-mono text-[10px] border ${connected ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : "border-red-500/40 bg-red-500/10 text-red-300"}`}>
              {connected ? `● LIVE TICK ${state?.tick ?? 0}` : "○ OFFLINE"}
            </span>
            <button onClick={() => updateConfig({ running: !state?.running })} className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 font-bold text-slate-950">
              {state?.running ? <><Pause className="w-3.5 h-3.5" /> Pause</> : <><Play className="w-3.5 h-3.5" /> Resume</>}
            </button>
            <button onClick={resetSim} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-slate-200 hover:border-cyan-400">
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>
        </header>

        {/* TAB 1: COMMAND CENTER */}
        {tab === "command" && (
          <div className="grid grid-cols-1 lg:grid-cols-[310px_1fr] gap-4">
            <aside className="space-y-4">
              <div className="rounded-2xl border border-slate-800 bg-[#0b1320] p-4 space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-widest text-slate-400">
                    <span>AI Deadlock Resolution</span>
                    {state?.ai_resolution ? <ShieldCheck className="w-4 h-4 text-emerald-400" /> : <ShieldAlert className="w-4 h-4 text-red-400" />}
                  </div>
                  <button onClick={() => updateConfig({ ai_resolution: !state?.ai_resolution })} className={`w-full rounded-xl border py-2.5 text-xs font-bold ${state?.ai_resolution ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300" : "border-red-500/60 bg-red-500/15 text-red-300"}`}>
                    {state?.ai_resolution ? "ON — WAIT-FOR GRAPH + SIDESTEP" : "OFF — REPRODUCE DEADLOCKS"}
                  </button>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono uppercase text-slate-400">Path Planner</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[{ id: "astar", label: "A*" }, { id: "dijkstra", label: "Dijkstra" }, { id: "cooperative_astar", label: "Coop A*" }].map((p) => (
                      <button key={p.id} onClick={() => updateConfig({ planner: p.id })} className={`rounded-lg py-1.5 text-[11px] font-mono border ${state?.planner === p.id ? "border-cyan-400 bg-cyan-500/20 text-cyan-200" : "border-slate-700 bg-slate-900 text-slate-400"}`}>{p.label}</button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-slate-300">
                    <span>Fleet Size (AMRs)</span><span className="font-mono font-bold text-cyan-300">{state?.robots.length ?? 8}</span>
                  </div>
                  <input type="range" min={5} max={20} step={1} value={state?.robots.length ?? 8} onChange={(e) => updateConfig({ num_robots: parseInt(e.target.value) })} className="w-full accent-cyan-400" />
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 5, 10].map((s) => (
                    <button key={s} onClick={() => { setSpeed(s); updateConfig({ speed: s }); }} className={`rounded-lg py-1 text-[11px] font-mono border ${speed === s ? "border-emerald-400 bg-emerald-500/20 text-emerald-300" : "border-slate-700 bg-slate-900 text-slate-400"}`}>{s}x</button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button onClick={addMission} className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 py-2 text-xs text-cyan-200"><Plus className="w-3.5 h-3.5" /> Mission</button>
                  <button onClick={() => setViewMode(viewMode === "3d" ? "2d" : "3d")} className="flex-1 rounded-lg border border-slate-700 bg-slate-900 py-2 text-xs font-mono text-slate-200">View: {viewMode.toUpperCase()}</button>
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-[#0b1320] p-4 space-y-2">
                <h3 className="text-[10px] font-mono uppercase tracking-widest text-slate-400">Live Engine Decisions</h3>
                <div className="space-y-1.5 max-h-52 overflow-y-auto font-mono text-[10px]">
                  {(state?.events ?? []).slice(0, 10).map((ev, i) => (
                    <p key={i} className={`border-b border-slate-800/60 pb-1 ${ev.level === "ALERT" ? "text-red-400" : ev.level === "RESOLVE" ? "text-emerald-300" : ev.level === "WARN" ? "text-amber-300" : "text-slate-300"}`}>[{ev.ts}] {ev.message}</p>
                  ))}
                </div>
              </div>
            </aside>

            <section className="space-y-4">
              <div className="grid grid-cols-2 xl:grid-cols-5 gap-3">
                <div className="rounded-xl border border-slate-800 bg-[#0b1320] p-3.5"><span className="text-[10px] font-mono text-slate-400 uppercase flex justify-between">Throughput<Gauge className="w-3.5 h-3.5 text-emerald-400" /></span><p className="text-xl font-bold font-mono text-emerald-400 mt-1">{state?.metrics.throughput_pph ?? 0} <span className="text-[10px] text-slate-400 font-normal">pallets/hr</span></p></div>
                <div className="rounded-xl border border-slate-800 bg-[#0b1320] p-3.5"><span className="text-[10px] font-mono text-slate-400 uppercase flex justify-between">Completed<Activity className="w-3.5 h-3.5 text-cyan-400" /></span><p className="text-xl font-bold font-mono text-white mt-1">{state?.metrics.completed_missions ?? 0} <span className="text-[10px] text-slate-400 font-normal">/ {state?.metrics.pending_missions ?? 0}</span></p></div>
                <div className="rounded-xl border border-slate-800 bg-[#0b1320] p-3.5"><span className="text-[10px] font-mono text-slate-400 uppercase flex justify-between">Deadlocks<AlertTriangle className="w-3.5 h-3.5 text-red-400" /></span><p className="text-xl font-bold font-mono text-red-400 mt-1">{state?.metrics.deadlock_count ?? 0}</p></div>
                <div className="rounded-xl border border-slate-800 bg-[#0b1320] p-3.5"><span className="text-[10px] font-mono text-slate-400 uppercase flex justify-between">Avg Recovery<ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /></span><p className="text-xl font-bold font-mono text-cyan-300 mt-1">{state?.metrics.avg_recovery_ms ?? 0} <span className="text-[10px] text-slate-400 font-normal">ms</span></p></div>
                <div className="rounded-xl border border-slate-800 bg-[#0b1320] p-3.5"><span className="text-[10px] font-mono text-slate-400 uppercase flex justify-between">Utilization<BatteryCharging className="w-3.5 h-3.5 text-amber-400" /></span><p className="text-xl font-bold font-mono text-indigo-300 mt-1">{state?.metrics.utilization_pct ?? 0}%</p></div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-cad-grid p-4">
                {state && viewMode === "3d" ? (
                  <Warehouse3D warehouse={state.warehouse} robots={state.robots} selectedId={selectedId} onSelect={setSelectedId} />
                ) : state ? (
                  <svg viewBox={`0 0 ${state.warehouse.width * CELL} ${state.warehouse.height * CELL}`} className="w-full h-auto rounded-xl border border-slate-800 bg-[#050a12]">
                    {showHeatmap && Object.entries(state.heatmap).map(([key, val]) => { const [x, y] = key.split(",").map(Number); return <rect key={key} x={x * CELL} y={y * CELL} width={CELL} height={CELL} fill={`rgba(249,115,22,${Math.min(0.55, (val / maxHeat) * 0.55)})`} />; })}
                    {state.warehouse.obstacles.map(([x, y], i) => <rect key={i} x={x * CELL + 4} y={y * CELL + 4} width={CELL - 8} height={CELL - 8} rx="6" fill="#111827" stroke="#334155" />)}
                    {state.robots.map((r) => <g key={r.id} onClick={() => setSelectedId(r.id)} className="cursor-pointer"><rect x={r.x * CELL + 12} y={r.y * CELL + 15} width={32} height={26} rx="6" fill="#0f172a" stroke={STATUS_COLOR[r.status] ?? "#22d3ee"} strokeWidth="2.5" /><text x={r.x * CELL + 28} y={r.y * CELL + 31} textAnchor="middle" fill="#f8fafc" fontSize="9" fontFamily="monospace" fontWeight="bold">{r.id.replace("AMR-", "")}</text></g>)}
                  </svg>
                ) : null}
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: FLEET MANAGER */}
        {tab === "fleet" && (
          <div className="rounded-2xl border border-slate-800 bg-[#0b1320] p-5 overflow-x-auto">
            <h2 className="text-sm font-mono uppercase tracking-widest text-cyan-300 mb-4">Active AMR Fleet Telemetry ({state?.robots.length ?? 0} Units)</h2>
            <table className="w-full text-xs font-mono text-left">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr><th className="py-2">ID</th><th>Status</th><th>Position</th><th>Battery</th><th>Payload</th><th>Priority</th><th>Mission</th><th>Distance</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {(state?.robots ?? []).map((r) => (
                  <tr key={r.id} className="hover:bg-slate-900/50">
                    <td className="py-2.5 font-bold text-white">{r.id}</td>
                    <td><span className="px-2 py-0.5 rounded text-[10px]" style={{ background: `${STATUS_COLOR[r.status] ?? "#475569"}25`, color: STATUS_COLOR[r.status] ?? "#fff" }}>{r.status}</span></td>
                    <td>({r.x}, {r.y})</td>
                    <td className={r.battery < 25 ? "text-red-400 font-bold" : "text-emerald-400"}>{r.battery}%</td>
                    <td>{r.payload ? "Loaded" : "Empty"}</td>
                    <td>P{r.priority}</td>
                    <td>{r.task_id ?? "—"}</td>
                    <td>{r.distance?.toFixed(0) ?? 0} m</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 3: CHALLENGE ARENA & FAILURE LAB */}
        {tab === "arena" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { id: "narrow_aisle", title: "1. Narrow Aisle Deadlock", desc: "Two loaded AMRs placed nose-to-nose inside the central aisle." },
              { id: "intersection", title: "2. Four-Way Intersection", desc: "8 AMRs competing across the central corridor intersection." },
              { id: "charging_bottleneck", title: "3. Charging Bottleneck", desc: "5 low-battery AMRs simultaneously requesting 2 chargers." },
              { id: "stress_20", title: "4. 20-AMR Stress Test", desc: "Maximum fleet density with Cooperative A* path planning." },
            ].map((s) => (
              <div key={s.id} className="rounded-2xl border border-slate-800 bg-[#0b1320] p-5 flex flex-col justify-between gap-4">
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2"><Trophy className="w-4 h-4 text-amber-400" /> {s.title}</h3>
                  <p className="text-xs text-slate-400 mt-1">{s.desc}</p>
                </div>
                <button onClick={() => loadScenario(s.id)} className="w-fit rounded-xl bg-cyan-500/20 border border-cyan-500/40 px-4 py-2 text-xs font-mono font-bold text-cyan-300 hover:bg-cyan-500/30">Launch Scenario</button>
              </div>
            ))}
            <div className="md:col-span-2 rounded-2xl border border-slate-800 bg-[#0b1320] p-5 flex flex-wrap gap-3 items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">Failure Lab & Benchmark Export</h3>
                <p className="text-xs text-slate-400">Inject a dynamic aisle block at (5,3) or export your live simulation metrics as JSON.</p>
              </div>
              <div className="flex gap-2">
                <button onClick={toggleAisleBlock} className="rounded-xl border border-orange-500/50 bg-orange-500/15 px-4 py-2 text-xs font-mono text-orange-300">Toggle Block at (5,3)</button>
                <button onClick={downloadReport} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950"><Download className="w-3.5 h-3.5" /> Export Report JSON</button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: ROS 2 HUMBLE / NAV2 / OPEN-RMF EXPORTS */}
        {tab === "ros2" && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-800 bg-[#0b1320] overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 bg-[#0e1726]">
                <span className="text-xs font-mono font-bold text-cyan-300 flex items-center gap-2"><Terminal className="w-4 h-4" /> Nav2 Parameters (nav2_params.yaml)</span>
                <button onClick={() => downloadText(nav2Yaml, "nav2_params.yaml")} className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1 text-[10px] font-mono text-cyan-200">Download YAML</button>
              </div>
              <pre className="p-4 text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-[420px]">{nav2Yaml || "Loading..."}</pre>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-[#0b1320] overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 bg-[#0e1726]">
                <span className="text-xs font-mono font-bold text-cyan-300 flex items-center gap-2"><Terminal className="w-4 h-4" /> Open-RMF Fleet (fleet_config.yaml)</span>
                <button onClick={() => downloadText(rmfYaml, "fleet_config.yaml")} className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1 text-[10px] font-mono text-cyan-200">Download YAML</button>
              </div>
              <pre className="p-4 text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-[420px]">{rmfYaml || "Loading..."}</pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
