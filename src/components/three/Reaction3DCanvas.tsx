import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { ReactionAnimationFrame } from '../../engine/animation/reactionAnimator';
import { getElementData } from '../../engine/data/elements';

interface Reaction3DCanvasProps {
  frame: ReactionAnimationFrame;
  onSelectSpeciesFormula?: (formula: string) => void;
}

export const Reaction3DCanvas: React.FC<Reaction3DCanvasProps> = ({
  frame,
  onSelectSpeciesFormula,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);

  const refs = useRef<{
    renderer?: THREE.WebGLRenderer;
    camera?: THREE.PerspectiveCamera;
    controls?: OrbitControls;
    group?: THREE.Group;
    frameId?: number;
  }>({});

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setWebglError(true);
      return;
    }

    const w = Math.max(300, container.clientWidth);
    const h = Math.max(300, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
    camera.position.set(0, 1.5, 9.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;

    scene.add(new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.2));
    const dir = new THREE.DirectionalLight(0xffffff, 1.25);
    dir.position.set(5, 8, 6);
    scene.add(dir);

    const group = new THREE.Group();
    scene.add(group);
    refs.current = { renderer, camera, controls, group };

    const raycaster = new THREE.Raycaster();
    let dx = 0;
    let dy = 0;
    const onDown = (e: PointerEvent) => {
      dx = e.clientX;
      dy = e.clientY;
    };
    const onUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - dx, e.clientY - dy) > 5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(group.children, true);
      if (hits.length > 0 && hits[0].object.userData?.speciesFormula && onSelectSpeciesFormula) {
        onSelectSpeciesFormula(hits[0].object.userData.speciesFormula);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

    const ro = new ResizeObserver((entries) => {
      const ent = entries[0];
      if (!ent) return;
      const cw = Math.max(100, ent.contentRect.width);
      const ch = Math.max(100, ent.contentRect.height);
      camera.aspect = cw / ch;
      camera.updateProjectionMatrix();
      renderer.setSize(cw, ch);
    });
    ro.observe(container);

    const loop = () => {
      refs.current.frameId = requestAnimationFrame(loop);
      controls.update();
      renderer.render(scene, camera);
    };
    loop();

    return () => {
      if (refs.current.frameId) cancelAnimationFrame(refs.current.frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, [onSelectSpeciesFormula]);

  // Update 3D frame meshes smoothly on frame change
  useEffect(() => {
    const { group } = refs.current;
    if (!group) return;
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }

    const atomMap = new Map(frame.atoms.map((a) => [a.id, a]));

    for (const atom of frame.atoms) {
      const el = getElementData(atom.element);
      const r = atom.element === 'H' ? 0.24 : Math.max(0.32, Math.min(0.60, el.covalentRadiusPm / 195));
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(r, 24, 18),
        new THREE.MeshStandardMaterial({ color: el.cpkColor, roughness: 0.3, metalness: 0.08 })
      );
      mesh.position.set(atom.position.x, atom.position.y, atom.position.z);
      mesh.userData = { speciesFormula: atom.speciesFormula };
      group.add(mesh);
    }

    for (const bond of frame.bonds) {
      const a = atomMap.get(bond.fromAtomId);
      const b = atomMap.get(bond.toAtomId);
      if (!a || !b) continue;
      const pA = new THREE.Vector3(a.position.x, a.position.y, a.position.z);
      const pB = new THREE.Vector3(b.position.x, b.position.y, b.position.z);
      const dir = new THREE.Vector3().subVectors(pB, pA);
      const len = dir.length();
      if (len < 1e-4) continue;

      const color =
        bond.status === 'breaking'
          ? '#b45309'
          : bond.status === 'forming'
          ? '#0f4c81'
          : bond.status === 'order_changing'
          ? '#0369a1'
          : '#94a3b8';

      const offsets = bond.order === 1 ? [0] : bond.order === 2 ? [-0.07, 0.07] : [-0.1, 0, 0.1];
      const perp = new THREE.Vector3(0, 0, 1);
      if (Math.abs(dir.clone().normalize().dot(perp)) > 0.92) perp.set(1, 0, 0);
      perp.crossVectors(dir, perp).normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());

      for (const off of offsets) {
        const cyl = new THREE.Mesh(
          new THREE.CylinderGeometry(0.052 * bond.thicknessScale, 0.052 * bond.thicknessScale, len, 12),
          new THREE.MeshStandardMaterial({
            color,
            transparent: bond.opacity < 0.99,
            opacity: bond.opacity,
            roughness: 0.35,
          })
        );
        cyl.position.copy(pA).add(pB).multiplyScalar(0.5).add(perp.clone().multiplyScalar(off));
        cyl.quaternion.copy(quat);
        group.add(cyl);
      }
    }

    // Electron cloud redistribution packets
    for (const ep of frame.electronPackets) {
      if (ep.opacity <= 0.04) continue;
      const cloud = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 16, 14),
        new THREE.MeshStandardMaterial({
          color: '#0f4c81',
          transparent: true,
          opacity: ep.opacity * 0.45,
          depthWrite: false,
        })
      );
      cloud.position.set(ep.position.x, ep.position.y, ep.position.z);
      group.add(cloud);
    }
  }, [frame]);

  if (webglError) {
    return (
      <div className="stage-canvas-wrap" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg viewBox="-6 -4 12 8" style={{ width: '100%', height: '100%' }}>
          {frame.bonds.map((b) => {
            const a = frame.atoms.find((x) => x.id === b.fromAtomId);
            const c = frame.atoms.find((x) => x.id === b.toAtomId);
            if (!a || !c) return null;
            return (
              <line
                key={b.id}
                x1={a.position.x}
                y1={-a.position.y}
                x2={c.position.x}
                y2={-c.position.y}
                stroke={b.status === 'breaking' ? '#b45309' : b.status === 'forming' ? '#0f4c81' : '#64748b'}
                strokeOpacity={b.opacity}
                strokeWidth={0.09 * b.order}
              />
            );
          })}
          {frame.atoms.map((a) => (
            <circle
              key={a.id}
              cx={a.position.x}
              cy={-a.position.y}
              r={a.element === 'H' ? 0.24 : 0.36}
              fill={getElementData(a.element).cpkColor}
              stroke="#334155"
              strokeWidth={0.04}
            />
          ))}
        </svg>
      </div>
    );
  }

  return <div ref={mountRef} className="stage-canvas-wrap" />;
};
