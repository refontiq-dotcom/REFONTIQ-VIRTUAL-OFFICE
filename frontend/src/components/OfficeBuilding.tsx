import { useMemo } from 'react';
import { DoubleSide } from 'three';

const FLOOR_HEIGHT = 8;
const BUILDING_WIDTH = 60;
const BUILDING_DEPTH = 40;

const DEPARTMENTS = [
  { name: 'Direction générale', color: '#5477a8' },
  { name: 'Architecture & conception', color: '#7a68a8' },
  { name: 'Développement logiciel', color: '#367f91' },
  { name: 'Qualité & tests', color: '#4e9878' },
  { name: 'Sécurité & audit', color: '#b66a55' },
  { name: 'Recherche & documentation', color: '#a27a45' },
  { name: 'Design & UX', color: '#ad648c' },
  { name: 'Infrastructure & déploiement', color: '#558b9c' },
];

/** Bâtiment 3D à quatre niveaux, organisé en huit départements. */
export function OfficeBuilding() {
  const building = useMemo(() => createBuilding(), []);
  return <group>{building}</group>;
}

function createBuilding() {
  const meshes: any[] = [];

  meshes.push(
    <mesh key="ground" position={[0, -0.22, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[BUILDING_WIDTH + 24, BUILDING_DEPTH + 24]} />
      <meshStandardMaterial color="#101827" roughness={0.94} />
    </mesh>,
    <mesh key="plinth" position={[0, -0.42, 0]} receiveShadow>
      <boxGeometry args={[BUILDING_WIDTH + 2, 0.35, BUILDING_DEPTH + 2]} />
      <meshStandardMaterial color="#263448" metalness={0.25} roughness={0.7} />
    </mesh>
  );

  for (let floor = 0; floor < 4; floor++) {
    const y = floor * FLOOR_HEIGHT;
    meshes.push(
      <mesh key={`floor-${floor}`} position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[BUILDING_WIDTH, BUILDING_DEPTH]} />
        <meshStandardMaterial color={floor % 2 ? '#29364a' : '#303d50'} roughness={0.82} />
      </mesh>,
      <mesh key={`floor-edge-${floor}`} position={[0, y - 0.12, 0]}>
        <boxGeometry args={[BUILDING_WIDTH + 0.3, 0.22, BUILDING_DEPTH + 0.3]} />
        <meshStandardMaterial color="#172334" metalness={0.2} roughness={0.7} />
      </mesh>
    );

    // Murs périphériques vitrés : transparence contrôlée pour conserver la lecture des espaces.
    const glass = <meshPhysicalMaterial color="#7fa4c8" transparent opacity={0.12} roughness={0.18} metalness={0.12} side={DoubleSide} />;
    meshes.push(
      <mesh key={`north-wall-${floor}`} position={[0, y + FLOOR_HEIGHT / 2, -BUILDING_DEPTH / 2]}>
        <boxGeometry args={[BUILDING_WIDTH, FLOOR_HEIGHT, 0.28]} />{glass}
      </mesh>,
      <mesh key={`south-wall-${floor}`} position={[0, y + FLOOR_HEIGHT / 2, BUILDING_DEPTH / 2]}>
        <boxGeometry args={[BUILDING_WIDTH, FLOOR_HEIGHT, 0.28]} />{glass}
      </mesh>,
      <mesh key={`west-wall-${floor}`} position={[-BUILDING_WIDTH / 2, y + FLOOR_HEIGHT / 2, 0]}>
        <boxGeometry args={[0.28, FLOOR_HEIGHT, BUILDING_DEPTH]} />{glass}
      </mesh>,
      <mesh key={`east-wall-${floor}`} position={[BUILDING_WIDTH / 2, y + FLOOR_HEIGHT / 2, 0]}>
        <boxGeometry args={[0.28, FLOOR_HEIGHT, BUILDING_DEPTH]} />{glass}
      </mesh>
    );

    // Poteaux structurels et bandeaux lumineux.
    for (const x of [-29.5, 0, 29.5]) {
      for (const z of [-19.5, 19.5]) {
        meshes.push(
          <mesh key={`column-${floor}-${x}-${z}`} position={[x, y + FLOOR_HEIGHT / 2, z]} castShadow>
            <boxGeometry args={[0.48, FLOOR_HEIGHT, 0.48]} />
            <meshStandardMaterial color="#40516a" metalness={0.35} roughness={0.55} />
          </mesh>
        );
      }
    }

    // Deux départements par étage, séparés par une circulation centrale.
    for (let side = 0; side < 2; side++) {
      const deptIndex = floor * 2 + side;
      const dept = DEPARTMENTS[deptIndex];
      const xStart = side === 0 ? -30 : 0;
      const centerX = xStart + 15;

      meshes.push(
        <mesh key={`department-zone-${deptIndex}`} position={[centerX, y + 0.025, side === 0 ? -8 : 8]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[28.8, 22]} />
          <meshStandardMaterial color={dept.color} transparent opacity={0.13} roughness={0.9} />
        </mesh>,
        <mesh key={`department-header-${deptIndex}`} position={[centerX, y + 6.85, -19.72]}>
          <boxGeometry args={[27.5, 0.62, 0.18]} />
          <meshStandardMaterial color={dept.color} emissive={dept.color} emissiveIntensity={0.24} roughness={0.45} />
        </mesh>,
        <mesh key={`department-partition-${deptIndex}`} position={[side === 0 ? -0.12 : 0.12, y + 2.5, side === 0 ? -10 : 10]}>
          <boxGeometry args={[0.18, 5, 18]} />
          <meshStandardMaterial color="#53647a" transparent opacity={0.28} roughness={0.7} />
        </mesh>
      );

      // Six postes possibles par département. Les agents réels occupent les postes correspondants.
      for (let slot = 0; slot < 6; slot++) {
        const deskX = xStart + ((slot % 3) + 0.5) * 10;
        const deskZ = slot < 3 ? -8 : 8;
        meshes.push(
          <DeskStation key={`desk-${deptIndex}-${slot}`} x={deskX} y={y} z={deskZ} accent={dept.color} />
        );
      }

      // Plantes décoratives pour casser l'aspect répétitif des rangées.
      for (const [i, z] of [-15, 15].entries()) {
        meshes.push(<Plant key={`plant-${deptIndex}-${i}`} position={[centerX + (side === 0 ? -10 : 10), y, z]} />);
      }
    }

    // Couloir central et éclairage suspendu.
    meshes.push(
      <mesh key={`corridor-${floor}`} position={[0, y + 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[BUILDING_WIDTH - 2, 4.5]} />
        <meshStandardMaterial color="#46566c" roughness={0.72} />
      </mesh>,
      <mesh key={`ceiling-light-${floor}`} position={[0, y + 7.55, 0]}>
        <boxGeometry args={[45, 0.08, 0.3]} />
        <meshBasicMaterial color="#d9eaff" />
      </mesh>
    );
  }

  // Toit amovible visuellement : translucide pour garder la vue sur le dernier étage.
  meshes.push(
    <mesh key="roof" position={[0, 32.2, 0]}>
      <boxGeometry args={[BUILDING_WIDTH + 1, 0.35, BUILDING_DEPTH + 1]} />
      <meshStandardMaterial color="#23344a" metalness={0.3} roughness={0.5} transparent opacity={0.24} />
    </mesh>
  );

  return <group>{meshes}</group>;
}

function DeskStation({ x, y, z, accent }: { x: number; y: number; z: number; accent: string }) {
  return (
    <group position={[x, y, z]}>
      {/* Plateau et pieds du bureau. */}
      <mesh position={[0, 0.88, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.8, 0.16, 2.35]} />
        <meshStandardMaterial color="#65758b" roughness={0.52} metalness={0.12} />
      </mesh>
      {([-1.55, 1.55] as const).flatMap((px) =>
        ([-0.88, 0.88] as const).map((pz) => (
          <mesh key={`leg-${px}-${pz}`} position={[px, 0.43, pz]}>
            <boxGeometry args={[0.12, 0.86, 0.12]} />
            <meshStandardMaterial color="#34445a" metalness={0.25} roughness={0.6} />
          </mesh>
        ))
      )}

      {/* Écran, pied, clavier et souris. */}
      <mesh position={[0, 1.78, -0.76]} castShadow>
        <boxGeometry args={[2.45, 1.48, 0.13]} />
        <meshStandardMaterial color="#111b2a" metalness={0.25} roughness={0.3} />
      </mesh>
      <mesh position={[0, 1.78, -0.675]}>
        <planeGeometry args={[2.2, 1.22]} />
        <meshBasicMaterial color={accent} />
      </mesh>
      <mesh position={[0, 1.05, -0.74]}>
        <boxGeometry args={[0.16, 0.28, 0.18]} />
        <meshStandardMaterial color="#8292a8" metalness={0.45} />
      </mesh>
      <mesh position={[0, 0.99, 0.43]}>
        <boxGeometry args={[1.12, 0.045, 0.38]} />
        <meshStandardMaterial color="#1c293a" roughness={0.55} />
      </mesh>
      <mesh position={[1.05, 0.99, 0.42]}>
        <boxGeometry args={[0.22, 0.06, 0.34]} />
        <meshStandardMaterial color="#9aa8b8" roughness={0.45} />
      </mesh>

      {/* Chaise à roulettes, placée du côté utilisateur. */}
      <mesh position={[0, 0.52, 2.55]} castShadow>
        <boxGeometry args={[1.15, 0.18, 1.05]} />
        <meshStandardMaterial color="#26384d" roughness={0.7} />
      </mesh>
      <mesh position={[0, 1.12, 3.02]} castShadow>
        <boxGeometry args={[1.1, 1.1, 0.16]} />
        <meshStandardMaterial color="#344b65" roughness={0.72} />
      </mesh>
      <mesh position={[0, 0.15, 2.55]}>
        <cylinderGeometry args={[0.07, 0.07, 0.65, 10]} />
        <meshStandardMaterial color="#718096" metalness={0.5} />
      </mesh>
    </group>
  );
}

function Plant({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.38, 0.28, 0.6, 12]} />
        <meshStandardMaterial color="#8b674f" roughness={0.85} />
      </mesh>
      {[0, 1, 2, 3, 4].map((leaf) => (
        <mesh key={leaf} position={[Math.cos(leaf * 1.25) * 0.22, 1.02 + (leaf % 2) * 0.12, Math.sin(leaf * 1.25) * 0.22]} rotation={[0.25, leaf * 1.25, 0.45]}>
          <sphereGeometry args={[0.16, 10, 8]} />
          <meshStandardMaterial color="#4d9a78" roughness={0.9} />
        </mesh>
      ))}
      <mesh position={[0, 1.05, 0]}>
        <cylinderGeometry args={[0.07, 0.09, 0.8, 8]} />
        <meshStandardMaterial color="#427b5e" />
      </mesh>
    </group>
  );
}
