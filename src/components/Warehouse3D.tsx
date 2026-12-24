"use client";
import { useRef, useEffect } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls, Grid, Line, Text } from "@react-three/drei";

interface Robot {
  id: string;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  battery: number;
  status: string;
  payload: boolean;
  estop?: boolean;
  path: [number, number][];
  trajectory?: [number, number][];
}

interface WarehouseData {
  width: number;
  height: number;
  obstacles: [number, number][];
  chargers: [number, number][];
  pickups: [number, number][];
  dropoffs: [number, number][];
}

export type CameraPreset = "iso" | "top" | "aisle" | "wide";

const STATUS_COLOR: Record<string, string> = {
  IDLE: "#64748b",
  TO_PICKUP: "#38bdf8",
  TO_DROPOFF: "#34d399",
  TO_CHARGER: "#fbbf24",
  CHARGING: "#eab308",
  WAITING: "#a78bfa",
  COMMITTING: "#22d3ee",
  DEADLOCK: "#ef4444",
  ESTOP: "#f43f5e",
};

function CameraRig({ preset }: { preset: CameraPreset }) {
  const { camera } = useThree();
  useEffect(() => {
    const positions: Record<CameraPreset, [number, number, number]> = {
      iso: [0, 9.5, 11.5],
      top: [0, 15, 0.01],
      aisle: [-7.5, 2.2, 0.5],
      wide: [9, 10, 12],
    };
    const [x, y, z] = positions[preset];
    camera.position.set(x, y, z);
    camera.lookAt(0, 0, 0);
  }, [preset, camera]);
  return null;
}

