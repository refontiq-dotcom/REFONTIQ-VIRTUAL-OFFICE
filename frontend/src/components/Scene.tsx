import { Canvas } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera } from '@react-three/drei';
import { OfficeBuilding } from './OfficeBuilding';
import { AgentCharacters } from './AgentCharacters';
import { ImmersiveControls } from './CameraController';
import { useOfficeStore } from '../store';

export default function Scene() {
  const viewMode = useOfficeStore((s) => s.viewMode);
  const isTouchDevice = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
  const isImmersive = viewMode === 'immersive' && !isTouchDevice;
  console.log('[Scene] viewMode =', viewMode, '| isImmersive =', isImmersive);
  return (
    <Canvas
      camera={{ position: [60, 55, 70], fov: 45 }}
      className="office-canvas" style={{ touchAction: 'none', background: '#1a1a2e' }}
      onCreated={({ gl }) => console.log('[R3F] Canvas created, gl:', !!gl)}
    >
      <PerspectiveCamera makeDefault position={[60, 55, 70]} />
      <ambientLight intensity={0.7} />
      <directionalLight position={[40, 80, 40]} intensity={1.4} castShadow />
      {!isImmersive && (
        <OrbitControls
          key="orbit"
          target={[0, 14, 0]}
          enablePan={true}
          enableZoom={true}
          enableRotate={true}
          minPolarAngle={0.1}
          maxPolarAngle={Math.PI / 2 - 0.05}
          minDistance={20}
          maxDistance={250}
        />
      )}
      {isImmersive && <ImmersiveControls key="immersive" />}
      <OfficeBuilding />
      <AgentCharacters />
    </Canvas>
  );
}
