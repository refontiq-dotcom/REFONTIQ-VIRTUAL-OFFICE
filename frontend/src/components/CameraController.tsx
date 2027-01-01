import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';

/**
 * Vue immersive avec contrôles clavier/souris pour navigation libre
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

    // Le pilotage de `camera` ici est le pattern canonique de React Three Fiber :
    // `camera` est un objet persistant retourné par `useThree()`, et sa mutation
    // à l'intérieur de `useFrame` est la méthode recommandée. Le linter s'alarme
    // à tort d'une mutation de valeur de hook : on lève l'avertissement de façon
    // ciblée, les deux règles `react(immutability)` ne s'appliquant pas à un
    // objet THREE géré par le moteur de rendu.
    // eslint-disable-next-line react/immutability, react/immutability
    camera.position.x += velocityRef.current.x;
    camera.position.z += velocityRef.current.z;
    camera.position.y = 1.7; // Hauteur fixe

    // Rotation caméra
    // eslint-disable-next-line react/immutability, react/immutability
    camera.rotation.y = yawRef.current;
    camera.rotation.x = pitchRef.current;
  });

  return null;
}