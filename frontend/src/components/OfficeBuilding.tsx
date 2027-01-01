import { useMemo } from 'react';
import { DoubleSide } from 'three';

const FLOOR_HEIGHT = 8;
const BUILDING_WIDTH = 60;
const BUILDING_DEPTH = 40;

// Export pour CameraController
export { FLOOR_HEIGHT, BUILDING_WIDTH, BUILDING_DEPTH };

const DEPARTMENTS = [
  { name: 'Direction générale', color: '#5477a8', accent: '#3d5a80' },
  { name: 'Architecture & conception', color: '#7a68a8', accent: '#5e4d8a' },
  { name: 'Développement logiciel', color: '#367f91', accent: '#2a5f6e' },
  { name: 'Qualité & tests', color: '#4e9878', accent: '#3d7a5e' },
  { name: 'Sécurité & audit', color: '#b66a55', accent: '#8b4f40' },
  { name: 'Recherche & documentation', color: '#a27a45', accent: '#7a5e35' },
  { name: 'Design & UX', color: '#ad648c', accent: '#824d6b' },
  { name: 'Infrastructure & déploiement', color: '#558b9c', accent: '#406b78' },
];

/** Bâtiment 3D à quatre niveaux, organisé en huit départements. */
export function OfficeBuilding() {
  const building = useMemo(() => createBuilding(), []);
  return <group>{building}</group>;
}

