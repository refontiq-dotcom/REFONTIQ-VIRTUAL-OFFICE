import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { useOfficeStore } from '../store';

const FLOOR_HEIGHT = 8;
const BUILDING_WIDTH = 60;
const BUILDING_DEPTH = 40;

/**
 * État partagé pour l'immersive (HUD, crosshair, verrouillage, étage)
 */
interface ImmersiveState {
  pointerLocked: boolean;
  yaw: number;
  pitch: number;
  velocity: { x: number; y: number; z: number };
  height: number;
  speedMultiplier: number;
  showHelp: boolean;
  currentFloor: number;
  setPointerLocked: (v: boolean) => void;
  setYaw: (v: number) => void;
  setPitch: (v: number) => void;
  setVelocity: (v: { x: number; y: number; z: number }) => void;
  setVelocityFn: (fn: (prev: { x: number; y: number; z: number }) => { x: number; y: number; z: number }) => void;
  setHeight: (v: number) => void;
  setSpeedMultiplier: (v: number) => void;
  setShowHelp: (v: boolean) => void;
  setCurrentFloor: (v: number) => void;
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
  setPointerLocked: (v: boolean) => set({ pointerLocked: v }),
  setYaw: (v: number) => set({ yaw: v }),
  setPitch: (v: number) => set({ pitch: v }),
  setVelocity: (v: { x: number; y: number; z: number }) => set({ velocity: v }),
  setVelocityFn: (fn: (prev: { x: number; y: number; z: number }) => { x: number; y: number; z: number }) => set((state) => ({ velocity: fn(state.velocity) })),
  setHeight: (v: number) => set({ height: v }),
  setSpeedMultiplier: (v: number) => set({ speedMultiplier: v }),
  setShowHelp: (v: boolean) => set({ showHelp: v }),
  setCurrentFloor: (v: number) => set({ currentFloor: Math.max(0, Math.min(3, v)) }),
  addYaw: (delta: number) => set((s) => ({ yaw: s.yaw + delta })),
  addPitch: (delta: number) => set((s) => ({ pitch: Math.max(-Math.PI / 2, Math.min(Math.PI / 2, s.pitch + delta)) })),
}));

/**
 * Contrôles immersifs — version Canvas uniquement (pas de HTML).
 * Gère : clavier, souris, mouvement, physique, changement d'étage.
 * L'état est exposé via useImmersiveStore pour le HUD externe.
 */
