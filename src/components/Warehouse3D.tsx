"use client";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, Grid, Line, Text } from "@react-three/drei";

interface Robot {
  id: string;
  x: number;
  y: number;
  battery: number;
  status: string;
  payload: boolean;
  path: [number, number][];
}

interface WarehouseData {
  width: number;
  height: number;
  obstacles: [number, number][];
  chargers: [number, number][];
  pickups: [number, number][];
  dropoffs: [number, number][];
}

const STATUS_COLOR: Record<string, string> = {
  IDLE: "#64748b",
  TO_PICKUP: "#38bdf8",
  TO_DROPOFF: "#34d399",
  TO_CHARGER: "#fbbf24",
  CHARGING: "#eab308",
  WAITING: "#a78bfa",
  COMMITTING: "#22d3ee",
  DEADLOCK: "#ef4444",
};

export function Warehouse3D({
  warehouse,
  robots,
  selectedId,
  onSelect,
}: {
  warehouse: WarehouseData;
  robots: Robot[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const ox = warehouse.width / 2 - 0.5;
  const oz = warehouse.height / 2 - 0.5;

  return (
    <div className="w-full h-[500px] rounded-xl border border-slate-800 bg-[#050a12] overflow-hidden">
      <Canvas camera={{ position: [0, 10, 11], fov: 45 }} shadows>
        <color attach="background" args={["#050a12"]} />
        <ambientLight intensity={0.6} />
        <directionalLight position={[10, 18, 10]} intensity={1.1} castShadow />
        <pointLight position={[-8, 6, -6]} intensity={0.4} color="#22d3ee" />

        {/* Warehouse floor + CAD grid */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
          <planeGeometry args={[warehouse.width + 1, warehouse.height + 1]} />
          <meshStandardMaterial color="#0b1220" roughness={0.9} metalness={0.1} />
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

        {/* 3D Storage Racks */}
        {warehouse.obstacles.map(([x, y], i) => (
          <group key={`rack-${i}`} position={[x - ox, 0, y - oz]}>
            <mesh position={[0, 0.75, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.86, 1.5, 0.86]} />
              <meshStandardMaterial color="#1e293b" roughness={0.5} metalness={0.6} />
            </mesh>
            <mesh position={[0, 0.35, 0]}>
              <boxGeometry args={[0.88, 0.08, 0.88]} />
              <meshStandardMaterial color="#334155" />
            </mesh>
            <mesh position={[0, 1.0, 0]}>
              <boxGeometry args={[0.88, 0.08, 0.88]} />
              <meshStandardMaterial color="#334155" />
            </mesh>
          </group>
        ))}

        {/* Pickup / Dropoff / Charger Pads */}
        {warehouse.pickups.map(([x, y], i) => (
          <mesh key={`p-${i}`} rotation={[-Math.PI / 2, 0, 0]} position={[x - ox, 0.01, y - oz]}>
            <planeGeometry args={[0.9, 0.9]} />
            <meshStandardMaterial color="#0284c7" transparent opacity={0.35} />
          </mesh>
        ))}
        {warehouse.dropoffs.map(([x, y], i) => (
          <mesh key={`d-${i}`} rotation={[-Math.PI / 2, 0, 0]} position={[x - ox, 0.01, y - oz]}>
            <planeGeometry args={[0.9, 0.9]} />
            <meshStandardMaterial color="#059669" transparent opacity={0.35} />
          </mesh>
        ))}
        {warehouse.chargers.map(([x, y], i) => (
          <mesh key={`c-${i}`} rotation={[-Math.PI / 2, 0, 0]} position={[x - ox, 0.01, y - oz]}>
            <planeGeometry args={[0.9, 0.9]} />
            <meshStandardMaterial color="#ca8a04" transparent opacity={0.45} />
          </mesh>
        ))}

        {/* Planned Path Ribbons */}
        {robots.map((r) => {
          if (r.path.length < 2) return null;
          const pts: [number, number, number][] = r.path.map(([px, py]) => [
            px - ox,
            0.08,
            py - oz,
          ]);
          return (
            <Line
              key={`path-${r.id}`}
              points={pts}
              color={STATUS_COLOR[r.status] ?? "#38bdf8"}
              lineWidth={2}
              dashed
              dashSize={0.25}
              gapSize={0.15}
            />
          );
        })}

        {/* 3D Autonomous Mobile Robots (AMRs) */}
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
              {(isSel || r.status === "DEADLOCK") && (
                <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
                  <ringGeometry args={[0.42, 0.52, 24]} />
                  <meshBasicMaterial color={color} />
                </mesh>
              )}
              <mesh position={[0, 0.18, 0]} castShadow>
                <boxGeometry args={[0.62, 0.3, 0.52]} />
                <meshStandardMaterial color="#0f172a" roughness={0.3} metalness={0.7} />
              </mesh>
              <mesh position={[0, 0.34, 0]}>
                <boxGeometry args={[0.56, 0.04, 0.46]} />
                <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.2} />
              </mesh>
              {r.payload && (
                <mesh position={[0, 0.52, 0]} castShadow>
                  <boxGeometry args={[0.4, 0.3, 0.4]} />
                  <meshStandardMaterial color="#d97706" roughness={0.6} />
                </mesh>
              )}
              <Text
                position={[0, r.payload ? 0.85 : 0.6, 0]}
                fontSize={0.22}
                color="#f8fafc"
                anchorX="center"
                anchorY="middle"
              >
                {r.id.replace("AMR-", "")}
              </Text>
            </group>
          );
        })}

        <OrbitControls makeDefault maxPolarAngle={Math.PI / 2.15} />
      </Canvas>
    </div>
  );
}
