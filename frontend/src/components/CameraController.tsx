import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { useOfficeStore } from '../store';

const FLOOR_HEIGHT = 8;
const BUILDING_WIDTH = 60;
const BUILDING_DEPTH = 40;
const FLOOR_COUNT = 4;

interface Vector3State {
  x: number;
  y: number;
  z: number;
}

interface ImmersiveState {
  pointerLocked: boolean;
  yaw: number;
  pitch: number;
  velocity: Vector3State;
  height: number;
  speedMultiplier: number;
  showHelp: boolean;
  currentFloor: number;
  setPointerLocked: (value: boolean) => void;
  setVelocity: (value: Vector3State) => void;
  setHeight: (value: number) => void;
  setSpeedMultiplier: (value: number) => void;
  setShowHelp: (value: boolean) => void;
  setCurrentFloor: (value: number) => void;
  addYaw: (delta: number) => void;
  addPitch: (delta: number) => void;
}

export const useImmersiveStore = create<ImmersiveState>((set) => ({
  pointerLocked: false,
  yaw: 0,
  pitch: 0,
  velocity: { x: 0, y: 0, z: 0 },
  height: 1.7,
  speedMultiplier: 1,
  showHelp: true,
  currentFloor: 0,
  setPointerLocked: (value) => set({ pointerLocked: value }),
  setVelocity: (velocity) => set({ velocity }),
  setHeight: (height) => set({ height }),
  setSpeedMultiplier: (speedMultiplier) => set({ speedMultiplier }),
  setShowHelp: (showHelp) => set({ showHelp }),
  setCurrentFloor: (value) => set({ currentFloor: Math.max(0, Math.min(FLOOR_COUNT - 1, value)) }),
  addYaw: (delta) => set((state) => ({ yaw: state.yaw + delta })),
  addPitch: (delta) => set((state) => ({
    pitch: Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, state.pitch + delta)),
  })),
}));