export function ImmersiveControls() {
  const { camera, gl } = useThree();
  const keysRef = useRef<Set<string>>(new Set());
  const pointerLockedRef = useRef(false);
  const initializedRef = useRef(false);

  const {
    setPointerLocked,
    setVelocityFn,
    setHeight,
    setSpeedMultiplier,
    yaw,
    pitch,
    velocity,
    height,
    currentFloor,
  } = useImmersiveStore();

  const { viewMode } = useOfficeStore();

  // DEBUG
  console.log('[ImmersiveControls] mounted, viewMode=', viewMode, 'pointerLocked=', pointerLockedRef.current);

  // --- Verrouillage pointeur + événements clavier/souris ---
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => keysRef.current.add(e.code);
    const onKeyUp = (e: KeyboardEvent) => keysRef.current.delete(e.code);

    const onClick = () => {
      if (!pointerLockedRef.current && gl.domElement) {
        gl.domElement.requestPointerLock();
      }
    };

    const onPointerLockChange = () => {
      const locked = document.pointerLockElement === gl.domElement;
      pointerLockedRef.current = locked;
      setPointerLocked(locked);
      if (!locked) useImmersiveStore.getState().setShowHelp(true);
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!pointerLockedRef.current) return;
      useImmersiveStore.getState().addYaw(-e.movementX * 0.002);
      useImmersiveStore.getState().addPitch(-e.movementY * 0.002);
    };

    const onKeyDownGlobal = (e: KeyboardEvent) => {
      console.log('[ImmersiveControls] keyDown:', e.code);
      if (e.code === 'Escape') {
        document.exitPointerLock();
        useImmersiveStore.getState().setShowHelp(true);
      }
      if (e.code === 'KeyH') {
        const current = useImmersiveStore.getState().showHelp;
        useImmersiveStore.getState().setShowHelp(!current);
      }
      // Changement d'étage : PageUp / PageDown
      if (e.code === 'PageUp') {
        const state = useImmersiveStore.getState();
        console.log('[ImmersiveControls] PageUp -> floor', state.currentFloor + 1);
        state.setCurrentFloor(state.currentFloor + 1);
      }
      if (e.code === 'PageDown') {
        const state = useImmersiveStore.getState();
        console.log('[ImmersiveControls] PageDown -> floor', state.currentFloor - 1);
        state.setCurrentFloor(state.currentFloor - 1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('keydown', onKeyDownGlobal);
    gl.domElement?.addEventListener('click', onClick);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('mousemove', onMouseMove);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('keydown', onKeyDownGlobal);
      gl.domElement?.removeEventListener('click', onClick);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('mousemove', onMouseMove);
    };
  }, [gl.domElement, setPointerLocked]);

  // --- Initialisation position caméra quand on entre en immersive ---
  useEffect(() => {
    console.log('[ImmersiveControls] init effect, viewMode=', viewMode, 'initialized=', initializedRef.current);
    if (viewMode === 'immersive' && !initializedRef.current) {
      // Position de départ : centre du bâtiment, RDC, hauteur œil
      camera.position.set(0, 1.7, 0);
      camera.rotation.set(0, 0, 0);
      useImmersiveStore.getState().setYaw(0);
      useImmersiveStore.getState().setPitch(0);
      useImmersiveStore.getState().setCurrentFloor(0);
      initializedRef.current = true;
      console.log('[ImmersiveControls] camera positioned at', camera.position.toArray());
    } else if (viewMode !== 'immersive') {
      initializedRef.current = false;
    }
  }, [viewMode, camera]);

  // --- Boucle de mouvement (useFrame) ---
  useFrame((_, delta) => {
    if (!pointerLockedRef.current) return;
    console.log('[ImmersiveControls] frame, delta=', delta, 'pos=', camera.position.toArray(), 'vel=', velocity);

    // Direction selon yaw
    const forward = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
    const right = { x: Math.cos(yaw), z: -Math.sin(yaw) };

    let moveX = 0, moveZ = 0;
    if (keysRef.current.has('KeyW') || keysRef.current.has('KeyZ')) { moveX += forward.x; moveZ += forward.z; }
    if (keysRef.current.has('KeyS')) { moveX -= forward.x; moveZ -= forward.z; }
    if (keysRef.current.has('KeyA') || keysRef.current.has('KeyQ')) { moveX -= right.x; moveZ -= right.z; }
    if (keysRef.current.has('KeyD')) { moveX += right.x; moveZ += right.z; }

    const isSprinting = keysRef.current.has('ShiftLeft') || keysRef.current.has('ShiftRight');
    const baseSpeed = isSprinting ? 15 : 5;
    setSpeedMultiplier(isSprinting ? 3 : 1);

    // Accélération douce
    const accel = 20 * delta;
    setVelocityFn((v) => ({
      x: v.x + (moveX * baseSpeed - v.x) * accel,
      y: v.y,
      z: v.z + (moveZ * baseSpeed - v.z) * accel,
    }));

    // Vertical : Q/E + saut + gravité
    const GRAVITY = -9.81;
    const JUMP_FORCE = 5.5;

    if (keysRef.current.has('Space') && Math.abs(camera.position.y - height) < 0.05) {
      setVelocityFn((v) => ({ ...v, y: JUMP_FORCE }));
    }
    if (keysRef.current.has('KeyE')) setVelocityFn((v) => ({ ...v, y: v.y + 8 * delta }));
    if (keysRef.current.has('KeyQ')) setVelocityFn((v) => ({ ...v, y: v.y - 8 * delta }));

    setVelocityFn((v) => ({ ...v, y: v.y + GRAVITY * delta }));

    // Hauteur cible : accroupi = 0.9m, normal = 1.7m
    const targetHeight = (keysRef.current.has('ControlLeft') || keysRef.current.has('ControlRight')) ? 0.9 : 1.7;
    setHeight(targetHeight);

    // Lissage hauteur
    const heightLerp = 8 * delta;
    // eslint-disable-next-line react/immutability, react/immutability
    camera.position.y += (targetHeight - camera.position.y) * heightLerp;

    // Collision sol
    if (camera.position.y < targetHeight) {
      // eslint-disable-next-line react/immutability, react/immutability
      camera.position.y = targetHeight;
      setVelocityFn((v) => ({ ...v, y: 0 }));
    }

    // --- Changement d'étage (téléportation fluide via PageUp/PageDown) ---
    const targetFloorY = currentFloor * FLOOR_HEIGHT + targetHeight;
    if (Math.abs(camera.position.y - targetFloorY) > 0.5) {
      // Lissage vers l'étage cible
      // eslint-disable-next-line react/immutability, react/immutability
      camera.position.y += (targetFloorY - camera.position.y) * 5 * delta;
    }

    // Application mouvement horizontal
    // eslint-disable-next-line react/immutability, react/immutability
    camera.position.x += velocity.x * delta;
    // eslint-disable-next-line react/immutability, react/immutability
    camera.position.z += velocity.z * delta;

    // --- Collision murs (bâtiment 60x40, centré à 0,0) ---
    const halfW = BUILDING_WIDTH / 2 - 0.5; // marge 0.5m
    const halfD = BUILDING_DEPTH / 2 - 0.5;
    // eslint-disable-next-line react/immutability, react/immutability
    camera.position.x = Math.max(-halfW, Math.min(halfW, camera.position.x));
    // eslint-disable-next-line react/immutability, react/immutability
    camera.position.z = Math.max(-halfD, Math.min(halfD, camera.position.z));

    // Rotation caméra
    // eslint-disable-next-line react/immutability, react/immutability
    camera.rotation.y = yaw;
    // eslint-disable-next-line react/immutability, react/immutability
    camera.rotation.x = pitch;
    // eslint-disable-next-line react/immutability, react/immutability
    camera.rotation.z = 0;
  });

  return null; // Pas de rendu HTML ici
}

