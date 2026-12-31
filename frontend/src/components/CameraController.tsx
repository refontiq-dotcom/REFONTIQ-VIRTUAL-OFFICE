import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { useOfficeStore } from '../store';
import type { Agent } from '../store';

/**
 * Contrôleur de caméra avec deux modes :
 * - Isométrique : vue d'ensemble stratégique (OrbitControls)
 * - Immersive : vue à la première personne / suivre un agent (PointerLockControls-like)
 */
export function CameraController() {
  const { camera } = useThree();
  const { viewMode, selectedAgentId, agents } = useOfficeStore();
  const targetRef = useRef({ x: 0, y: 0, z: 0 });
  const currentModeRef = useRef(viewMode);
  const transitionRef = useRef(0);

  // Positions par défaut pour chaque mode
  const ISO_POSITION = { x: 30, y: 25, z: 40 };
  const ISO_TARGET = { x: 0, y: 8, z: 0 };

  useEffect(() => {
    // Transition douce lors du changement de mode
    transitionRef.current = 0;
    currentModeRef.current = viewMode;
  }, [viewMode]);

  useFrame((_, delta) => {
    const agent = selectedAgentId ? agents.get(selectedAgentId) : null;

    if (viewMode === 'isometric') {
      // Mode isométrique : orbite autour du centre du bâtiment
      const target = transitionRef.current < 1
        ? lerpTarget(ISO_TARGET, targetRef.current, transitionRef.current)
        : ISO_TARGET;

      camera.position.lerp(
        { x: ISO_POSITION.x, y: ISO_POSITION.y, z: ISO_POSITION.z },
        0.05
      );
      targetRef.current = target;
      transitionRef.current = Math.min(1, transitionRef.current + delta * 2);
    } else {
      // Mode immersive : suivre l'agent sélectionné ou vue libre
      if (agent) {
        const agentPos = agent.position || [0, 1.7, 0];
        const agentRot = (agent as Agent & { rotation?: number }).rotation || 0;
        const target = {
          x: agentPos[0],
          y: agentPos[1] + 1.6, // hauteur yeux
          z: agentPos[2] + 5,   // recul caméra
        };

        // Position caméra derrière l'agent
        const camPos = {
          x: agentPos[0] + Math.sin(agentRot) * 4,
          y: agentPos[1] + 2.2,
          z: agentPos[2] + Math.cos(agentRot) * 4,
        };

        camera.position.lerp(camPos, 0.1);
        targetRef.current = lerpTarget(targetRef.current, target, 0.1);
      } else {
        // Vue libre immersive (centre bâtiment, hauteur humaine)
        const target = { x: 0, y: 1.7, z: 0 };
        const camPos = { x: 0, y: 1.7, z: 15 };

        camera.position.lerp(camPos, 0.05);
        targetRef.current = lerpTarget(targetRef.current, target, 0.05);
      }
    }

    // Regarder la cible
    camera.lookAt(targetRef.current.x, targetRef.current.y, targetRef.current.z);
  });

  return null; // Composant sans rendu visuel
}

function lerpTarget(current: { x: number; y: number; z: number }, target: { x: number; y: number; z: number }, t: number) {
  return {
    x: current.x + (target.x - current.x) * t,
    y: current.y + (target.y - current.y) * t,
    z: current.z + (target.z - current.z) * t,
  };
}

/**
 * Variante immersive avec contrôles clavier/souris pour navigation libre
 */
export function ImmersiveControls() {
  const { camera, gl } = useThree();
  const keysRef = useRef<Set<string>>(new Set());
  const pointerLockedRef = useRef(false);
  const yawRef = useRef(0);
  const pitchRef = useRef(0);
  const velocityRef = useRef({ x: 0, z: 0 });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => keysRef.current.add(e.code);
    const onKeyUp = (e: KeyboardEvent) => keysRef.current.delete(e.code);
    const onClick = () => {
      if (!pointerLockedRef.current && gl.domElement) {
        gl.domElement.requestPointerLock();
      }
    };
    const onPointerLockChange = () => {
      pointerLockedRef.current = document.pointerLockElement === gl.domElement;
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!pointerLockedRef.current) return;
      yawRef.current -= e.movementX * 0.002;
      pitchRef.current = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitchRef.current - e.movementY * 0.002));
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('click', onClick);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('mousemove', onMouseMove);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('click', onClick);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('mousemove', onMouseMove);
    };
  }, [gl.domElement]);

  useFrame((_, delta) => {
    if (!pointerLockedRef.current) return;

    // Calcul direction selon yaw
    const forward = { x: -Math.sin(yawRef.current), z: -Math.cos(yawRef.current) };
    const right = { x: Math.cos(yawRef.current), z: -Math.sin(yawRef.current) };

    let moveX = 0, moveZ = 0;
    if (keysRef.current.has('KeyW')) { moveX += forward.x; moveZ += forward.z; }
    if (keysRef.current.has('KeyS')) { moveX -= forward.x; moveZ -= forward.z; }
    if (keysRef.current.has('KeyA')) { moveX -= right.x; moveZ -= right.z; }
    if (keysRef.current.has('KeyD')) { moveX += right.x; moveZ += right.z; }

    const speed = keysRef.current.has('ShiftLeft') ? 15 : 5;
    velocityRef.current.x = moveX * speed * delta;
    velocityRef.current.z = moveZ * speed * delta;

    camera.position.x += velocityRef.current.x;
    camera.position.z += velocityRef.current.z;
    camera.position.y = 1.7; // Hauteur fixe

    // Rotation caméra
    camera.rotation.y = yawRef.current;
    camera.rotation.x = pitchRef.current;
  });

  return null;
}