import { DoubleSide } from 'three';
import { useMemo, useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAgents } from '../store';

/** Personnages 3D représentant les agents, avec état visuel et animations */
export function AgentCharacters() {
  const agents = useAgents();

  // Regrouper par département pour positionner
  const characters = useMemo(() => {
    const byDept = new Map<string, typeof agents>();
    for (const a of agents) {
      const arr = byDept.get(a.department) || [];
      arr.push(a);
      byDept.set(a.department, arr);
    }
    return byDept;
  }, [agents]);

  const groups: any[] = [];
  let deptIndex = 0;
  for (const [, list] of characters) {
    const xBase = -25 + deptIndex * 15;
    list.forEach((agent, i) => {
      const x = xBase + (i % 3) * 4;
      const z = -10 + Math.floor(i / 3) * 4;
      const y = 0;
      groups.push(
        <AgentCharacter
          key={agent.id}
          agent={agent}
          position={[x, y, z]}
        />
      );
    });
    deptIndex++;
  }

  return <group>{groups}</group>;
}

interface AgentCharacterProps {
  agent: ReturnType<typeof useAgents>[0];
  position: [number, number, number];
}

function AgentCharacter({ agent, position }: AgentCharacterProps) {
  const stateColor = STATE_COLORS[agent.state] || '#888';
  const isActive = ['active', 'tool_using', 'collaborating'].includes(agent.state);
  const pulse = isActive ? 1 + Math.sin(Date.now() / 300) * 0.1 : 1;
  const groupRef = useRef<any>(null);
  const bobRef = useRef(0);

  // Animation de flottement quand actif
  useFrame((_, delta) => {
    if (isActive && groupRef.current) {
      bobRef.current += delta * 3;
      groupRef.current.position.y = Math.sin(bobRef.current) * 0.05;
    } else if (groupRef.current) {
      groupRef.current.position.y = 0;
    }
  });

  // Rotation pour faire face à la caméra en mode immersive (simplifié)
  useEffect(() => {
    if (groupRef.current) {
      groupRef.current.rotation.y = Math.random() * Math.PI * 2;
    }
  }, []);

  return (
    <group ref={groupRef} position={position} scale={pulse}>
      {/* Corps */}
      <mesh position={[0, 1.2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.5, 0.35, 2, 8]} />
        <meshStandardMaterial color="#2d2d4a" roughness={0.6} />
      </mesh>

      {/* Tête */}
      <mesh position={[0, 2.5, 0]} castShadow receiveShadow>
        <sphereGeometry args={[0.45, 16, 16]} />
        <meshStandardMaterial color="#e8c4a0" roughness={0.7} />
      </mesh>

      {/* Indicateur d'état (anneau lumineux sous le personnage) */}
      <mesh position={[0, 0.1, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.8, 0.8, 0.05, 32]} />
        <meshStandardMaterial
          color={stateColor}
          emissive={stateColor}
          emissiveIntensity={isActive ? 0.6 : 0.2}
          transparent
          opacity={0.8}
        />
      </mesh>

      {/* Badge d'outil au-dessus de la tête si en cours */}
      {agent.lastTool && agent.state === 'tool_using' && (
        <group position={[0, 3.3, 0]}>
          <mesh castShadow>
            <boxGeometry args={[1.2, 0.5, 0.2]} />
            <meshStandardMaterial color={stateColor} emissive={stateColor} emissiveIntensity={0.4} />
          </mesh>
        </group>
      )}

      {/* Particules d'activité pour collaboration */}
      {agent.state === 'collaborating' && (
        <ActivityParticles count={6} color={stateColor} />
      )}

      {/* Nom (plan de texte simplifié) */}
      <mesh position={[0, 3.6, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[3, 0.8]} />
        <meshStandardMaterial color="#0f0f1a" opacity={0.9} transparent side={DoubleSide} />
      </mesh>
    </group>
  );
}

/** Particules d'activité autour d'un agent en collaboration */
function ActivityParticles({ count, color }: { count: number; color: string }) {
  const particlesRef = useRef<any[]>([]);

  useFrame((_, delta) => {
    if (particlesRef.current.length === 0) return;
    particlesRef.current.forEach((p, i) => {
      p.angle += delta * (0.5 + i * 0.2);
      p.mesh.position.x = Math.cos(p.angle) * p.radius;
      p.mesh.position.z = Math.sin(p.angle) * p.radius;
      p.mesh.position.y = 1.5 + Math.sin(p.angle * 2) * 0.3;
    });
  });

  if (particlesRef.current.length === 0) {
    for (let i = 0; i < count; i++) {
      particlesRef.current.push({
        angle: (i / count) * Math.PI * 2,
        radius: 1.2 + Math.random() * 0.5,
        mesh: null as any,
      });
    }
  }

  return (
    <group>
      {particlesRef.current.map((p, i) => (
        <mesh key={i} ref={(el) => { if (el) p.mesh = el; }}>
          <sphereGeometry args={[0.1, 8, 8]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.8} transparent opacity={0.7} />
        </mesh>
      ))}
    </group>
  );
}

const STATE_COLORS: Record<string, string> = {
  available: '#06d6a0',
  mission_received: '#fcbf49',
  active: '#3d5a80',
  tool_using: '#f77f00',
  collaborating: '#2d6a4f',
  waiting: '#98c1d9',
  error: '#e63946',
  completed: '#1e3a5f',
  disconnected: '#666',
  unknown: '#888',
};