/**
 * Crosshair central — à placer DANS l'overlay React (hors Canvas)
 */
export function ImmersiveCrosshair() {
  const { pointerLocked } = useImmersiveStore();
  console.log('[ImmersiveCrosshair] pointerLocked=', pointerLocked);
  if (!pointerLocked) return null;

  return (
    <div
      style={{
        position: 'fixed',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: '24px',
        height: '24px',
        pointerEvents: 'none',
        zIndex: 1000,
      }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" width="24" height="24" style={{ filter: 'drop-shadow(0 0 2px #000)' }}>
        <circle cx="12" cy="12" r="6" fill="none" stroke="#06d6a0" strokeWidth="2" strokeOpacity="0.9" />
        <line x1="12" y1="4" x2="12" y2="8" stroke="#06d6a0" strokeWidth="2" strokeOpacity="0.9" />
        <line x1="12" y1="16" x2="12" y2="20" stroke="#06d6a0" strokeWidth="2" strokeOpacity="0.9" />
        <line x1="4" y1="12" x2="8" y2="12" stroke="#06d6a0" strokeWidth="2" strokeOpacity="0.9" />
        <line x1="16" y1="12" x2="20" y2="12" stroke="#06d6a0" strokeWidth="2" strokeOpacity="0.9" />
        <circle cx="12" cy="12" r="1.5" fill="#06d6a0" fillOpacity="0.9" />
      </svg>
    </div>
  );
}

/**
 * HUD immersif — à placer DANS l'overlay React (hors Canvas)
 */
export function ImmersiveHUD() {
  const { pointerLocked, speedMultiplier, height, showHelp, setShowHelp, currentFloor } = useImmersiveStore();
  console.log('[ImmersiveHUD] pointerLocked=', pointerLocked, 'currentFloor=', currentFloor);
  if (!pointerLocked) return null;

  const floorNames = ['RDC', 'Étage 1', 'Étage 2', 'Étage 3'];

  return (
    <div
      style={{
        position: 'fixed',
        bottom: '16px',
        left: '16px',
        padding: '12px 14px',
        background: 'rgba(15, 15, 25, 0.92)',
        border: '1px solid rgba(6, 214, 160, 0.3)',
        borderRadius: '10px',
        fontFamily: 'system-ui, monospace',
        fontSize: '11px',
        lineHeight: '1.6',
        color: '#e0e0e0',
        zIndex: 1000,
        maxWidth: '280px',
        backdropFilter: 'blur(8px)',
        opacity: showHelp ? 1 : 0.3,
        transition: 'opacity 0.2s',
      }}
      onMouseEnter={() => setShowHelp(true)}
      onMouseLeave={() => setShowHelp(false)}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
        <strong style={{ color: '#06d6a0' }}>IMMERSIVE</strong>
        <span style={{ fontSize: '10px', color: '#888' }}>H pour masquer</span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 10px' }}>
        <kbd style={{ color: '#06d6a0' }}>W / Z</kbd><span>Avancer</span>
        <kbd style={{ color: '#06d6a0' }}>S</kbd><span>Reculer</span>
        <kbd style={{ color: '#06d6a0' }}>A / Q</kbd><span>Gauche</span>
        <kbd style={{ color: '#06d6a0' }}>D</kbd><span>Droite</span>
        <kbd style={{ color: '#06d6a0' }}>Shift</kbd><span>Course ×3</span>
        <kbd style={{ color: '#06d6a0' }}>E</kbd><span>Monter (vol)</span>
        <kbd style={{ color: '#06d6a0' }}>Q</kbd><span>Descendre (vol)</span>
        <kbd style={{ color: '#06d6a0' }}>Espace</kbd><span>Sauter</span>
        <kbd style={{ color: '#06d6a0' }}>Ctrl</kbd><span>Accroupi</span>
        <kbd style={{ color: '#06d6a0' }}>PgUp</kbd><span>Étage +</span>
        <kbd style={{ color: '#06d6a0' }}>PgDn</kbd><span>Étage -</span>
        <kbd style={{ color: '#06d6a0' }}>Échap</kbd><span>Quitter</span>
      </div>

      <div style={{ marginTop: '10px', paddingTop: '8px', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', marginBottom: '4px' }}>
          <span>Vitesse</span>
          <span style={{ color: speedMultiplier > 1 ? '#06d6a0' : '#888' }}>
            {speedMultiplier > 1 ? 'COURSE' : 'MARCHE'}
          </span>
        </div>
        <div style={{ height: '6px', background: 'rgba(255,255,255,0.1)', borderRadius: '3px', overflow: 'hidden' }}>
          <div
            style={{
              width: `${(speedMultiplier / 3) * 100}%`,
              height: '100%',
              background: speedMultiplier > 1 ? 'linear-gradient(90deg, #06d6a0, #06f0b0)' : '#444',
              borderRadius: '3px',
              transition: 'width 0.15s, background 0.15s',
            }}
          />
        </div>
      </div>

      <div style={{ marginTop: '8px', fontSize: '10px', color: '#888' }}>
        <div>Étage : <strong style={{ color: '#06d6a0' }}>{floorNames[currentFloor]}</strong></div>
        <div>Hauteur caméra : <strong style={{ color: '#fff' }}>{height.toFixed(1)}m</strong>
          {height < 1.5 && <span style={{ color: '#06d6a0', marginLeft: '6px' }}>● ACCROUPI</span>}
        </div>
      </div>
    </div>
  );
}