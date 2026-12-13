import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { ReactionAnimationFrame } from '../../engine/animation/reactionAnimator';
import { getElementData } from '../../engine/data/elements';
import type { ResolvedTheme } from '../../context/AppContext';

interface Reaction3DCanvasProps {
  frame: ReactionAnimationFrame;
  resolvedTheme: ResolvedTheme;
  reactionKey: string;
  showLabels?: boolean;
  resetSignal?: number;
  onSelectSpeciesFormula?: (formula: string) => void;
}

interface ProjectedAtomLabel {
  id: string;
  text: string;
  x: number;
  y: number;
}

function adaptAtomColor(cpkHex: string, theme: ResolvedTheme): string {
  const lower = cpkHex.toLowerCase();
  if (theme === 'dark' && lower === '#334155') return '#5a6b84';
  if (theme === 'light' && (lower === '#ffffff' || lower === '#f8fafc')) return '#e2e8f0';
  return cpkHex;
}

export const Reaction3DCanvas: React.FC<Reaction3DCanvasProps> = ({
  frame,
  resolvedTheme,
  reactionKey,
  showLabels = false,
  resetSignal = 0,
  onSelectSpeciesFormula,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);
  const [labels, setLabels] = useState<ProjectedAtomLabel[]>([]);

  const showLabelsRef = useRef(showLabels);
  showLabelsRef.current = showLabels;
  const onSelectSpeciesRef = useRef(onSelectSpeciesFormula);
  onSelectSpeciesRef.current = onSelectSpeciesFormula;
  const lastReactionKeyRef = useRef<string>('');
  const lastResetSignalRef = useRef<number>(resetSignal);
  const hasUserInteractedRef = useRef<boolean>(false);

  const refs = useRef<{
    renderer?: THREE.WebGLRenderer;
    camera?: THREE.PerspectiveCamera;
    controls?: OrbitControls;
    group?: THREE.Group;
    hemi?: THREE.HemisphereLight;
    unitSphere?: THREE.SphereGeometry;
    unitCyl?: THREE.CylinderGeometry;
    matCache?: Map<string, THREE.MeshStandardMaterial>;
    frameId?: number;
  }>({});

  const fitCamera = useCallback(() => {
    const { group, camera, controls } = refs.current;
    if (!group || !camera || !controls) return;
    const box = new THREE.Box3().setFromObject(group);
    if (box.isEmpty()) return;
    const center = new THREE.Vector3();
    const sphere = new THREE.Sphere();
    box.getCenter(center);
    box.getBoundingSphere(sphere);
    const radius = Math.max(1.8, sphere.radius);
    const fovV = (camera.fov * Math.PI) / 180;
    const fovH = 2 * Math.atan(Math.tan(fovV / 2) * Math.max(0.5, camera.aspect));
    const minHalfFov = Math.min(fovV, fovH) / 2;
    const dist = (radius / Math.sin(minHalfFov)) * 1.35;

    camera.near = Math.max(0.05, dist * 0.005);
    camera.far = Math.max(180, dist * 10);
    camera.updateProjectionMatrix();
    controls.minDistance = Math.max(1.5, Math.min(2.8, radius * 0.75));
    controls.maxDistance = Math.max(50, dist * 4);

    camera.position.set(center.x, center.y + dist * 0.18, center.z + dist * 0.96);
    controls.target.copy(center);
    controls.update();
  }, []);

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

    const rect = container.getBoundingClientRect();
    const w = Math.max(
      1,
      Math.round(rect.width || container.clientWidth || container.parentElement?.clientWidth || 640)
    );
    const h = Math.max(
      1,
      Math.round(rect.height || container.clientHeight || container.parentElement?.clientHeight || 480)
    );
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.cursor = 'grab';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.05, 180);
    camera.position.set(0, 1.5, 9.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.screenSpacePanning = true;
    controls.minDistance = 1.5;
    controls.maxDistance = 50;

    const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.2);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 1.25);
    dir.position.set(5, 8, 6);
    scene.add(dir);

    const group = new THREE.Group();
    scene.add(group);

    // Shared unit primitives to avoid 60 FPS GPU memory allocation/leaks
    const unitSphere = new THREE.SphereGeometry(1, 22, 16);
    const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 12);
    const matCache = new Map<string, THREE.MeshStandardMaterial>();

    refs.current = { renderer, camera, controls, group, hemi, unitSphere, unitCyl, matCache };

    const raycaster = new THREE.Raycaster();
    let dx = 0;
    let dy = 0;
    let down = false;

    const hitTest = (e: PointerEvent) => {
      const elRect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - elRect.left) / Math.max(1, elRect.width)) * 2 - 1,
        -((e.clientY - elRect.top) / Math.max(1, elRect.height)) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      return raycaster.intersectObjects(group.children, true);
    };

    const onControlsStart = () => {
      hasUserInteractedRef.current = true;
    };
    controls.addEventListener('start', onControlsStart);

    const onDown = (e: PointerEvent) => {
      down = true;
      dx = e.clientX;
      dy = e.clientY;
      renderer.domElement.style.cursor = 'grabbing';
    };
    const onMove = (e: PointerEvent) => {
      if (down) return;
      const hits = hitTest(e);
      renderer.domElement.style.cursor = hits.some((h) => h.object.userData?.speciesFormula) ? 'pointer' : 'grab';
    };
    const onUp = (e: PointerEvent) => {
      down = false;
      renderer.domElement.style.cursor = 'grab';
      if (Math.hypot(e.clientX - dx, e.clientY - dy) > 5) return;
      const hits = hitTest(e);
      if (hits.length > 0 && hits[0].object.userData?.speciesFormula && onSelectSpeciesRef.current) {
        onSelectSpeciesRef.current(hits[0].object.userData.speciesFormula);
      }
    };
    const onDblClick = () => {
      hasUserInteractedRef.current = false;
      fitCamera();
    };

    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('dblclick', onDblClick);

    let lastW = w;
    let lastH = h;
    const ro = new ResizeObserver((entries) => {
      const ent = entries[0];
      if (!ent) return;
      const cw = Math.round(ent.contentRect.width);
      const ch = Math.round(ent.contentRect.height);
      if (cw < 2 || ch < 2) return;
      if (Math.abs(cw - lastW) <= 1 && Math.abs(ch - lastH) <= 1) return;

      camera.aspect = cw / ch;
      camera.updateProjectionMatrix();
      renderer.setSize(cw, ch, false);
      if (!hasUserInteractedRef.current && (Math.abs(cw - lastW) > 8 || Math.abs(ch - lastH) > 8)) {
        fitCamera();
      }
      lastW = cw;
      lastH = ch;
    });
    ro.observe(container);

    let tick = 0;
    const loop = () => {
      refs.current.frameId = requestAnimationFrame(loop);
      controls.update();
      renderer.render(scene, camera);
      tick++;
      if (tick % 3 === 0 && showLabelsRef.current) {
        const cw = renderer.domElement.clientWidth;
        const ch = renderer.domElement.clientHeight;
        const raw: Array<ProjectedAtomLabel & { z: number }> = [];
        for (const child of group.children) {
          if (child.userData?.atomLabel && child instanceof THREE.Mesh) {
            const p = child.position.clone().project(camera);
            if (p.z < 1) {
              const x = (p.x * 0.5 + 0.5) * cw;
              const y = (-p.y * 0.5 + 0.5) * ch;
              if (x > 16 && x < cw - 16 && y > 22 && y < ch - 16) {
                raw.push({ id: child.userData.atomId, text: child.userData.atomLabel, x, y, z: p.z });
              }
            }
          }
        }
        raw.sort((a, b) => a.z - b.z);
        const accepted: ProjectedAtomLabel[] = [];
        for (const lbl of raw) {
          if (!accepted.some((k) => Math.hypot(k.x - lbl.x, k.y - lbl.y) < 22)) {
            accepted.push({ id: lbl.id, text: lbl.text, x: lbl.x, y: lbl.y });
          }
        }
        setLabels(accepted);
      } else if (!showLabelsRef.current) {
        setLabels((prev) => (prev.length > 0 ? [] : prev));
      }
    };
    loop();

    return () => {
      if (refs.current.frameId) cancelAnimationFrame(refs.current.frameId);
      ro.disconnect();
      controls.removeEventListener('start', onControlsStart);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('dblclick', onDblClick);
      unitSphere.dispose();
      unitCyl.dispose();
      matCache.forEach((m) => m.dispose());
      matCache.clear();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, [fitCamera]);

  useEffect(() => {
    const { hemi, matCache } = refs.current;
    if (hemi) {
      hemi.groundColor.set(resolvedTheme === 'dark' ? 0x334155 : 0xcbd5e1);
      hemi.intensity = resolvedTheme === 'dark' ? 1.35 : 1.18;
    }
    if (matCache) {
      matCache.forEach((m) => m.dispose());
      matCache.clear();
    }
  }, [resolvedTheme]);

  // Update 3D frame meshes smoothly using pooled unit geometries & material cache
  useEffect(() => {
    const { group, unitSphere, unitCyl, matCache } = refs.current;
    if (!group || !unitSphere || !unitCyl || !matCache) return;

    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }

    const getMat = (color: string, opacity: number, roughness = 0.32, metalness = 0.08, depthWrite = true) => {
      const qOp = Math.round(opacity * 25) / 25;
      const key = `${color}_${qOp}_${roughness}_${metalness}_${depthWrite}`;
      let mat = matCache.get(key);
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({
          color,
          transparent: qOp < 0.99,
          opacity: qOp,
          roughness,
          metalness,
          depthWrite,
        });
        matCache.set(key, mat);
      }
      return mat;
    };

    const atomMap = new Map(frame.atoms.map((a) => [a.id, a]));
    const formHex = resolvedTheme === 'dark' ? '#5fa8eb' : '#0f4c81';
    const breakHex = resolvedTheme === 'dark' ? '#f59e0b' : '#b45309';

    for (const atom of frame.atoms) {
      const el = getElementData(atom.element);
      const r = atom.element === 'H' ? 0.24 : Math.max(0.32, Math.min(0.6, el.covalentRadiusPm / 195));
      const mesh = new THREE.Mesh(
        unitSphere,
        getMat(adaptAtomColor(el.cpkColor, resolvedTheme), 1, 0.3, el.category === 'metal' ? 0.45 : 0.08)
      );
      mesh.scale.setScalar(r);
      mesh.position.set(atom.position.x, atom.position.y, atom.position.z);
      mesh.userData = { speciesFormula: atom.speciesFormula, atomId: atom.id, atomLabel: atom.element };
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
          ? breakHex
          : bond.status === 'forming'
          ? formHex
          : bond.status === 'order_changing'
          ? '#0284c7'
          : '#94a3b8';

      const offsets = bond.order === 1 ? [0] : bond.order === 2 ? [-0.07, 0.07] : [-0.1, 0, 0.1];
      const perp = new THREE.Vector3(0, 0, 1);
      if (Math.abs(dir.clone().normalize().dot(perp)) > 0.92) perp.set(1, 0, 0);
      perp.crossVectors(dir, perp).normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      const mat = getMat(color, bond.opacity, 0.35, 0.05);
      const rad = 0.052 * bond.thicknessScale;

      for (const off of offsets) {
        const cyl = new THREE.Mesh(unitCyl, mat);
        cyl.scale.set(rad, len, rad);
        cyl.position.copy(pA).add(pB).multiplyScalar(0.5).add(perp.clone().multiplyScalar(off));
        cyl.quaternion.copy(quat);
        group.add(cyl);
      }
    }

    for (const ep of frame.electronPackets) {
      if (ep.opacity <= 0.04) continue;
      const cloud = new THREE.Mesh(unitSphere, getMat(formHex, ep.opacity * 0.45, 0.25, 0, false));
      cloud.scale.setScalar(0.22);
      cloud.position.set(ep.position.x, ep.position.y, ep.position.z);
      group.add(cloud);
    }

    if (lastReactionKeyRef.current !== reactionKey || lastResetSignalRef.current !== resetSignal) {
      lastReactionKeyRef.current = reactionKey;
      lastResetSignalRef.current = resetSignal;
      hasUserInteractedRef.current = false;
      fitCamera();
    }
  }, [frame, resolvedTheme, reactionKey, resetSignal, fitCamera]);

  if (webglError) {
    return (
      <div className="stage-canvas-mount" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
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
                stroke={b.status === 'breaking' ? '#b45309' : b.status === 'forming' ? 'var(--accent)' : '#64748b'}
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
              fill={adaptAtomColor(getElementData(a.element).cpkColor, resolvedTheme)}
              stroke="#334155"
              strokeWidth={0.04}
            />
          ))}
        </svg>
      </div>
    );
  }

  return (
    <div ref={mountRef} className="stage-canvas-mount">
      {showLabels && (
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
          {labels.map((lbl) => (
            <div
              key={lbl.id}
              className="mono"
              style={{
                position: 'absolute',
                left: lbl.x,
                top: lbl.y,
                transform: 'translate(-50%, -140%)',
                fontSize: 10.5,
                fontWeight: 650,
                padding: '1px 5px',
                borderRadius: 4,
                background: 'var(--glass-bg-elevated)',
                border: '0.5px solid var(--hairline)',
                color: 'var(--ink-primary)',
                whiteSpace: 'nowrap',
              }}
            >
              {lbl.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
