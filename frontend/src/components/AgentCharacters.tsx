import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { useAgents, useOfficeStore } from '../store';
import type { Agent } from '../store';

type Vec3 = [number, number, number];

const DEPARTMENT_COLORS = [
  '#5477a8', '#7a68a8', '#367f91', '#4e9878',
  '#b66a55', '#a27a45', '#ad648c', '#558b9c',
];

const STATE_COLORS: Record<string, string> = {
  available: '#36c99a',
  mission_received: '#f2bd55',
  active: '#4d91dc',
  tool_using: '#f29b38',
  collaborating: '#a78bfa',
  waiting: '#e2c66b',
  error: '#ef6262',
  completed: '#7b9aa8',
  disconnected: '#78818d',
  unknown: '#9aa2ad',
};

function normalize(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function departmentIndex(name: string) {
  const value = normalize(name);
  if (value.includes('direction')) return 0;
  if (value.includes('architecture') || value.includes('conception')) return 1;
  if (value.includes('develop')) return 2;
  if (value.includes('qualite') || value.includes('test')) return 3;
  if (value.includes('securite') || value.includes('audit')) return 4;
  if (value.includes('recherche') || value.includes('documentation')) return 5;
  if (value.includes('design') || value.includes('ux')) return 6;
  if (value.includes('infrastructure') || value.includes('deploiement')) return 7;
  return 2;
}

/** Place les agents dans les vrais secteurs du bâtiment, sur le bon étage. */
function getDeskPosition(agent: Agent, index: number): Vec3 {
  const dept = departmentIndex(agent.department);
  const floor = Math.floor(dept / 2);
  const side = dept % 2;
  const xStart = side === 0 ? -30 : 0;
  const slot = index % 6;
  const deskX = xStart + (slot % 3 + 0.5) * 10;
  const deskZ = slot < 3 ? -8 : 8;
  // Les personnages se placent devant leur bureau, face à l'écran.
  return [deskX, floor * 8 + 0.12, deskZ + 3.1];
}

function getMeetingPosition(agent: Agent): Vec3 {
  const dept = departmentIndex(agent.department);
  const floor = Math.floor(dept / 2);
  const side = dept % 2;
  // Les salles de réunion sont positionnées en bout de chaque aile du plateau.
  // Chaque avatar rejoint une place autour de la table plutôt que le centre du couloir.
  const meetingX = (side === 0 ? -30 : 0) + 22;
  const meetingZ = side === 0 ? -16 : 16;
  const seat = hash(agent.id) % 6;
  const angle = (seat / 6) * Math.PI * 2;
  return [
    meetingX + Math.cos(angle) * 3.2,
    floor * 8 + 0.12,
    meetingZ + Math.sin(angle) * 3.2,
  ];
}

export function AgentCharacters() {
  const agents = useAgents();

  const characters = useMemo(() => {
    const counters = new Map<string, number>();
    return agents.map((agent) => {
      const key = String(departmentIndex(agent.department));
      const index = counters.get(key) ?? 0;
      counters.set(key, index + 1);
      return { agent, position: getDeskPosition(agent, index) };
    });
  }, [agents]);

  return (
    <group>
      {characters.map(({ agent, position }) => (
        <AgentCharacter key={agent.id} agent={agent} deskPosition={position} />
      ))}
    </group>
  );
}

function AgentCharacter({ agent, deskPosition }: { agent: Agent; deskPosition: Vec3 }) {
  const root = useRef<any>(null);
  const setSelectedAgentId = useOfficeStore((state) => state.setSelectedAgentId);
  const selected = useOfficeStore((state) => state.selectedAgentId === agent.id);
  const torso = useRef<any>(null);
  const head = useRef<any>(null);
  const leftArm = useRef<any>(null);
  const rightArm = useRef<any>(null);
  const leftLeg = useRef<any>(null);
  const rightLeg = useRef<any>(null);
  const phase = useRef(hash(agent.id) % 100 / 10);

  const active = agent.state === 'active' || agent.state === 'tool_using';
  const collaborating = agent.state === 'collaborating';
  const seated = active || agent.state === 'waiting' || agent.state === 'available';
  const stateColor = STATE_COLORS[agent.state] ?? STATE_COLORS.unknown;
  const clothes = DEPARTMENT_COLORS[departmentIndex(agent.department)];
  const skin = SKIN_TONES[hash(agent.id) % SKIN_TONES.length];
  const target = collaborating ? getMeetingPosition(agent) : deskPosition;

  // Une mission nouvellement reçue déclenche un trajet depuis le point d'accueil vers le poste.
  useEffect(() => {
    if (agent.state === 'mission_received' && root.current) {
      const start = getMeetingPosition(agent);
      root.current.position.set(start[0], start[1], start[2]);
    }
  }, [agent.state, agent.department, agent]);

  useFrame((_, delta) => {
    if (!root.current) return;
    const p = root.current.position;
    const dx = target[0] - p.x;
    const dz = target[2] - p.z;
    const distance = Math.sqrt(dx * dx + dz * dz);
    const walking = distance > 0.18;

    if (walking) {
      const step = Math.min(1, delta * 2.4);
      p.x += dx * step;
      p.z += dz * step;
      const desiredRotation = Math.atan2(dx, dz);
      let angle = desiredRotation - root.current.rotation.y;
      angle = Math.atan2(Math.sin(angle), Math.cos(angle));
      root.current.rotation.y += angle * Math.min(1, delta * 7);
    } else if (!collaborating) {
      root.current.rotation.y += (Math.PI - root.current.rotation.y) * Math.min(1, delta * 3);
    }

    phase.current += delta * (walking ? 8.5 : active ? 5.5 : 1.7);
    const swing = walking ? Math.sin(phase.current) * 0.65 : 0;
    if (leftLeg.current) leftLeg.current.rotation.x = seated ? -1.05 : swing;
    if (rightLeg.current) rightLeg.current.rotation.x = seated ? -1.05 : -swing;
    if (leftArm.current) leftArm.current.rotation.x = walking ? -swing * 0.65 : active ? -0.92 + Math.sin(phase.current * 2) * 0.09 : -0.12;
    if (rightArm.current) rightArm.current.rotation.x = walking ? swing * 0.65 : active ? -0.92 + Math.sin(phase.current * 2 + 0.8) * 0.09 : -0.12;
    if (torso.current) {
      torso.current.position.y = seated ? 0.92 : 1.02;
      torso.current.rotation.x = walking ? Math.sin(phase.current) * 0.035 : active ? 0.025 : 0;
    }
    if (head.current) {
      head.current.rotation.y = collaborating ? Math.sin(phase.current * 0.45) * 0.28 : Math.sin(phase.current * 0.22) * 0.07;
      head.current.rotation.x = active ? Math.sin(phase.current * 0.7) * 0.035 : 0;
    }
    root.current.position.y = target[1] + (walking ? Math.abs(Math.sin(phase.current * 2)) * 0.055 : 0);
  });

  return (
    <group ref={root} position={deskPosition} onClick={(event) => { event.stopPropagation(); setSelectedAgentId(agent.id); }}>
      {/* Socle lumineux : couleur issue de l'état réel de la session. */}
      <mesh position={[0, 0.035, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={selected ? [0.62, 0.82, 48] : [0.48, 0.62, 40]} />
        <meshBasicMaterial color={selected ? '#ffffff' : stateColor} transparent opacity={selected ? 1 : 0.9} />
      </mesh>

      {/* Personnage stylisé articulé : tête, torse, bras et jambes animés séparément. */}
      <group>
        <mesh position={[0, 0.78, 0]} castShadow>
          <sphereGeometry args={[0.29, 20, 16]} />
          <meshStandardMaterial color={clothes} roughness={0.78} />
        </mesh>
        <group ref={torso} position={[0, 1.02, 0]}>
          <mesh position={[0, 0.04, 0]} castShadow>
            <capsuleGeometry args={[0.31, 0.52, 5, 12]} />
            <meshStandardMaterial color={clothes} roughness={0.72} />
          </mesh>
          <mesh position={[0, -0.26, 0.015]}>
            <boxGeometry args={[0.32, 0.18, 0.34]} />
            <meshStandardMaterial color="#202a3b" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.39, 0]} castShadow>
            <cylinderGeometry args={[0.13, 0.16, 0.18, 12]} />
            <meshStandardMaterial color={skin} />
          </mesh>
          <mesh position={[0, 0.25, 0.18]} rotation={[0.12, 0, 0]}>
            <coneGeometry args={[0.13, 0.2, 4]} />
            <meshStandardMaterial color="#f0f3f6" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.02, 0.19]} rotation={[Math.PI, 0, 0]}>
            <coneGeometry args={[0.065, 0.31, 4]} />
            <meshStandardMaterial color="#d6e0eb" roughness={0.7} />
          </mesh>
        </group>

        <group ref={head} position={[0, 1.73, 0]}>
          {/* Visage et coiffure : volumes séparés pour donner une silhouette plus humaine. */}
          <mesh castShadow>
            <sphereGeometry args={[0.29, 32, 24]} />
            <meshStandardMaterial color={skin} roughness={0.78} />
          </mesh>
          <mesh position={[0, 0.18, -0.025]} castShadow>
            <sphereGeometry args={[0.255, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color={hairColor(agent.id)} roughness={0.88} />
          </mesh>
          <mesh position={[-0.235, 0.055, -0.005]} castShadow>
            <sphereGeometry args={[0.085, 14, 12]} />
            <meshStandardMaterial color={hairColor(agent.id)} roughness={0.9} />
          </mesh>
          <mesh position={[0.235, 0.055, -0.005]} castShadow>
            <sphereGeometry args={[0.085, 14, 12]} />
            <meshStandardMaterial color={hairColor(agent.id)} roughness={0.9} />
          </mesh>
          {/* Oreilles, nez, yeux et bouche. */}
          {([-1, 1] as const).map((side) => (
            <group key={side}>
              <mesh position={[side * 0.285, -0.015, 0]} rotation={[0, 0, side * 0.12]}>
                <sphereGeometry args={[0.065, 12, 10]} />
                <meshStandardMaterial color={skin} roughness={0.85} />
              </mesh>
              <mesh position={[side * 0.105, 0.035, 0.255]}>
                <sphereGeometry args={[0.047, 14, 12]} />
                <meshStandardMaterial color="#f5f2e9" roughness={0.45} />
              </mesh>
              <mesh position={[side * 0.105, 0.035, 0.296]}>
                <sphereGeometry args={[0.021, 12, 10]} />
                <meshStandardMaterial color="#24212a" roughness={0.4} />
              </mesh>
              <mesh position={[side * 0.105, 0.092, 0.255]} rotation={[0, 0, side * -0.12]}>
                <boxGeometry args={[0.095, 0.018, 0.025]} />
                <meshStandardMaterial color={hairColor(agent.id)} />
              </mesh>
            </group>
          ))}
          <mesh position={[0, -0.045, 0.292]} rotation={[0.18, 0, 0]}>
            <sphereGeometry args={[0.045, 12, 10]} />
            <meshStandardMaterial color={skin} roughness={0.85} />
          </mesh>
          <mesh position={[0, -0.145, 0.265]}>
            <boxGeometry args={[0.09, 0.012, 0.018]} />
            <meshStandardMaterial color="#70463e" roughness={0.8} />
          </mesh>
        </group>

        <group ref={leftArm} position={[-0.36, 1.34, 0]}>
          <mesh position={[0, -0.22, 0]} rotation={[0, 0, -0.12]} castShadow>
            <capsuleGeometry args={[0.105, 0.34, 4, 10]} />
            <meshStandardMaterial color={clothes} />
          </mesh>
          <mesh position={[0, -0.48, 0.02]} castShadow>
            <sphereGeometry args={[0.095, 12, 10]} />
            <meshStandardMaterial color={skin} />
          </mesh>
        </group>
        <group ref={rightArm} position={[0.36, 1.34, 0]}>
          <mesh position={[0, -0.22, 0]} rotation={[0, 0, 0.12]} castShadow>
            <capsuleGeometry args={[0.105, 0.34, 4, 10]} />
            <meshStandardMaterial color={clothes} />
          </mesh>
          <mesh position={[0, -0.48, 0.02]} castShadow>
            <sphereGeometry args={[0.095, 12, 10]} />
            <meshStandardMaterial color={skin} />
          </mesh>
        </group>

        <group ref={leftLeg} position={[-0.17, 0.72, 0]}>
          <mesh position={[0, -0.28, 0]} castShadow>
            <capsuleGeometry args={[0.13, 0.35, 4, 10]} />
            <meshStandardMaterial color="#263348" />
          </mesh>
          <mesh position={[0, -0.55, 0.08]} castShadow>
            <boxGeometry args={[0.22, 0.13, 0.38]} />
            <meshStandardMaterial color="#151c28" roughness={0.72} />
          </mesh>
          <mesh position={[0, -0.61, 0.13]} castShadow>
            <capsuleGeometry args={[0.11, 0.2, 4, 10]} />
            <meshStandardMaterial color="#0d1420" roughness={0.62} />
          </mesh>
        </group>
        <group ref={rightLeg} position={[0.17, 0.72, 0]}>
          <mesh position={[0, -0.28, 0]} castShadow>
            <capsuleGeometry args={[0.13, 0.35, 4, 10]} />
            <meshStandardMaterial color="#263348" />
          </mesh>
          <mesh position={[0, -0.55, 0.08]} castShadow>
            <boxGeometry args={[0.22, 0.13, 0.38]} />
            <meshStandardMaterial color="#151c28" roughness={0.72} />
          </mesh>
          <mesh position={[0, -0.61, 0.13]} castShadow>
            <capsuleGeometry args={[0.11, 0.2, 4, 10]} />
            <meshStandardMaterial color="#0d1420" roughness={0.62} />
          </mesh>
        </group>
      </group>

      {/* Nom et état lisibles sans dépendre d'une texture de texte. */}
      <Html position={[0, 2.25, 0]} center distanceFactor={12} style={{ pointerEvents: 'none' }}>
        <div style={{
          minWidth: 92, padding: '4px 8px', borderRadius: 7,
          background: 'rgba(12,18,29,.88)', border: `1px solid ${stateColor}`,
          color: '#f7fafc', font: '600 11px/1.3 system-ui', textAlign: 'center',
          whiteSpace: 'nowrap', boxShadow: '0 3px 12px rgba(0,0,0,.28)',
        }}>
          <div>{agent.displayName || agent.name}</div>
          <div style={{ color: stateColor, fontSize: 9, textTransform: 'uppercase' }}>
            {STATE_LABELS[agent.state] ?? 'État inconnu'}
          </div>
          {agent.lastTool && agent.state === 'tool_using' && (
            <div style={{ color: '#cbd5e1', fontSize: 9, maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {agent.lastTool}
            </div>
          )}
        </div>
      </Html>

      {collaborating && <CollaborationHalo color={stateColor} />}
    </group>
  );
}

function CollaborationHalo({ color }: { color: string }) {
  const ref = useRef<any>(null);
  useFrame((_, delta) => {
    if (ref.current) ref.current.rotation.y += delta * 0.8;
  });
  return (
    <group ref={ref} position={[0, 1.05, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.72, 0.025, 8, 48]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, Math.PI / 2]}>
        <torusGeometry args={[0.82, 0.018, 8, 48]} />
        <meshBasicMaterial color={color} transparent opacity={0.65} />
      </mesh>
    </group>
  );
}

function hash(value: string) {
  let result = 0;
  for (let i = 0; i < value.length; i++) result = (result * 31 + value.charCodeAt(i)) | 0;
  return Math.abs(result);
}

function hairColor(id: string) {
  return ['#171820', '#30231f', '#3b2a25', '#202b35'][hash(id) % 4];
}

const SKIN_TONES = ['#8b563e', '#a96d50', '#c18462', '#6f4435', '#d19a75'];
const STATE_LABELS: Record<string, string> = {
  available: 'Disponible',
  mission_received: 'Mission reçue',
  active: 'Au travail',
  tool_using: 'Utilise un outil',
  collaborating: 'En collaboration',
  waiting: 'En attente',
  error: 'Erreur',
  completed: 'Terminé',
  disconnected: 'Déconnecté',
  unknown: 'Non déterminé',
};