function createBuilding() {
  const meshes: any[] = [];

  // ========================
  // SOL ET SOUS-SOL
  // ========================
  meshes.push(
    // Sol extérieur (parking / pelouse)
    <mesh key="ground-ext" position={[0, -0.5, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[BUILDING_WIDTH + 60, BUILDING_DEPTH + 60]} />
      <meshStandardMaterial color="#0d1b2a" roughness={0.95} />
    </mesh>,

    // Dalle de fondation
    <mesh key="foundation" position={[0, -0.45, 0]} receiveShadow>
      <boxGeometry args={[BUILDING_WIDTH + 4, 0.5, BUILDING_DEPTH + 4]} />
      <meshStandardMaterial color="#1a2a3a" metalness={0.1} roughness={0.8} />
    </mesh>,

    // Socle surélevé (plinth)
    <mesh key="plinth" position={[0, -0.2, 0]} receiveShadow>
      <boxGeometry args={[BUILDING_WIDTH + 2, 0.4, BUILDING_DEPTH + 2]} />
      <meshStandardMaterial color="#1e2d3d" metalness={0.2} roughness={0.6} />
    </mesh>,

    // Entrée principale (marche + auvent)
    <group key="entrance" position={[0, -0.1, BUILDING_DEPTH / 2 + 1.2]}>
      <mesh position={[0, 0.15, -1.5]} receiveShadow>
        <boxGeometry args={[8, 0.3, 3]} />
        <meshStandardMaterial color="#2a3d4f" roughness={0.7} />
      </mesh>
      <mesh position={[0, 1.1, -2.8]} castShadow receiveShadow>
        <boxGeometry args={[10, 0.15, 5.5]} />
        <meshStandardMaterial color="#233448" metalness={0.3} roughness={0.5} />
      </mesh>
      <mesh position={[0, 1.5, -2.8]} castShadow>
        <boxGeometry args={[10, 0.8, 0.1]} />
        <meshStandardMaterial color="#3a4d5e" metalness={0.4} roughness={0.4} />
      </mesh>
      {/* Poteaux d'entrée */}
      {[-4, 4].map((x) => (
        <mesh key={`ent-col-${x}`} position={[x, 0.75, -2.8]} castShadow>
          <cylinderGeometry args={[0.15, 0.15, 3, 12]} />
          <meshStandardMaterial color="#3a4d5e" metalness={0.3} roughness={0.5} />
        </mesh>
      ))}
      {/* Tapis d'entrée */}
      <mesh position={[0, 0.01, -1.5]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[6, 2.5]} />
        <meshStandardMaterial color="#1a1a2e" roughness={0.9} />
      </mesh>
    </group>
  );

  // ========================
  // ÉTAGES (0 à 3)
  // ========================
  for (let floor = 0; floor < 4; floor++) {
    const y = floor * FLOOR_HEIGHT;

    // --- Dalle de plancher ---
    meshes.push(
      <mesh key={`floor-slab-${floor}`} position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[BUILDING_WIDTH, BUILDING_DEPTH]} />
        <meshStandardMaterial color={floor % 2 ? '#253245' : '#2c3a4e'} roughness={0.85} />
      </mesh>,

      // Bordure de dalle (façade)
      <mesh key={`floor-edge-${floor}`} position={[0, y - 0.1, 0]}>
        <boxGeometry args={[BUILDING_WIDTH + 0.4, 0.2, BUILDING_DEPTH + 0.4]} />
        <meshStandardMaterial color="#142030" metalness={0.15} roughness={0.7} />
      </mesh>,

      // Plafond (suspendu avec dalles)
      <group key={`ceiling-${floor}`} position={[0, y + FLOOR_HEIGHT - 0.02, 0]}>
        {Array.from({ length: Math.floor(BUILDING_WIDTH / 3) }, (_, i) =>
          Array.from({ length: Math.floor(BUILDING_DEPTH / 3) }, (_, j) => (
            <mesh key={`ceiling-tile-${floor}-${i}-${j}`} position={[(i - Math.floor(BUILDING_WIDTH / 3) / 2 + 0.5) * 3, 0, (j - Math.floor(BUILDING_DEPTH / 3) / 2 + 0.5) * 3]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[2.8, 2.8]} />
              <meshStandardMaterial color="#1e2a3a" roughness={0.9} />
            </mesh>
          ))
        )}
      </group>
    );

    // --- MURS PERIPHERIQUES (vitrés avec montants) ---
    const glassMat = <meshPhysicalMaterial
      color="#8ab4d8"
      transparent
      opacity={0.1}
      roughness={0.15}
      metalness={0.1}
      side={DoubleSide}
      transmission={0.9}
      thickness={0.5}
      ior={1.5}
    />;

    const mullionMat = <meshStandardMaterial color="#2a3d4f" metalness={0.3} roughness={0.4} />;

    // Mur Nord
    meshes.push(
      <group key={`north-wall-${floor}`} position={[0, y + FLOOR_HEIGHT / 2, -BUILDING_DEPTH / 2]}>
        <mesh>
          <boxGeometry args={[BUILDING_WIDTH, FLOOR_HEIGHT, 0.25]} />
          {glassMat}
        </mesh>
        {/* Montants verticaux */}
        {Array.from({ length: 11 }, (_, i) => (
          <mesh key={`n-mullion-${floor}-${i}`} position={[-27.5 + i * 5.5, 0, 0.13]}>
            <boxGeometry args={[0.12, FLOOR_HEIGHT, 0.28]} />
            {mullionMat}
          </mesh>
        ))}
        {/* Linteau */}
        <mesh position={[0, FLOOR_HEIGHT / 2 - 0.1, 0.13]}>
          <boxGeometry args={[BUILDING_WIDTH, 0.2, 0.28]} />
          {mullionMat}
        </mesh>
        {/* Seuil */}
        <mesh position={[0, -FLOOR_HEIGHT / 2 + 0.1, 0.13]}>
          <boxGeometry args={[BUILDING_WIDTH, 0.2, 0.28]} />
          {mullionMat}
        </mesh>
      </group>
    );

    // Mur Sud
    meshes.push(
      <group key={`south-wall-${floor}`} position={[0, y + FLOOR_HEIGHT / 2, BUILDING_DEPTH / 2]}>
        <mesh>
          <boxGeometry args={[BUILDING_WIDTH, FLOOR_HEIGHT, 0.25]} />
          {glassMat}
        </mesh>
        {Array.from({ length: 11 }, (_, i) => (
          <mesh key={`s-mullion-${floor}-${i}`} position={[-27.5 + i * 5.5, 0, -0.13]}>
            <boxGeometry args={[0.12, FLOOR_HEIGHT, 0.28]} />
            {mullionMat}
          </mesh>
        ))}
        <mesh position={[0, FLOOR_HEIGHT / 2 - 0.1, -0.13]}>
          <boxGeometry args={[BUILDING_WIDTH, 0.2, 0.28]} />
          {mullionMat}
        </mesh>
        <mesh position={[0, -FLOOR_HEIGHT / 2 + 0.1, -0.13]}>
          <boxGeometry args={[BUILDING_WIDTH, 0.2, 0.28]} />
          {mullionMat}
        </mesh>
      </group>
    );

    // Mur Ouest (avec entrée au RDC)
    if (floor === 0) {
      // Partie gauche de l'entrée
      meshes.push(
        <group key={`west-wall-${floor}-left`} position={[-BUILDING_WIDTH / 2, y + FLOOR_HEIGHT / 2, -8]}>
          <mesh>
            <boxGeometry args={[0.25, FLOOR_HEIGHT, 16]} />
            {glassMat}
          </mesh>
          {Array.from({ length: 3 }, (_, i) => (
            <mesh key={`w-mullion-${floor}-left-${i}`} position={[-0.13, -FLOOR_HEIGHT / 2 + 2.5 + i * 2.5, 0]}>
              <boxGeometry args={[0.28, 2, 0.12]} />
              {mullionMat}
            </mesh>
          ))}
        </group>
      );
      // Partie droite de l'entrée
      meshes.push(
        <group key={`west-wall-${floor}-right`} position={[-BUILDING_WIDTH / 2, y + FLOOR_HEIGHT / 2, 8]}>
          <mesh>
            <boxGeometry args={[0.25, FLOOR_HEIGHT, 16]} />
            {glassMat}
          </mesh>
          {Array.from({ length: 3 }, (_, i) => (
            <mesh key={`w-mullion-${floor}-right-${i}`} position={[-0.13, -FLOOR_HEIGHT / 2 + 2.5 + i * 2.5, 0]}>
              <boxGeometry args={[0.28, 2, 0.12]} />
              {mullionMat}
            </mesh>
          ))}
        </group>
      );
      // Au-dessus de l'entrée
      meshes.push(
        <group key={`west-wall-${floor}-top`} position={[-BUILDING_WIDTH / 2, y + FLOOR_HEIGHT / 2, 0]}>
          <mesh position={[0, 2.5, 0]}>
            <boxGeometry args={[0.25, 3, 16]} />
            {glassMat}
          </mesh>
        </group>
      );
    } else {
      meshes.push(
        <group key={`west-wall-${floor}`} position={[-BUILDING_WIDTH / 2, y + FLOOR_HEIGHT / 2, 0]}>
          <mesh>
            <boxGeometry args={[0.25, FLOOR_HEIGHT, BUILDING_DEPTH]} />
            {glassMat}
          </mesh>
          {Array.from({ length: 7 }, (_, i) => (
            <mesh key={`w-mullion-${floor}-${i}`} position={[-0.13, -FLOOR_HEIGHT / 2 + 1.5 + i * 5.5, 0]}>
              <boxGeometry args={[0.28, 5, 0.12]} />
              {mullionMat}
            </mesh>
          ))}
        </group>
      );
    }

    // Mur Est
    meshes.push(
      <group key={`east-wall-${floor}`} position={[BUILDING_WIDTH / 2, y + FLOOR_HEIGHT / 2, 0]}>
        <mesh>
          <boxGeometry args={[0.25, FLOOR_HEIGHT, BUILDING_DEPTH]} />
          {glassMat}
        </mesh>
        {Array.from({ length: 7 }, (_, i) => (
          <mesh key={`e-mullion-${floor}-${i}`} position={[0.13, -FLOOR_HEIGHT / 2 + 1.5 + i * 5.5, 0]}>
            <boxGeometry args={[0.28, 5, 0.12]} />
            {mullionMat}
          </mesh>
        ))}
      </group>
    );

    // --- POTEAUX STRUCTURELS (intérieurs) ---
    for (const x of [-29.5, 0, 29.5]) {
      for (const z of [-19.5, 19.5]) {
        meshes.push(
          <group key={`column-${floor}-${x}-${z}`} position={[x, y + FLOOR_HEIGHT / 2, z]}>
            {/* Poteau principal */}
            <mesh castShadow>
              <cylinderGeometry args={[0.35, 0.35, FLOOR_HEIGHT, 16]} />
              <meshStandardMaterial color="#3a4d5e" metalness={0.3} roughness={0.5} />
            </mesh>
            {/* Chapiteau */}
            <mesh position={[0, FLOOR_HEIGHT / 2 - 0.2, 0]} castShadow>
              <cylinderGeometry args={[0.45, 0.38, 0.4, 16]} />
              <meshStandardMaterial color="#40556a" metalness={0.35} roughness={0.45} />
            </mesh>
            {/* Base */}
            <mesh position={[0, -FLOOR_HEIGHT / 2 + 0.2, 0]} receiveShadow>
              <cylinderGeometry args={[0.45, 0.38, 0.4, 16]} />
              <meshStandardMaterial color="#35485c" metalness={0.3} roughness={0.5} />
            </mesh>
          </group>
        );
      }
    }

    // --- ESCALIERS / ASCENSEURS (noyau central) ---
    meshes.push(
      <group key={`core-${floor}`} position={[0, y + FLOOR_HEIGHT / 2, 0]}>
        {/* Puits d'ascenseur (verre fumé) */}
        <mesh position={[-4, 0, -3]}>
          <boxGeometry args={[3, FLOOR_HEIGHT - 0.4, 3]} />
          <meshPhysicalMaterial color="#1a2a3a" transparent opacity={0.3} roughness={0.2} metalness={0.2} transmission={0.7} thickness={1} side={DoubleSide} />
        </mesh>
        {/* Cage d'escalier */}
        <mesh position={[4, 0, -3]}>
          <boxGeometry args={[3, FLOOR_HEIGHT - 0.4, 3]} />
          <meshStandardMaterial color="#2a3a4a" roughness={0.7} />
        </mesh>
        {/* Portes d'ascenseur (étage) */}
        <mesh position={[-4, 0, -4.5]} castShadow>
          <boxGeometry args={[2.5, 2.1, 0.1]} />
          <meshStandardMaterial color="#3a4d5e" metalness={0.4} roughness={0.3} />
        </mesh>
        <mesh position={[-4, 0, -1.5]} castShadow>
          <boxGeometry args={[2.5, 2.1, 0.1]} />
          <meshStandardMaterial color="#3a4d5e" metalness={0.4} roughness={0.3} />
        </mesh>
        {/* Appel d'ascenseur (bouton lumineux) */}
        <mesh position={[-5.6, 1, -3]}>
          <boxGeometry args={[0.1, 0.4, 0.4]} />
          <meshBasicMaterial color="#00d4aa" />
        </mesh>
        {/* Numéro d'étage */}
        <mesh position={[-5.6, -1, -3]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[1, 0.5]} />
          <meshBasicMaterial color="#88aacc" transparent opacity={0.8} side={DoubleSide} />
        </mesh>
      </group>
    );

    // --- ZONES DEPARTEMENTALES (2 par étage) ---
    for (let side = 0; side < 2; side++) {
      const deptIndex = floor * 2 + side;
      const dept = DEPARTMENTS[deptIndex];
      const xStart = side === 0 ? -30 : 0;
      const centerX = xStart + 15;

      // Zone de moquette / revêtement de sol
      meshes.push(
        <mesh key={`dept-floor-${deptIndex}`} position={[centerX, y + 0.02, side === 0 ? -8 : 8]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[29, 22.5]} />
          <meshStandardMaterial color={dept.color} transparent opacity={0.08} roughness={0.95} />
        </mesh>
      );

      // Bandeau identifiant département (lumineux)
      meshes.push(
        <mesh key={`dept-header-${deptIndex}`} position={[centerX, y + 7.2, -19.7]}>
          <boxGeometry args={[28, 0.5, 0.15]} />
          <meshStandardMaterial color={dept.color} emissive={dept.color} emissiveIntensity={0.3} roughness={0.4} />
        </mesh>
      );

      // Cloison vitrée centrale (séparation open-space / couloir)
      meshes.push(
        <mesh key={`dept-partition-${deptIndex}`} position={[side === 0 ? -0.15 : 0.15, y + 3.5, side === 0 ? -10 : 10]}>
          <boxGeometry args={[0.15, 6.5, 19]} />
          <meshPhysicalMaterial color="#5a7a9a" transparent opacity={0.2} roughness={0.2} metalness={0.1} transmission={0.8} thickness={0.5} side={DoubleSide} />
        </mesh>
      );

      // --- POSTES DE TRAVAIL (6 par département) ---
      for (let slot = 0; slot < 6; slot++) {
        const deskX = xStart + ((slot % 3) + 0.5) * 10;
        const deskZ = slot < 3 ? -8 : 8;
        meshes.push(
          <DeskStation key={`desk-${deptIndex}-${slot}`} x={deskX} y={y} z={deskZ} accent={dept.accent} deptColor={dept.color} />
        );
      }

      // --- SALLES DE REUNION (1 par département) ---
      const meetingX = xStart + 22;
      const meetingZ = side === 0 ? -16 : 16;
      meshes.push(
        <MeetingRoom key={`meeting-${deptIndex}`} x={meetingX} y={y} z={meetingZ} color={dept.color} />
      );

      // --- ESPACES DETENTE / COLLABORATION ---
      // Zone café / informal
      if (side === 0 && floor % 2 === 0) {
        meshes.push(
          <BreakArea key={`break-${deptIndex}`} x={xStart + 5} y={y} z={-16} color={dept.color} />
        );
      }
      if (side === 1 && floor % 2 === 1) {
        meshes.push(
          <BreakArea key={`break-${deptIndex}`} x={xStart + 25} y={y} z={16} color={dept.color} />
        );
      }

      // Plantes décoratives
      for (const [i, z] of [-15, 15].entries()) {
        meshes.push(<Plant key={`plant-${deptIndex}-${i}`} position={[centerX + (side === 0 ? -10 : 10), y, z]} />);
      }
    }

    // --- COULOIR CENTRAL ---
    meshes.push(
      <mesh key={`corridor-${floor}`} position={[0, y + 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[BUILDING_WIDTH - 2, 5]} />
        <meshStandardMaterial color="#3a4a5a" roughness={0.75} />
      </mesh>
    );

    {/* Bandeau lumineux suspendu (éclairage linéaire) */}
    meshes.push(
      <group key={`ceiling-lights-${floor}`} position={[0, y + FLOOR_HEIGHT - 0.3, 0]}>
        {[-20, -10, 0, 10, 20].map((x) => (
          <mesh key={`light-${floor}-${x}`} position={[x, 0, 0]} castShadow>
            <boxGeometry args={[8, 0.06, 0.25]} />
            <meshStandardMaterial color="#e8f0ff" emissive="#e8f0ff" emissiveIntensity={0.8} roughness={0.1} />
          </mesh>
        ))}
      </group>
    );

    {/* Spots directionnels */}
    meshes.push(
      <group key={`spots-${floor}`} position={[0, y + FLOOR_HEIGHT - 0.5, 0]}>
        {[-25, -15, -5, 5, 15, 25].map((x) =>
          [-2, 2].map((z) => (
            <mesh key={`spot-${floor}-${x}-${z}`} position={[x, 0, z]} castShadow>
              <coneGeometry args={[0.15, 0.4, 16]} />
              <meshStandardMaterial color="#fff8e8" emissive="#fff8e8" emissiveIntensity={0.5} roughness={0.2} />
            </mesh>
          ))
        )}
      </group>
    );
  }

  // ========================
  // TOIT
  // ========================
  meshes.push(
    <group key="roof">
      // Dalle de toit
      <mesh position={[0, 32.2, 0]} castShadow receiveShadow>
        <boxGeometry args={[BUILDING_WIDTH + 2, 0.4, BUILDING_DEPTH + 2]} />
        <meshStandardMaterial color="#1a2a3a" metalness={0.2} roughness={0.6} />
      </mesh>,

      // Acrotère (garde-corps)
      <group position={[0, 32.5, 0]}>
        {[
          { pos: [0, 0.6, -(BUILDING_DEPTH + 2) / 2] as [number, number, number], scale: [BUILDING_WIDTH + 2, 1.2, 0.15] as [number, number, number] },
          { pos: [0, 0.6, (BUILDING_DEPTH + 2) / 2] as [number, number, number], scale: [BUILDING_WIDTH + 2, 1.2, 0.15] as [number, number, number] },
          { pos: [-(BUILDING_WIDTH + 2) / 2, 0.6, 0] as [number, number, number], scale: [0.15, 1.2, BUILDING_DEPTH + 2] as [number, number, number] },
          { pos: [(BUILDING_WIDTH + 2) / 2, 0.6, 0] as [number, number, number], scale: [0.15, 1.2, BUILDING_DEPTH + 2] as [number, number, number] },
        ].map((w, i) => (
          <mesh key={`parapet-${i}`} position={w.pos} castShadow>
            <boxGeometry args={w.scale} />
            <meshStandardMaterial color="#2a3d4f" metalness={0.3} roughness={0.5} />
          </mesh>
        ))}

        {/* Poteaux d'acrotère */}
        {[-1, 1].flatMap((sx) =>
          [-1, 1].map((sz) => (
            <mesh key={`parapet-col-${sx}-${sz}`} position={[sx * (BUILDING_WIDTH + 2) / 2, 0.6, sz * (BUILDING_DEPTH + 2) / 2]} castShadow>
              <cylinderGeometry args={[0.12, 0.12, 1.2, 12]} />
              <meshStandardMaterial color="#3a4d5e" metalness={0.3} roughness={0.5} />
            </mesh>
          ))
        )}
      </group>,

      // Unités CVC / technique
      <group position={[0, 33.2, 0]}>
        {[
          [-18, -14], [18, -14], [-18, 14], [18, 14],
          [0, -18], [0, 18]
        ].map(([x, z], i) => (
          <group key={`hvac-${i}`} position={[x, 0, z]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[4, 1.5, 4]} />
              <meshStandardMaterial color="#3a4d5e" roughness={0.7} />
            </mesh>
            <mesh position={[0, 1, 0]} castShadow>
              <boxGeometry args={[3.5, 0.8, 3.5]} />
              <meshStandardMaterial color="#2a3d4f" metalness={0.2} roughness={0.6} />
            </mesh>
            {/* Grilles de ventilation */}
            {[-1, 1].map((s) => (
              <mesh key={`hvac-vent-${i}-${s}`} position={[s * 1.5, 1, 0]}>
                <boxGeometry args={[0.1, 0.6, 2.5]} />
                <meshStandardMaterial color="#4a5d6e" roughness={0.5} />
              </mesh>
            ))}
          </group>
        ))}
      </group>,

      // Panneaux solaires (optionnel, esthétique)
      <group position={[0, 32.6, 0]}>
        {Array.from({ length: 3 }, (_, i) => (
          <mesh key={`solar-${i}`} position={[-10 + i * 10, 0.1, 0]} rotation={[-Math.PI / 6, 0, 0]}>
            <boxGeometry args={[8, 0.05, 20]} />
            <meshStandardMaterial color="#0a1a2a" metalness={0.8} roughness={0.1} />
          </mesh>
        ))}
      </group>,

      // Accès toit (trappe + échelle)
      <group position={[25, 32.7, 15]}>
        <mesh position={[0, 0.15, 0]} castShadow>
          <boxGeometry args={[1.5, 0.3, 1.5]} />
          <meshStandardMaterial color="#3a4d5e" metalness={0.3} roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.6, 0.7]} castShadow>
          <boxGeometry args={[0.8, 1, 0.1]} />
          <meshStandardMaterial color="#4a5d6e" roughness={0.5} />
        </mesh>
      </group>
    </group>
  );

  // ========================
  // ÉCLAIRAGE INTÉRIEUR (pour mode immersif)
  // ========================
  for (let floor = 0; floor < 4; floor++) {
    const y = floor * FLOOR_HEIGHT;

    // Lumière ambiante par étage (hémisphère)
    meshes.push(
      <hemisphereLight key={`hemi-${floor}`} position={[0, y + FLOOR_HEIGHT - 0.5, 0]} intensity={0.3} groundColor="#1a1a2e" color="#3a4a5a" />
    );

    // Spots directionnels pour les zones de travail (rotation au lieu de target)
    const spotNodes = [-20, -10, 0, 10, 20].flatMap((x) =>
      [-2, 2].map((z) => (
        <spotLight
          key={`spot-${floor}-${x}-${z}`}
          position={[x, y + FLOOR_HEIGHT - 0.3, z]}
          rotation={[-Math.PI / 2, 0, 0]}
          angle={Math.PI / 4}
          penumbra={0.5}
          decay={2}
          distance={15}
          intensity={1.2}
          color="#fff8e8"
          castShadow
        />
      ))
    ) as React.ReactNode[];
    meshes.push(<group key={`spots-${floor}`}>{spotNodes}</group>);
  }

  // ========================
  // AMÉNAGEMENTS EXTÉRIEURS
  // ========================
  meshes.push(
    <group key="landscaping">
      {/* Jardinières entrée */}
      {[
        [-12, BUILDING_DEPTH / 2 + 3], [12, BUILDING_DEPTH / 2 + 3],
        [-12, BUILDING_DEPTH / 2 + 8], [12, BUILDING_DEPTH / 2 + 8],
        [-(BUILDING_WIDTH / 2 + 3), -12], [BUILDING_WIDTH / 2 + 3, -12],
        [-(BUILDING_WIDTH / 2 + 3), 12], [BUILDING_WIDTH / 2 + 3, 12],
      ].map(([x, z], i) => (
        <group key={`planter-${i}`} position={[x, -0.2, z]}>
          <mesh position={[0, 0.4, 0]} castShadow receiveShadow>
            <boxGeometry args={[2.5, 0.8, 2.5]} />
            <meshStandardMaterial color="#2a3d4f" roughness={0.7} />
          </mesh>
          <Plant position={[0, 0.8, 0]} scale={1.5} />
        </group>
      ))}

      {/* Bornes d'éclairage extérieur */}
      {[
        [-20, BUILDING_DEPTH / 2 + 5], [20, BUILDING_DEPTH / 2 + 5],
        [-(BUILDING_WIDTH / 2 + 5), -15], [BUILDING_WIDTH / 2 + 5, -15],
        [-(BUILDING_WIDTH / 2 + 5), 15], [BUILDING_WIDTH / 2 + 5, 15],
      ].map(([x, z], i) => (
        <group key={`bollard-${i}`} position={[x, 0, z]}>
          <mesh position={[0, 1.5, 0]} castShadow>
            <cylinderGeometry args={[0.1, 0.1, 3, 12]} />
            <meshStandardMaterial color="#3a4d5e" metalness={0.3} roughness={0.5} />
          </mesh>
          <mesh position={[0, 3.1, 0]} castShadow>
            <sphereGeometry args={[0.25, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color="#fff8e8" emissive="#fff8e8" emissiveIntensity={1.2} roughness={0.1} />
          </mesh>
        </group>
      ))}

      {/* Piste cyclable / marquage au sol */}
      <mesh position={[0, -0.01, BUILDING_DEPTH / 2 + 12]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[BUILDING_WIDTH + 20, 2]} />
        <meshStandardMaterial color="#2a3d4f" transparent opacity={0.5} roughness={0.9} />
      </mesh>
    </group>
  );

  return <group>{meshes}</group>;
}

// ============================================================
// COMPOSANTS RÉUTILISABLES
// ============================================================

function DeskStation({ x, y, z, accent, deptColor }: { x: number; y: number; z: number; accent: string; deptColor: string }) {
  const deskHeight = 0.88;
  const screenHeight = 1.78;

  return (
    <group position={[x, y, z]}>
      {/* Plateau de bureau avec goulotte câbles */}
      <group>
        <mesh position={[0, deskHeight, 0]} castShadow receiveShadow>
          <boxGeometry args={[3.8, 0.16, 2.35]} />
          <meshStandardMaterial color="#5a6a7e" roughness={0.5} metalness={0.1} />
        </mesh>
        {/* Chant avant (arrondi) */}
        <mesh position={[0, deskHeight - 0.08, 1.18]} castShadow>
          <cylinderGeometry args={[0.08, 0.08, 3.8, 16, 1, true, 0, Math.PI]} />
          <meshStandardMaterial color="#4a5a6e" roughness={0.55} metalness={0.1} />
        </mesh>
        {/* Goulotte technique arrière */}
        <mesh position={[0, deskHeight + 0.02, -1.1]} castShadow>
          <boxGeometry args={[3.5, 0.12, 0.25]} />
          <meshStandardMaterial color="#3a4a5a" roughness={0.6} />
        </mesh>
      </group>

      {/* Pieds (design en U inversé) */}
      {([-1.55, 1.55] as const).flatMap((px) =>
        ([-0.88, 0.88] as const).map((pz) => (
          <group key={`leg-${px}-${pz}`} position={[px, 0, pz]}>
            <mesh position={[0, 0.43, 0]} castShadow>
              <boxGeometry args={[0.12, 0.86, 0.12]} />
              <meshStandardMaterial color="#2a3a4a" metalness={0.25} roughness={0.6} />
            </mesh>
            {/* Pied réglable (base) */}
            <mesh position={[0, 0.01, 0]} castShadow>
              <cylinderGeometry args={[0.15, 0.12, 0.03, 16]} />
              <meshStandardMaterial color="#4a5a6a" metalness={0.5} roughness={0.4} />
            </mesh>
          </group>
        ))
      )}

      {/* ÉCRAN ULTRAWIDE INCURVÉ */}
      <group position={[0, screenHeight, -0.76]}>
        {/* Bras d'écran (articulé) */}
        <mesh position={[0, -0.4, -0.15]} castShadow>
          <cylinderGeometry args={[0.06, 0.08, 0.5, 12]} />
          <meshStandardMaterial color="#3a4a5a" metalness={0.4} roughness={0.3} />
        </mesh>
        <mesh position={[0, -0.1, -0.15]} castShadow>
          <boxGeometry args={[0.08, 0.2, 0.08]} />
          <meshStandardMaterial color="#3a4a5a" metalness={0.4} roughness={0.3} />
        </mesh>

        {/* Écran incurvé */}
        <mesh position={[0, 0, 0]} castShadow>
          <boxGeometry args={[2.8, 1.6, 0.15]} />
          <meshStandardMaterial color="#0a121a" metalness={0.2} roughness={0.2} />
        </mesh>

        {/* Zone d'affichage (légèrement incurvée visuellement) */}
        <mesh position={[0, 0, 0.09]}>
          <planeGeometry args={[2.55, 1.35]} />
          <meshBasicMaterial color={accent} />
        </mesh>

        {/* Barre de statut LED (bas d'écran) */}
        <mesh position={[0, -0.72, 0.1]}>
          <boxGeometry args={[2.6, 0.04, 0.02]} />
          <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.5} />
        </mesh>

        {/* Webcam */}
        <mesh position={[0, 0.73, 0.1]}>
          <cylinderGeometry args={[0.03, 0.03, 0.04, 12]} />
          <meshStandardMaterial color="#1a1a1a" metalness={0.5} roughness={0.2} />
        </mesh>
      </group>

      {/* SUPPORT D'ÉCRAN SECONDAIRE (portrait) */}
      <mesh position={[-1.6, screenHeight - 0.1, -0.76]} castShadow>
        <boxGeometry args={[0.8, 1.2, 0.1]} />
        <meshStandardMaterial color="#0a121a" metalness={0.2} roughness={0.2} />
      </mesh>
      <mesh position={[-1.6, screenHeight - 0.1, -0.7]}>
        <planeGeometry args={[0.7, 1.1]} />
        <meshBasicMaterial color={deptColor} transparent opacity={0.6} />
      </mesh>

      {/* CLavier & SOURIS */}
      <mesh position={[0, deskHeight + 0.11, 0.45]} castShadow>
        <boxGeometry args={[1.2, 0.045, 0.4]} />
        <meshStandardMaterial color="#1a222e" roughness={0.55} />
      </mesh>
      <mesh position={[1.05, deskHeight + 0.14, 0.45]} castShadow>
        <boxGeometry args={[0.25, 0.07, 0.35]} />
        <meshStandardMaterial color="#8a9ab0" roughness={0.45} />
      </mesh>

      {/* DOCK STATION / HUB USB */}
      <mesh position={[-1.5, deskHeight + 0.11, 0.6]} castShadow>
        <boxGeometry args={[0.4, 0.06, 0.25]} />
        <meshStandardMaterial color="#2a3a4a" metalness={0.3} roughness={0.4} />
      </mesh>
      <mesh position={[-1.5, deskHeight + 0.17, 0.6]}>
        <boxGeometry args={[0.3, 0.02, 0.15]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.3} />
      </mesh>

      {/* CHAISE ERGONOMIQUE À ROULETTES */}
      <group position={[0, 0, 3.1]}>
        {/* Base 5 branches */}
        <group>
          {Array.from({ length: 5 }, (_, i) => (
            <mesh key={`caster-${i}`} position={[Math.cos(i * 2.5) * 0.6, 0.05, Math.sin(i * 2.5) * 0.6]} rotation={[0, i * 2.5, 0]} castShadow>
              <cylinderGeometry args={[0.07, 0.07, 0.1, 8]} />
              <meshStandardMaterial color="#1a1a1a" roughness={0.3} metalness={0.6} />
            </mesh>
          ))}
          <mesh position={[0, 0.05, 0]} castShadow>
            <cylinderGeometry args={[0.3, 0.3, 0.08, 16]} />
            <meshStandardMaterial color="#2a3a4a" metalness={0.3} roughness={0.5} />
          </mesh>
        </group>

        {/* Colonne pneumatique */}
        <mesh position={[0, 0.35, 0]} castShadow>
          <cylinderGeometry args={[0.08, 0.1, 0.6, 12]} />
          <meshStandardMaterial color="#4a5a6a" metalness={0.6} roughness={0.3} />
        </mesh>

        {/* Assise (moulée, ergonomique) */}
        <mesh position={[0, 0.65, 0]} castShadow>
          <boxGeometry args={[1.2, 0.12, 1.1]} />
          <meshStandardMaterial color="#2a3a4a" roughness={0.7} />
        </mesh>
        <mesh position={[0, 0.72, -0.2]} castShadow>
          <sphereGeometry args={[0.6, 0.06, 0.55, 16, 16, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#2a3a4a" roughness={0.7} />
        </mesh>

        {/* Dossier (haut, avec support lombaire) */}
        <mesh position={[0, 1.25, -0.45]} castShadow>
          <boxGeometry args={[1.15, 1.2, 0.15]} />
          <meshStandardMaterial color="#2a3a4a" roughness={0.72} />
        </mesh>
        {/* Support lombaire */}
        <mesh position={[0, 0.95, -0.5]} castShadow>
          <sphereGeometry args={[0.3, 0.15, 0.1, 12, 8, 0, Math.PI]} />
          <meshStandardMaterial color="#3a4a5a" roughness={0.6} />
        </mesh>

        {/* Appuie-tête */}
        <mesh position={[0, 1.85, -0.4]} castShadow>
          <boxGeometry args={[0.7, 0.25, 0.15]} />
          <meshStandardMaterial color="#2a3a4a" roughness={0.7} />
        </mesh>

        {/* Accoudoirs (réglables 4D) */}
        {[-1, 1].map((side) => (
          <group key={`armrest-${side}`} position={[side * 0.65, 0.9, 0.1]}>
            <mesh position={[0, 0, 0]} castShadow>
              <boxGeometry args={[0.1, 0.06, 0.4]} />
              <meshStandardMaterial color="#3a4a5a" roughness={0.5} />
            </mesh>
            <mesh position={[0, 0.03, 0]} castShadow>
              <boxGeometry args={[0.25, 0.04, 0.35]} />
              <meshStandardMaterial color="#2a3a4a" roughness={0.6} />
            </mesh>
          </group>
        ))}
      </group>

      {/* ACCESSOIRES DE BUREAU */}
      <group>
        {/* Gobelet / Mug */}
        <mesh position={[-1.4, deskHeight + 0.15, -0.5]} castShadow>
          <cylinderGeometry args={[0.08, 0.07, 0.25, 16]} />
          <meshStandardMaterial color="#d4a574" roughness={0.4} />
        </mesh>
        {/* Plante succulente */}
        <mesh position={[1.4, deskHeight + 0.15, -0.5]} castShadow>
          <cylinderGeometry args={[0.08, 0.06, 0.1, 8]} />
          <meshStandardMaterial color="#4a5a4a" roughness={0.8} />
        </mesh>
        <mesh position={[1.4, deskHeight + 0.25, -0.5]} castShadow>
          <sphereGeometry args={[0.12, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#5a8a5a" roughness={0.85} />
        </mesh>
        {/* Cahier */}
        <mesh position={[-1.2, deskHeight + 0.1, 0.2]} rotation={[0, 0.3, 0]} castShadow>
          <boxGeometry args={[0.4, 0.02, 0.3]} />
          <meshStandardMaterial color="#e8e0d0" roughness={0.9} />
        </mesh>
        {/* Stylo */}
        <mesh position={[-1.0, deskHeight + 0.13, 0.3]} rotation={[0, 0.5, 0]} castShadow>
          <cylinderGeometry args={[0.015, 0.015, 0.12, 8]} />
          <meshStandardMaterial color="#c0392b" roughness={0.3} />
        </mesh>
        {/* Casque audio */}
        <group position={[1.5, deskHeight + 0.3, 0.3]}>
          <mesh position={[0, 0.15, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <torusGeometry args={[0.18, 0.025, 8, 32]} />
            <meshStandardMaterial color="#1a1a1a" roughness={0.4} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh key={`earcup-${side}`} position={[side * 0.18, 0.15, 0]} castShadow>
              <sphereGeometry args={[0.1, 12, 8]} />
              <meshStandardMaterial color="#1a1a1a" roughness={0.4} />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
}

function MeetingRoom({ x, y, z, color }: { x: number; y: number; z: number; color: string }) {
  return (
    <group position={[x, y, z]}>
      {/* Table de réunion (ovale) */}
      <mesh position={[0, 0.9, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[2.2, 2.2, 0.08, 32]} />
        <meshStandardMaterial color="#4a5a6a" roughness={0.4} metalness={0.1} />
      </mesh>
      <mesh position={[0, 0.88, 0]}>
        <cylinderGeometry args={[2.1, 2.1, 0.02, 32]} />
        <meshStandardMaterial color={color} transparent opacity={0.15} roughness={0.9} />
      </mesh>

      {/* Pied central */}
      <mesh position={[0, 0.44, 0]} castShadow>
        <cylinderGeometry args={[0.25, 0.3, 0.88, 16]} />
        <meshStandardMaterial color="#3a4a5a" metalness={0.3} roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.02, 0]} castShadow>
        <cylinderGeometry args={[0.5, 0.25, 0.05, 16]} />
        <meshStandardMaterial color="#3a4a5a" metalness={0.3} roughness={0.5} />
      </mesh>

      {/* Chaises autour (6) */}
      {Array.from({ length: 6 }, (_, i) => {
        const angle = (i / 6) * Math.PI * 2;
        const r = 2.8;
        return (
          <group key={`meet-chair-${i}`} position={[Math.cos(angle) * r, 0, Math.sin(angle) * r]} rotation={[0, -angle + Math.PI / 2, 0]}>
            <mesh position={[0, 0.5, 0]} castShadow>
              <boxGeometry args={[0.55, 0.1, 0.5]} />
              <meshStandardMaterial color="#3a4a5a" roughness={0.7} />
            </mesh>
            <mesh position={[0, 1.0, -0.2]} castShadow>
              <boxGeometry args={[0.5, 0.9, 0.08]} />
              <meshStandardMaterial color="#4a5a6a" roughness={0.7} />
            </mesh>
            <mesh position={[0, 0.15, 0.2]} castShadow>
              <cylinderGeometry args={[0.06, 0.06, 0.5, 8]} />
              <meshStandardMaterial color="#5a6a7a" metalness={0.4} roughness={0.4} />
            </mesh>
          </group>
        );
      })}

      {/* Écran mural */}
      <mesh position={[0, 1.8, 2.5]} castShadow>
        <boxGeometry args={[3.5, 2, 0.08]} />
        <meshStandardMaterial color="#0a121a" metalness={0.2} roughness={0.2} />
      </mesh>
      <mesh position={[0, 1.8, 2.55]}>
        <planeGeometry args={[3.3, 1.8]} />
        <meshBasicMaterial color={color} transparent opacity={0.3} />
      </mesh>

      {/* Barre de visioconférence */}
      <mesh position={[0, 0.9, 2.6]} castShadow>
        <boxGeometry args={[0.8, 0.06, 0.08]} />
        <meshStandardMaterial color="#1a1a1a" roughness={0.3} />
      </mesh>

      {/* Tableau blanc */}
      <mesh position={[0, 1.5, -2.5]} castShadow>
        <boxGeometry args={[3, 1.8, 0.05]} />
        <meshStandardMaterial color="#f0f4f8" roughness={0.1} metalness={0.05} />
      </mesh>
      <mesh position={[0, 1.5, -2.53]}>
        <planeGeometry args={[2.9, 1.7]} />
        <meshBasicMaterial color="#e8f0f8" />
      </mesh>

      {/* Lampe suspendue au-dessus de la table */}
      <mesh position={[0, 7.5, 0]} castShadow>
        <cylinderGeometry args={[0.4, 0.15, 0.3, 16]} />
        <meshStandardMaterial color="#3a4a5a" metalness={0.3} roughness={0.4} />
      </mesh>
      <mesh position={[0, 7.3, 0]}>
        <sphereGeometry args={[0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#fff8e8" emissive="#fff8e8" emissiveIntensity={1.5} roughness={0.1} />
      </mesh>
    </group>
  );
}

function BreakArea({ x, y, z, color }: { x: number; y: number; z: number; color: string }) {
  return (
    <group position={[x, y, z]}>
      {/* Canapé modulaire */}
      <group>
        {[-1, 0, 1].map((i) => (
          <group key={`sofa-${i}`} position={[i * 1.6, 0, 0]}>
            <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.4, 0.1, 0.8]} />
              <meshStandardMaterial color="#2a3a4a" roughness={0.7} />
            </mesh>
            <mesh position={[0, 0.25, -0.3]} castShadow>
              <boxGeometry args={[1.3, 0.8, 0.5]} />
              <meshStandardMaterial color="#3a4a5a" roughness={0.75} />
            </mesh>
            <mesh position={[0, 0.7, -0.55]} castShadow>
              <boxGeometry args={[1.3, 0.5, 0.15]} />
              <meshStandardMaterial color="#3a4a5a" roughness={0.75} />
            </mesh>
            {/* Accoudoirs */}
            {[-1, 1].map((side) => (
              <mesh key={`sofa-arm-${i}-${side}`} position={[side * 0.7, 0.55, -0.1]} castShadow>
                <boxGeometry args={[0.1, 0.5, 0.7]} />
                <meshStandardMaterial color="#3a4a5a" roughness={0.75} />
              </mesh>
            ))}
          </group>
        ))}
      </group>

      {/* Table basse */}
      <mesh position={[0, 0.4, 1.8]} castShadow receiveShadow>
        <cylinderGeometry args={[0.7, 0.7, 0.08, 24]} />
        <meshStandardMaterial color="#3a4a5a" roughness={0.5} metalness={0.1} />
      </mesh>
      <mesh position={[0, 0.05, 1.8]} castShadow>
        <cylinderGeometry args={[0.1, 0.1, 0.35, 16]} />
        <meshStandardMaterial color="#4a5a6a" metalness={0.3} roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.46, 1.8]}>
        <cylinderGeometry args={[0.65, 0.65, 0.02, 24]} />
        <meshStandardMaterial color={color} transparent opacity={0.1} roughness={0.9} />
      </mesh>

      {/* Fauteuil club */}
      {[-1, 1].map((side) => (
        <group key={`club-${side}`} position={[side * 2.5, 0, -1.5]} rotation={[0, side * -0.3, 0]}>
          <mesh position={[0, 0.45, 0]} castShadow>
            <boxGeometry args={[0.9, 0.1, 0.85]} />
            <meshStandardMaterial color="#2a3a4a" roughness={0.7} />
          </mesh>
          <mesh position={[0, 0.25, -0.3]} castShadow>
            <boxGeometry args={[0.8, 0.8, 0.5]} />
            <meshStandardMaterial color="#3a4a5a" roughness={0.75} />
          </mesh>
          <mesh position={[0, 0.85, -0.55]} castShadow>
            <boxGeometry args={[0.8, 0.8, 0.15]} />
            <meshStandardMaterial color="#3a4a5a" roughness={0.75} />
          </mesh>
          <mesh position={[0, 0.05, 0]} castShadow>
            <cylinderGeometry args={[0.45, 0.35, 0.08, 16]} />
            <meshStandardMaterial color="#4a5a6a" metalness={0.3} roughness={0.5} />
          </mesh>
        </group>
      ))}

      {/* Machine à café / point café */}
      <group position={[-2.5, 0, 2.5]}>
        <mesh position={[0, 0.6, 0]} castShadow>
          <boxGeometry args={[0.5, 0.9, 0.4]} />
          <meshStandardMaterial color="#1a1a1a" roughness={0.3} metalness={0.5} />
        </mesh>
        <mesh position={[0, 1.1, 0]} castShadow>
          <cylinderGeometry args={[0.12, 0.1, 0.2, 16]} />
          <meshStandardMaterial color="#c0392b" roughness={0.3} metalness={0.2} />
        </mesh>
        <mesh position={[-0.2, 0.8, 0.2]} castShadow>
          <cylinderGeometry args={[0.04, 0.04, 0.25, 8]} />
          <meshStandardMaterial color="#2a3a4a" roughness={0.4} />
        </mesh>
        <mesh position={[0.2, 0.8, 0.2]} castShadow>
          <cylinderGeometry args={[0.04, 0.04, 0.25, 8]} />
          <meshStandardMaterial color="#2a3a4a" roughness={0.4} />
        </mesh>
      </group>

      {/* Étagère bibliothèque */}
      <group position={[2.5, 0, -2]}>
        {Array.from({ length: 4 }, (_, i) => (
          <group key={`shelf-${i}`}>
            <mesh position={[0, i * 0.5 + 0.25, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.2, 0.04, 0.4]} />
              <meshStandardMaterial color="#3a4a5a" roughness={0.6} />
            </mesh>
            {/* Livres */}
            {Array.from({ length: 5 }, (_, j) => (
              <mesh key={`book-${i}-${j}`} position={[-0.5 + j * 0.25, i * 0.5 + 0.3, 0]} castShadow>
                <boxGeometry args={[0.18, 0.22, 0.03]} />
                <meshStandardMaterial color={['#c0392b', '#27ae60', '#2980b9', '#8e44ad', '#d35400'][j % 5]} roughness={0.8} />
              </mesh>
            ))}
          </group>
        ))}
      </group>

      {/* Plantes décoratives */}
      <Plant position={[-2.5, 0, -2.5]} scale={1.2} />
      <Plant position={[2.5, 0, 2.5]} scale={1.2} />
    </group>
  );
}

function Plant({ position, scale = 1 }: { position: [number, number, number]; scale?: number }) {
  return (
    <group position={position} scale={scale}>
      {/* Pot */}
      <mesh position={[0, 0.3, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.38, 0.28, 0.6, 12]} />
        <meshStandardMaterial color="#8b674f" roughness={0.85} />
      </mesh>
      {/* Terre */}
      <mesh position={[0, 0.58, 0]}>
        <cylinderGeometry args={[0.35, 0.3, 0.05, 12]} />
        <meshStandardMaterial color="#3a2a1a" roughness={0.95} />
      </mesh>

      {/* Feuillage (plusieurs variétés) */}
      <group>
        {/* Feuilles larges (Monstera style) */}
        {[0, 1, 2, 3].map((i) => (
          <mesh key={`monstera-${i}`} position={[Math.cos(i * 1.8) * 0.3, 0.9 + i * 0.15, Math.sin(i * 1.8) * 0.3]} rotation={[0.3, i * 1.8, 0.5]}>
            <planeGeometry args={[0.35, 0.45]} />
            <meshStandardMaterial color="#3a6a4a" roughness={0.9} side={DoubleSide} transparent opacity={0.95} />
          </mesh>
        ))}

        {/* Feuilles fines (Ficus / Palmier) */}
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <mesh key={`ficus-${i}`} position={[Math.cos(i * 1.05) * 0.22, 1.1 + (i % 3) * 0.1, Math.sin(i * 1.05) * 0.22]} rotation={[0.2, i * 1.05, 0.3]}>
            <planeGeometry args={[0.12, 0.35]} />
            <meshStandardMaterial color="#4a8a5a" roughness={0.88} side={DoubleSide} transparent opacity={0.9} />
          </mesh>
        ))}

        {/* Tige centrale */}
        <mesh position={[0, 1.2, 0]}>
          <cylinderGeometry args={[0.06, 0.08, 1.2, 8]} />
          <meshStandardMaterial color="#3a6a4a" roughness={0.8} />
        </mesh>

        {/* Nouvelles pousses (sommet) */}
        {[0, 1, 2].map((i) => (
          <mesh key={`shoot-${i}`} position={[Math.cos(i * 2.1) * 0.05, 1.6, Math.sin(i * 2.1) * 0.05]} rotation={[0.1, i * 2.1, 0.2]}>
            <coneGeometry args={[0.04, 0.15, 8]} />
            <meshStandardMaterial color="#5ab06a" roughness={0.85} />
          </mesh>
        ))}
      </group>
    </group>
  );
}