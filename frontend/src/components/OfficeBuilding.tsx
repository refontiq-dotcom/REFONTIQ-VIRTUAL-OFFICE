import { useMemo } from 'react';
import { DoubleSide } from 'three';

/** Bâtiment de l'entreprise : étages, départements, bureaux */
export function OfficeBuilding() {
  const building = useMemo(() => createBuilding(), []);
  return <group>{building}</group>;
}

function createBuilding() {
  const floors = 4;
  const floorHeight = 8;
  const buildingWidth = 60;
  const buildingDepth = 40;
  const deptColors = [
    '#1e3a5f', '#2d6a4f', '#3d5a80', '#98c1d9',
    '#e63946', '#f77f00', '#fcbf49', '#06d6a0',
  ];
  const deptNames = [
    'Direction générale',
    'Architecture',
    'Développement',
    'Qualité',
    'Sécurité',
    'Recherche',
    'Design',
    'Infrastructure',
  ];

  const meshes: any[] = [];

  // Sol
  meshes.push(
    <mesh key="ground" position={[0, -0.1, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[buildingWidth + 20, buildingDepth + 20]} />
      <meshStandardMaterial color="#1a1a2e" roughness={0.9} />
    </mesh>
  );

  for (let f = 0; f < floors; f++) {
    const y = f * floorHeight;

    // Dalle d'étage
    meshes.push(
      <mesh key={`floor-${f}`} position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[buildingWidth, buildingDepth]} />
        <meshStandardMaterial color="#252540" roughness={0.8} metalness={0.1} />
      </mesh>
    );

    // Murs extérieurs (semi-transparents pour voir l'intérieur en vue isométrique)
    // Mur nord
    meshes.push(
      <mesh key={`wall-n-${f}`} position={[0, y + floorHeight / 2, -buildingDepth / 2]} receiveShadow>
        <boxGeometry args={[buildingWidth, floorHeight, 0.5]} />
        <meshStandardMaterial color="#2a2a4a" roughness={0.7} side={DoubleSide} transparent opacity={0.3} />
      </mesh>
    );
    // Mur sud
    meshes.push(
      <mesh key={`wall-s-${f}`} position={[0, y + floorHeight / 2, buildingDepth / 2]} receiveShadow>
        <boxGeometry args={[buildingWidth, floorHeight, 0.5]} />
        <meshStandardMaterial color="#2a2a4a" roughness={0.7} side={DoubleSide} transparent opacity={0.3} />
      </mesh>
    );
    // Mur ouest
    meshes.push(
      <mesh key={`wall-w-${f}`} position={[-buildingWidth / 2, y + floorHeight / 2, 0]} receiveShadow>
        <boxGeometry args={[0.5, floorHeight, buildingDepth]} />
        <meshStandardMaterial color="#2a2a4a" roughness={0.7} side={DoubleSide} transparent opacity={0.3} />
      </mesh>
    );
    // Mur est
    meshes.push(
      <mesh key={`wall-e-${f}`} position={[buildingWidth / 2, y + floorHeight / 2, 0]} receiveShadow>
        <boxGeometry args={[0.5, floorHeight, buildingDepth]} />
        <meshStandardMaterial color="#2a2a4a" roughness={0.7} side={DoubleSide} transparent opacity={0.3} />
      </mesh>
    );

    // Cloisons intérieures par département (2 par étage = 8 départements)
    const deptPerFloor = 2;
    for (let d = 0; d < deptPerFloor; d++) {
      const deptIndex = f * deptPerFloor + d;
      if (deptIndex >= deptNames.length) break;

      const xStart = -buildingWidth / 2 + d * (buildingWidth / deptPerFloor);
      const deptWidth = buildingWidth / deptPerFloor;
      const deptDepth = buildingDepth * 0.8;

      // Zone de département (sol coloré)
      meshes.push(
        <mesh key={`dept-floor-${f}-${d}`} position={[xStart + deptWidth / 2, y + 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[deptWidth * 0.95, deptDepth]} />
          <meshStandardMaterial color={deptColors[deptIndex]} opacity={0.15} transparent roughness={0.9} />
        </mesh>
      );

      // Bureaux (grille 3x2 par département)
      const deskCountX = 3;
      const deskCountZ = 2;
      for (let ix = 0; ix < deskCountX; ix++) {
        for (let iz = 0; iz < deskCountZ; iz++) {
          const deskX = xStart + (ix + 0.5) * (deptWidth / deskCountX);
          const deskZ = -deptDepth / 2 + (iz + 0.5) * (deptDepth / deskCountZ);
          const deskY = y + 0.75;

          // Bureau
          meshes.push(
            <mesh key={`desk-${f}-${d}-${ix}-${iz}`} position={[deskX, deskY, deskZ]} castShadow receiveShadow>
              <boxGeometry args={[3.5, 1.5, 2]} />
              <meshStandardMaterial color="#3d3d5c" roughness={0.6} />
            </mesh>
          );

          // Écran
          meshes.push(
            <mesh key={`screen-${f}-${d}-${ix}-${iz}`} position={[deskX, deskY + 1.2, deskZ + 0.9]} castShadow>
              <boxGeometry args={[2.5, 1.5, 0.15]} />
              <meshStandardMaterial color="#1a1a2e" roughness={0.2} emissive="#06d6a0" emissiveIntensity={0.1} />
            </mesh>
          );

          // Chaise
          meshes.push(
            <mesh key={`chair-${f}-${d}-${ix}-${iz}`} position={[deskX, deskY - 0.5, deskZ - 2.5]} castShadow>
              <boxGeometry args={[1.5, 1.5, 1.5]} />
              <meshStandardMaterial color="#2a2a4a" roughness={0.7} />
            </mesh>
          );
        }
      }

      // Étiquette département (texte simple via plan)
      const labelY = y + floorHeight - 0.5;
      meshes.push(
        <mesh key={`label-${f}-${d}`} position={[xStart + deptWidth / 2, labelY, -buildingDepth / 2 + 1.5]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[deptWidth * 0.8, 1.5]} />
          <meshStandardMaterial
            color={deptColors[deptIndex]}
            opacity={0.9}
            transparent
            side={DoubleSide}
            emissive={deptColors[deptIndex]}
            emissiveIntensity={0.2}
          />
        </mesh>
      );
    }

    // Couloir central
    meshes.push(
      <mesh key={`corridor-${f}`} position={[0, y + 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[buildingWidth * 0.95, 4]} />
        <meshStandardMaterial color="#353555" roughness={0.8} />
      </mesh>
    );
  }

  // Toit (semi-transparent pour voir le dernier étage)
  meshes.push(
    <mesh key="roof" position={[0, floors * floorHeight, 0]} receiveShadow>
      <boxGeometry args={[buildingWidth + 2, 0.5, buildingDepth + 2]} />
      <meshStandardMaterial color="#1a1a3a" roughness={0.5} transparent opacity={0.5} />
    </mesh>
  );

  return <group>{meshes}</group>;
}