export function Warehouse3D({
  warehouse,
  robots,
  selectedId,
  onSelect,
  cameraPreset = "iso",
  conflictCoord = null,
}: {
  warehouse: WarehouseData;
  robots: Robot[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  cameraPreset?: CameraPreset;
  conflictCoord?: [number, number] | null;
}) {
  const ox = warehouse.width / 2 - 0.5;
  const oz = warehouse.height / 2 - 0.5;

  return (
    <div className="w-full h-[calc(100vh-235px)] min-h-[520px] rounded-xl border border-slate-800 bg-[#050a12] overflow-hidden relative">
      <Canvas camera={{ position: [0, 9.5, 11.5], fov: 44 }} shadows>
        <color attach="background" args={["#060b14"]} />
        <fog attach="fog" args={["#060b14", 20, 40]} />
        <ambientLight intensity={0.75} />
        <hemisphereLight args={["#bae6fd", "#0f172a", 0.5]} />
        <directionalLight position={[10, 18, 12]} intensity={1.3} castShadow />
        <pointLight position={[-8, 6, -6]} intensity={0.5} color="#22d3ee" />
        <pointLight position={[8, 5, 6]} intensity={0.4} color="#38bdf8" />

        <CameraRig preset={cameraPreset} />

        {/* Industrial Epoxy Warehouse Floor */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
          <planeGeometry args={[warehouse.width + 1.6, warehouse.height + 1.6]} />
          <meshStandardMaterial color="#0b1320" roughness={0.85} metalness={0.15} />
        </mesh>
        <Grid
          args={[warehouse.width + 1, warehouse.height + 1]}
          cellSize={1}
          cellThickness={0.5}
          cellColor="#1e293b"
          sectionSize={4}
          sectionThickness={1}
          sectionColor="#0e7490"
          position={[0, 0.001, 0]}
        />

        {/* Yellow Safety Floor Markings along Central Narrow Aisle (y=3) */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 3 - oz - 0.48]}>
          <planeGeometry args={[warehouse.width - 1, 0.04]} />
          <meshBasicMaterial color="#eab308" transparent opacity={0.65} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 3 - oz + 0.48]}>
          <planeGeometry args={[warehouse.width - 1, 0.04]} />
          <meshBasicMaterial color="#eab308" transparent opacity={0.65} />
        </mesh>

        {/* Conflict Coordinate Pulse Marker */}
        {conflictCoord && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[conflictCoord[0] - ox, 0.015, conflictCoord[1] - oz]}>
            <ringGeometry args={[0.35, 0.58, 28]} />
            <meshBasicMaterial color="#ef4444" transparent opacity={0.85} />
          </mesh>
        )}

        {/* Detailed Multi-Tier Pallet Racks */}
        {warehouse.obstacles.map(([x, y], i) => (
          <group key={`rack-${i}`} position={[x - ox, 0, y - oz]}>
            {/* Upright Steel Posts */}
            {[[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]].map(([px, pz], idx) => (
              <mesh key={idx} position={[px, 0.9, pz]} castShadow>
                <boxGeometry args={[0.06, 1.8, 0.06]} />
                <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.3} />
              </mesh>
            ))}
            {/* Orange Industrial Rack Beams (3 tiers) */}
            {[0.45, 1.05, 1.65].map((h, idx) => (
              <mesh key={idx} position={[0, h, 0]}>
                <boxGeometry args={[0.84, 0.07, 0.84]} />
                <meshStandardMaterial color="#ea580c" roughness={0.5} metalness={0.3} />
              </mesh>
            ))}
            {/* Stocked Pallets */}
            <mesh position={[0, 0.66, 0]} castShadow>
              <boxGeometry args={[0.64, 0.34, 0.64]} />
              <meshStandardMaterial color="#78716c" roughness={0.85} />
            </mesh>
            <mesh position={[0, 1.28, 0]} castShadow>
              <boxGeometry args={[0.58, 0.36, 0.58]} />
              <meshStandardMaterial color="#475569" roughness={0.75} />
            </mesh>
          </group>
        ))}

        {/* Pickup Stations */}
        {warehouse.pickups.map(([x, y], i) => (
          <group key={`p-${i}`} position={[x - ox, 0, y - oz]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
              <planeGeometry args={[0.92, 0.92]} />
              <meshStandardMaterial color="#0284c7" transparent opacity={0.35} />
            </mesh>
            <Text position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} fontSize={0.18} color="#7dd3fc">
              PICK
            </Text>
          </group>
        ))}

        {/* Dropoff Stations */}
        {warehouse.dropoffs.map(([x, y], i) => (
          <group key={`d-${i}`} position={[x - ox, 0, y - oz]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
              <planeGeometry args={[0.92, 0.92]} />
              <meshStandardMaterial color="#059669" transparent opacity={0.35} />
            </mesh>
            <Text position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} fontSize={0.18} color="#6ee7b7">
              DROP
            </Text>
          </group>
        ))}

        {/* Charging Docks with Bollards */}
        {warehouse.chargers.map(([x, y], i) => (
          <group key={`c-${i}`} position={[x - ox, 0, y - oz]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
              <planeGeometry args={[0.92, 0.92]} />
              <meshStandardMaterial color="#ca8a04" transparent opacity={0.45} />
            </mesh>
            <mesh position={[0, 0.35, -0.38]}>
              <boxGeometry args={[0.45, 0.7, 0.16]} />
              <meshStandardMaterial color="#eab308" emissive="#ca8a04" emissiveIntensity={0.4} />
            </mesh>
            <Text position={[0, 0.06, 0.1]} rotation={[-Math.PI / 2, 0, 0]} fontSize={0.16} color="#fef08a">
              CHG
            </Text>
          </group>
        ))}

        {/* Live Trajectory Trails */}
        {robots.map((r) => {
          if (!r.trajectory || r.trajectory.length < 2) return null;
          const pts: [number, number, number][] = r.trajectory.map(([px, py]) => [px - ox, 0.04, py - oz]);
          return (
            <Line
              key={`traj-${r.id}`}
              points={pts}
              color={STATUS_COLOR[r.status] ?? "#38bdf8"}
              lineWidth={1.5}
              transparent
              opacity={0.35}
            />
          );
        })}

        {/* Planned Route Ribbons */}
        {robots.map((r) => {
          if (r.path.length < 2) return null;
          const pts: [number, number, number][] = r.path.map(([px, py]) => [px - ox, 0.1, py - oz]);
          return (
            <Line
              key={`path-${r.id}`}
              points={pts}
              color={STATUS_COLOR[r.status] ?? "#38bdf8"}
              lineWidth={2.2}
              dashed
              dashSize={0.25}
              gapSize={0.15}
            />
          );
        })}

        {/* Realistic Wheeled AMR Models with LiDAR Dome */}
        {robots.map((r) => {
          const color = STATUS_COLOR[r.status] ?? "#22d3ee";
          const isSel = r.id === selectedId;
          return (
            <group
              key={r.id}
              position={[r.x - ox, 0, r.y - oz]}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(r.id);
              }}
            >
              {(isSel || r.status === "DEADLOCK" || r.status === "ESTOP") && (
                <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]}>
                  <ringGeometry args={[0.42, 0.54, 28]} />
                  <meshBasicMaterial color={color} />
                </mesh>
              )}
              {/* 4 Rubber Drive Wheels */}
              {[[-0.24, 0.08, -0.26], [0.24, 0.08, -0.26], [-0.24, 0.08, 0.26], [0.24, 0.08, 0.26]].map(([wx, wy, wz], idx) => (
                <mesh key={idx} position={[wx, wy, wz]} rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.08, 0.08, 0.06, 12]} />
                  <meshStandardMaterial color="#09090b" roughness={0.9} />
                </mesh>
              ))}
              {/* Main Chassis */}
              <mesh position={[0, 0.2, 0]} castShadow>
                <boxGeometry args={[0.66, 0.26, 0.5]} />
                <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.75} />
              </mesh>
              {/* LED Status Strip */}
              <mesh position={[0, 0.34, 0]}>
                <boxGeometry args={[0.62, 0.04, 0.46]} />
                <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.4} />
              </mesh>
              {/* LiDAR Dome */}
              <mesh position={[0.2, 0.42, 0]}>
                <cylinderGeometry args={[0.08, 0.09, 0.12, 16]} />
                <meshStandardMaterial color="#020617" metalness={0.9} roughness={0.1} />
              </mesh>
              {/* Loaded Payload Tote */}
              {r.payload && (
                <mesh position={[-0.04, 0.54, 0]} castShadow>
                  <boxGeometry args={[0.42, 0.32, 0.38]} />
                  <meshStandardMaterial color="#d97706" roughness={0.55} />
                </mesh>
              )}
              {/* ID Badge */}
              <Text
                position={[0, r.payload ? 0.88 : 0.66, 0]}
                fontSize={0.2}
                color="#f8fafc"
                anchorX="center"
                anchorY="middle"
              >
                {r.id.replace("AMR-", "")}
              </Text>
            </group>
          );
        })}

        <OrbitControls makeDefault maxPolarAngle={Math.PI / 2.1} enableDamping />
      </Canvas>
    </div>
  );
}