/** Contrôles FPS : pointeur, clavier, déplacement et navigation verticale. */
export function ImmersiveControls() {
  const { camera, gl } = useThree();
  const keysRef = useRef(new Set<string>());
  const pointerLockedRef = useRef(false);
  const initializedRef = useRef(false);
  const viewMode = useOfficeStore((state) => state.viewMode);

  useEffect(() => {
    const canvas = gl.domElement;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Escape') {
        if (document.pointerLockElement) document.exitPointerLock();
        useImmersiveStore.getState().setShowHelp(true);
        return;
      }
      if (event.code === 'KeyH') {
        const state = useImmersiveStore.getState();
        state.setShowHelp(!state.showHelp);
      }
      keysRef.current.add(event.code);
    };

    const onKeyUp = (event: KeyboardEvent) => keysRef.current.delete(event.code);
    const onClick = () => {
      if (viewMode !== 'immersive' || document.pointerLockElement === canvas) return;
      const request = canvas.requestPointerLock();
      if (request && typeof request.catch === 'function') request.catch(() => {
        useImmersiveStore.getState().setShowHelp(true);
      });
    };
    const onPointerLockChange = () => {
      const locked = document.pointerLockElement === canvas;
      pointerLockedRef.current = locked;
      useImmersiveStore.getState().setPointerLocked(locked);
      if (!locked) {
        keysRef.current.clear();
        useImmersiveStore.getState().setVelocity({ x: 0, y: 0, z: 0 });
        useImmersiveStore.getState().setShowHelp(true);
      }
    };
    const onMouseMove = (event: MouseEvent) => {
      if (!pointerLockedRef.current) return;
      const state = useImmersiveStore.getState();
      state.addYaw(-event.movementX * 0.002);
      state.addPitch(-event.movementY * 0.002);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('click', onClick);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('mousemove', onMouseMove);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('click', onClick);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('mousemove', onMouseMove);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      pointerLockedRef.current = false;
      useImmersiveStore.getState().setPointerLocked(false);
      keysRef.current.clear();
    };
  }, [camera, gl.domElement, viewMode]);

  const currentFloor = useImmersiveStore((state) => state.currentFloor);
  const eyeHeight = useImmersiveStore((state) => state.height);

  useEffect(() => {
    if (viewMode !== 'immersive') return;
    camera.position.y = currentFloor * FLOOR_HEIGHT + eyeHeight;
    useImmersiveStore.getState().setVelocity({ x: 0, y: 0, z: 0 });
  }, [camera, currentFloor, eyeHeight, viewMode]);

  useEffect(() => {
    if (viewMode !== 'immersive') {
      initializedRef.current = false;
      return;
    }
    if (initializedRef.current) return;

    const state = useImmersiveStore.getState();
    camera.position.set(0, state.height, 0);
    camera.rotation.set(0, 0, 0);
    state.setCurrentFloor(0);
    state.setVelocity({ x: 0, y: 0, z: 0 });
    state.addYaw(-state.yaw);
    state.addPitch(-state.pitch);
    initializedRef.current = true;
  }, [camera, viewMode]);

  useFrame((_, delta) => {
    if (!pointerLockedRef.current) return;

    const state = useImmersiveStore.getState();
    const keys = keysRef.current;
    const yaw = state.yaw;
    const forwardX = -Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    let moveX = 0;
    let moveZ = 0;
    if (keys.has('KeyW') || keys.has('KeyZ') || keys.has('ArrowUp')) {
      moveX += forwardX;
      moveZ += forwardZ;
    }
    if (keys.has('KeyS') || keys.has('ArrowDown')) {
      moveX -= forwardX;
      moveZ -= forwardZ;
    }
    if (keys.has('KeyA') || keys.has('ArrowLeft')) {
      moveX -= rightX;
      moveZ -= rightZ;
    }
    if (keys.has('KeyD') || keys.has('ArrowRight')) {
      moveX += rightX;
      moveZ += rightZ;
    }

    const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const speed = sprinting ? 15 : 5;
    const length = Math.hypot(moveX, moveZ) || 1;
    moveX = (moveX / length) * speed;
    moveZ = (moveZ / length) * speed;

    const currentVelocity = state.velocity;
    const blend = Math.min(1, 12 * delta);
    const velocityX = currentVelocity.x + (moveX - currentVelocity.x) * blend;
    const velocityZ = currentVelocity.z + (moveZ - currentVelocity.z) * blend;

    const crouching = keys.has('ControlLeft') || keys.has('ControlRight');
    const eyeHeight = crouching ? 0.9 : 1.7;
    const floorY = state.currentFloor * FLOOR_HEIGHT;
    const groundedY = floorY + eyeHeight;
    let velocityY = currentVelocity.y;

    if (keys.has('Space') && camera.position.y <= groundedY + 0.08 && velocityY <= 0) {
      velocityY = 5.5;
    }
    if (keys.has('KeyE')) velocityY = 8;
    else if (keys.has('KeyQ')) velocityY = -8;
    else velocityY += -9.81 * delta;

    const nextY = camera.position.y + velocityY * delta;
    if (nextY <= groundedY && !keys.has('KeyQ')) {
      camera.position.y = groundedY;
      velocityY = 0;
    } else {
      camera.position.y = Math.max(floorY + 0.5, Math.min((FLOOR_COUNT - 1) * FLOOR_HEIGHT + 7, nextY));
    }

    camera.position.x += velocityX * delta;
    camera.position.z += velocityZ * delta;
    camera.position.x = Math.max(-BUILDING_WIDTH / 2 + 0.75, Math.min(BUILDING_WIDTH / 2 - 0.75, camera.position.x));
    camera.position.z = Math.max(-BUILDING_DEPTH / 2 + 0.75, Math.min(BUILDING_DEPTH / 2 - 0.75, camera.position.z));
    camera.rotation.order = 'YXZ';
    camera.rotation.y = yaw;
    camera.rotation.x = state.pitch;
    camera.rotation.z = 0;

    const nextVelocity = { x: velocityX, y: velocityY, z: velocityZ };
    if (
      Math.abs(nextVelocity.x - currentVelocity.x) > 0.001 ||
      Math.abs(nextVelocity.y - currentVelocity.y) > 0.001 ||
      Math.abs(nextVelocity.z - currentVelocity.z) > 0.001
    ) {
      state.setVelocity(nextVelocity);
    }
    if (state.height !== eyeHeight) state.setHeight(eyeHeight);
    const multiplier = sprinting ? 3 : 1;
    if (state.speedMultiplier !== multiplier) state.setSpeedMultiplier(multiplier);
  });

  return null;
}

