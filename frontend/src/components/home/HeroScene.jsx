import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/**
 * The home page's 3D piece: a shopping bag with parcels, coins and tags
 * floating around it, in the store's blue and violet. Decoration only.
 *
 * Plain three.js through React Three Fiber. The reflections come from
 * three's built-in RoomEnvironment, generated on the device, so nothing is
 * downloaded and the page's Content-Security-Policy needs no change. This
 * file is loaded only in the browser, after the page (see Hero3D.jsx).
 */

const BLUE = "#3b82f6";
const INDIGO = "#6366f1";
const VIOLET = "#8b5cf6";
const GOLD = "#fbbf24";
const START_AT = 1.2;

/** Reflections for the glossy materials, made once from a built-in room. */
function Environment() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const texture = pmrem.fromScene(room, 0.04).texture;
    scene.environment = texture;
    return () => {
      scene.environment = null;
      texture.dispose();
      room.dispose?.();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
}

/** The bag: a rounded body, a folded rim and a rope handle. */
function Bag() {
  const body = useMemo(() => new RoundedBoxGeometry(1.7, 2, 0.9, 6, 0.12), []);
  const rim = useMemo(() => new RoundedBoxGeometry(1.74, 0.16, 0.94, 3, 0.05), []);
  const handle = useMemo(() => new THREE.TorusGeometry(0.42, 0.05, 16, 48, Math.PI), []);
  useEffect(
    () => () => {
      body.dispose();
      rim.dispose();
      handle.dispose();
    },
    [body, rim, handle],
  );
  return (
    <group>
      <mesh geometry={body} castShadow>
        <meshPhysicalMaterial color="#4f46e5" roughness={0.32} metalness={0.05} clearcoat={1} clearcoatRoughness={0.18} envMapIntensity={0.55} />
      </mesh>
      <mesh geometry={rim} position={[0, 0.93, 0]}>
        <meshPhysicalMaterial color="#7c3aed" roughness={0.3} clearcoat={0.8} envMapIntensity={0.6} />
      </mesh>
      {[-0.22, 0.22].map((z) => (
        <mesh key={z} geometry={handle} position={[0, 1.0, z]}>
          <meshStandardMaterial color="#e0e7ff" roughness={0.4} metalness={0.2} />
        </mesh>
      ))}
      {/* A tag on the front, like a price label. */}
      <mesh position={[0, 0.1, 0.46]}>
        <circleGeometry args={[0.32, 40]} />
        <meshStandardMaterial color="#ffffff" roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.1, 0.465]}>
        <ringGeometry args={[0.16, 0.22, 40]} />
        <meshStandardMaterial color={BLUE} roughness={0.3} />
      </mesh>
    </group>
  );
}

/** A small parcel with a ribbon both ways. */
function Parcel({ color, size = 0.55 }) {
  const box = useMemo(() => new RoundedBoxGeometry(size, size, size, 4, size * 0.08), [size]);
  useEffect(() => () => box.dispose(), [box]);
  return (
    <group>
      <mesh geometry={box}>
        <meshPhysicalMaterial color={color} roughness={0.35} clearcoat={0.6} envMapIntensity={0.7} />
      </mesh>
      <mesh>
        <boxGeometry args={[size * 1.02, size * 1.02, size * 0.16]} />
        <meshStandardMaterial color="#ffffff" roughness={0.4} />
      </mesh>
      <mesh>
        <boxGeometry args={[size * 0.16, size * 1.02, size * 1.02]} />
        <meshStandardMaterial color="#ffffff" roughness={0.4} />
      </mesh>
    </group>
  );
}

function Coin() {
  return (
    <mesh rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[0.24, 0.24, 0.06, 40]} />
      <meshPhysicalMaterial color={GOLD} metalness={0.9} roughness={0.22} clearcoat={0.5} />
    </mesh>
  );
}

function Tag() {
  return (
    <mesh>
      <torusGeometry args={[0.2, 0.07, 16, 40]} />
      <meshPhysicalMaterial color={BLUE} roughness={0.25} clearcoat={1} />
    </mesh>
  );
}