/** Viseur affiché uniquement lorsque le pointeur est verrouillé. */
export function ImmersiveCrosshair() {
  const pointerLocked = useImmersiveStore((state) => state.pointerLocked);
  const viewMode = useOfficeStore((state) => state.viewMode);
  if (!pointerLocked || viewMode !== 'immersive') return null;

  return (
    <div aria-hidden="true" style={{
      position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
      width: 24, height: 24, pointerEvents: 'none', zIndex: 1000,
    }}>
      <svg viewBox="0 0 24 24" width="24" height="24" style={{ filter: 'drop-shadow(0 0 2px #000)' }}>
        <circle cx="12" cy="12" r="6" fill="none" stroke="#06d6a0" strokeWidth="2" />
        <path d="M12 2v6 M12 16v6 M2 12h6 M16 12h6" stroke="#06d6a0" strokeWidth="2" />
        <circle cx="12" cy="12" r="1.5" fill="#06d6a0" />
      </svg>
    </div>
  );
}

/** HUD persistant en mode immersif, même avant le verrouillage du pointeur. */
export function ImmersiveHUD() {
  const viewMode = useOfficeStore((state) => state.viewMode);
  const { pointerLocked, speedMultiplier, height, showHelp, setShowHelp, currentFloor, velocity } =
    useImmersiveStore();
  useEffect(() => {
    if (viewMode !== 'immersive') return;
    const onFloorKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'PageUp' && event.code !== 'PageDown') return;
      event.preventDefault();
      const state = useImmersiveStore.getState();
      const nextFloor = state.currentFloor + (event.code === 'PageUp' ? 1 : -1);
      state.setCurrentFloor(nextFloor);
    };
    document.addEventListener('keydown', onFloorKeyDown, true);
    return () => document.removeEventListener('keydown', onFloorKeyDown, true);
  }, [viewMode]);

  if (viewMode !== 'immersive') return null;

  const floorNames = ['RDC', 'Étage 1', 'Étage 2', 'Étage 3'];
  const speed = Math.hypot(velocity.x, velocity.z);

  return (
    <div style={{
      position: 'fixed', bottom: 16, left: 16, padding: '12px 14px',
      background: 'rgba(15, 15, 25, 0.94)', border: '1px solid rgba(6, 214, 160, 0.4)',
      borderRadius: 10, fontFamily: 'system-ui, monospace', fontSize: 11,
      lineHeight: 1.6, color: '#e0e0e0', zIndex: 1000, maxWidth: 280,
      backdropFilter: 'blur(8px)', pointerEvents: 'auto',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 8 }}>
        <strong style={{ color: '#06d6a0' }}>IMMERSIVE FPS</strong>
        <button type="button" onClick={() => setShowHelp(!showHelp)} style={{
          color: '#aaa', background: 'transparent', border: 0, cursor: 'pointer', fontSize: 10,
        }}>{showHelp ? 'Masquer aide (H)' : 'Afficher aide (H)'}</button>
      </div>
      {!pointerLocked && <div style={{ color: '#fcbf49', marginBottom: 6 }}>Cliquez dans la scène 3D pour activer le mode FPS.</div>}
      {showHelp && (
        <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '3px 10px' }}>
          <kbd>W / Z</kbd><span>Avancer</span>
          <kbd>S</kbd><span>Reculer</span>
          <kbd>A / D</kbd><span>Gauche / droite</span>
          <kbd>Shift</kbd><span>Courir</span>
          <kbd>E / Q</kbd><span>Monter / descendre</span>
          <kbd>Espace</kbd><span>Sauter</span>
          <kbd>Ctrl</kbd><span>S'accroupir</span>
          <kbd>PgUp / PgDn</kbd><span>Changer d'étage</span>
          <kbd>Échap</kbd><span>Libérer la souris</span>
        </div>
      )}
      <div style={{ marginTop: 8, paddingTop: 7, borderTop: '1px solid rgba(255,255,255,0.12)' }}>
        <div>Étage : <strong style={{ color: '#06d6a0' }}>{floorNames[currentFloor]}</strong></div>
        <div>Vitesse : <strong>{speed.toFixed(1)} m/s {speedMultiplier > 1 ? '(course)' : ''}</strong></div>
        <div>Hauteur caméra : <strong>{height.toFixed(1)} m</strong></div>
      </div>
    </div>
  );
}