// Each floating thing: where it orbits, how fast, and how it bobs.
const ORBITERS = [
  { kind: "parcel", color: BLUE, radius: 2.3, speed: 0.32, phase: 0.2, y: 0.9, size: 0.6 },
  { kind: "coin", radius: 2.0, speed: 0.4, phase: 1.6, y: -0.7 },
  { kind: "parcel", color: VIOLET, radius: 2.5, speed: 0.28, phase: 3.1, y: -0.2, size: 0.48 },
  { kind: "tag", radius: 2.2, speed: 0.36, phase: 4.4, y: 1.3 },
  { kind: "coin", radius: 2.6, speed: 0.3, phase: 5.4, y: 0.3 },
];

/** Put the bag and everything around it where it belongs at time `t`. */
function pose(t, bag, items) {
  if (bag) {
    bag.position.y = Math.sin(t * 0.9) * 0.12;
    bag.rotation.y = Math.sin(t * 0.35) * 0.45 - 0.35;
    bag.rotation.z = Math.sin(t * 0.6) * 0.04;
  }
  items.forEach((item, i) => {
    if (!item) return;
    const o = ORBITERS[i];
    const a = t * o.speed + o.phase;
    item.position.set(
      Math.cos(a) * o.radius,
      o.y + Math.sin(t * 1.1 + o.phase) * 0.15,
      Math.sin(a) * o.radius * 0.6,
    );
    item.rotation.x = t * 0.6 + o.phase;
    item.rotation.y = t * 0.8 + o.phase;
  });
}

function Scene({ animate }) {
  const root = useRef(null);
  const bag = useRef(null);
  const items = useRef([]);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    pose(START_AT, bag.current, items.current);
    invalidate();
  }, [invalidate]);

  useFrame((state, delta) => {
    if (animate) pose(state.clock.elapsedTime + START_AT, bag.current, items.current);
    const group = root.current;
    if (group) {
      const ease = 1 - Math.exp(-delta * 3);
      const ty = animate ? state.pointer.x * 0.35 : 0;
      const tx = animate ? -state.pointer.y * 0.2 : 0;
      group.rotation.y += (ty - group.rotation.y) * ease;
      group.rotation.x += (tx - group.rotation.x) * ease;
    }
  });

  return (
    <group ref={root}>
      <hemisphereLight args={["#e0e7ff", "#1e1b4b", 0.7]} />
      <directionalLight position={[3, 5, 4]} intensity={1.6} />
      <pointLight position={[-4, -1, 3]} intensity={25} color={VIOLET} />
      <pointLight position={[4, 1, -2]} intensity={18} color={BLUE} />

      <group ref={bag}>
        <Bag />
      </group>

      {ORBITERS.map((o, i) => (
        <group key={i} ref={(el) => (items.current[i] = el)}>
          {o.kind === "parcel" && <Parcel color={o.color} size={o.size} />}
          {o.kind === "coin" && <Coin />}
          {o.kind === "tag" && <Tag />}
        </group>
      ))}

      {/* A soft shadow under the bag. */}
      <mesh position={[0, -1.55, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.4, 48]} />
        <meshBasicMaterial color="#1e1b4b" transparent opacity={0.18} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** Pull the camera back on square or tall boxes so the orbit stays in frame. */
function Rig() {
  const camera = useThree((s) => s.camera);
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  useEffect(() => {
    camera.position.set(0, 0.5, aspect < 0.9 ? 10.5 : aspect < 1.3 ? 9 : 7.8);
    camera.lookAt(0, 0, 0);
  }, [camera, aspect]);
  return null;
}

export default function HeroScene({ animate }) {
  return (
    <Canvas
      dpr={[1, 1.75]}
      camera={{ fov: 38, near: 0.1, far: 60, position: [0, 0.5, 8] }}
      gl={{ antialias: true, alpha: true }}
      frameloop={animate ? "always" : "demand"}
      style={{ position: "absolute", inset: 0 }}
    >
      <Environment />
      <Rig />
      <Scene animate={animate} />
    </Canvas>
  );
}
