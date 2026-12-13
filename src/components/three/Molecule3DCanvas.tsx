import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { MolecularGraph, Vec3 } from '../../engine/graph/types';
import { getElementData } from '../../engine/data/elements';
import type { ResolvedTheme } from '../../context/AppContext';

interface ProjectedLabel {
  id: string;
  text: string;
  x: number;
  y: number;
  selected?: boolean;
}

interface Molecule3DCanvasProps {
  graph: MolecularGraph;
  resolvedTheme: ResolvedTheme;
  resetSignal?: number;
  selectedAtomId: string | null;
  selectedBondId: string | null;
  showOrbitals: boolean;
  showDipole: boolean;
  showLabels: boolean;
  showUnitCell: boolean;
  onSelectAtom: (atomId: string | null) => void;
  onSelectBond: (bondId: string | null) => void;
}

function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
      obj.geometry?.dispose();
      const mat = obj.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    }
  });
}

function adaptAtomColor(cpkHex: string, theme: ResolvedTheme): string {
  const lower = cpkHex.toLowerCase();
  if (theme === 'dark' && lower === '#334155') return '#5a6b84';
  if (theme === 'light' && (lower === '#ffffff' || lower === '#f8fafc')) return '#e2e8f0';
  return cpkHex;
}

function addBondMeshes(
  group: THREE.Group,
  pA: THREE.Vector3,
  pB: THREE.Vector3,
  order: number,
  colorA: THREE.Color,
  colorB: THREE.Color,
  bondId: string,
  isSelected: boolean,
  accentHex: string,
  isDashed = false
) {
  const dir = new THREE.Vector3().subVectors(pB, pA);
  const len = dir.length();
  if (len < 1e-4) return;
  const mid = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5);
  const up = new THREE.Vector3(0, 1, 0);
  const quat = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());

  const perp = new THREE.Vector3(0, 0, 1);
  if (Math.abs(dir.clone().normalize().dot(perp)) > 0.92) {
    perp.set(1, 0, 0);
  }
  perp.crossVectors(dir, perp).normalize();

  const offsets: number[] =
    order === 1 ? [0] : order === 2 ? [-0.075, 0.075] : order === 3 ? [-0.11, 0, 0.11] : [-0.06, 0.06];
  const radius = order >= 2 ? 0.045 : 0.065;

  offsets.forEach((off, idx) => {
    const offsetVec = perp.clone().multiplyScalar(off);
    const makeHalf = (startPos: THREE.Vector3, endPos: THREE.Vector3, col: THREE.Color, isPiDashed: boolean) => {
      const segVec = new THREE.Vector3().subVectors(endPos, startPos);
      const segLen = segVec.length();
      const geom = new THREE.CylinderGeometry(radius, radius, segLen, 14);
      const mat = new THREE.MeshStandardMaterial({
        color: isSelected ? new THREE.Color(accentHex) : col,
        roughness: 0.35,
        metalness: 0.08,
        transparent: isPiDashed || isDashed,
        opacity: isPiDashed || isDashed ? 0.45 : 1.0,
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.copy(startPos).add(endPos).multiplyScalar(0.5).add(offsetVec);
      mesh.quaternion.copy(quat);
      mesh.userData = { bondId };
      group.add(mesh);
    };

    const isPiLine = order === 1.5 && idx === 1;
    makeHalf(pA, mid, colorA, isPiLine);
    makeHalf(mid, pB, colorB, isPiLine);
  });
}

function createLonePairLobe(origin: Vec3, dir: Vec3, accentHex: string): THREE.Group {
  const grp = new THREE.Group();
  const d = new THREE.Vector3(dir.x, dir.y, dir.z).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);

  const lobeGeo = new THREE.SphereGeometry(0.28, 18, 16);
  lobeGeo.scale(0.85, 1.35, 0.85);
  const lobeMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.22,
    roughness: 0.25,
    depthWrite: false,
  });
  const lobe = new THREE.Mesh(lobeGeo, lobeMat);
  lobe.position.set(0, 0.56, 0);
  grp.add(lobe);

  const dotGeo = new THREE.SphereGeometry(0.055, 10, 10);
  const dotMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.2 });
  const e1 = new THREE.Mesh(dotGeo, dotMat);
  const e2 = new THREE.Mesh(dotGeo.clone(), dotMat.clone());
  e1.position.set(0.08, 0.62, 0);
  e2.position.set(-0.08, 0.62, 0);
  grp.add(e1, e2);

  grp.position.set(origin.x, origin.y, origin.z);
  grp.quaternion.copy(q);
  return grp;
}

function createPOrbitalDumbbell(origin: Vec3, axis: THREE.Vector3, posHex: string, negHex: string): THREE.Group {
  const grp = new THREE.Group();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize());
  const posGeo = new THREE.SphereGeometry(0.24, 16, 14);
  posGeo.scale(0.75, 1.25, 0.75);
  const negGeo = posGeo.clone();

  const posMesh = new THREE.Mesh(
    posGeo,
    new THREE.MeshStandardMaterial({ color: posHex, transparent: true, opacity: 0.2, depthWrite: false })
  );
  posMesh.position.set(0, 0.44, 0);

  const negMesh = new THREE.Mesh(
    negGeo,
    new THREE.MeshStandardMaterial({ color: negHex, transparent: true, opacity: 0.2, depthWrite: false })
  );
  negMesh.position.set(0, -0.44, 0);

  grp.add(posMesh, negMesh);
  grp.position.set(origin.x, origin.y, origin.z);
  grp.quaternion.copy(q);
  return grp;
}

export const Molecule3DCanvas: React.FC<Molecule3DCanvasProps> = ({
  graph,
  resolvedTheme,
  resetSignal = 0,
  selectedAtomId,
  selectedBondId,
  showOrbitals,
  showDipole,
  showLabels,
  showUnitCell,
  onSelectAtom,
  onSelectBond,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);
  const [labels, setLabels] = useState<ProjectedLabel[]>([]);

  const labelsRef = useRef(showLabels);
  labelsRef.current = showLabels;
  const selectedAtomRef = useRef(selectedAtomId);
  selectedAtomRef.current = selectedAtomId;
  const onSelectAtomRef = useRef(onSelectAtom);
  onSelectAtomRef.current = onSelectAtom;
  const onSelectBondRef = useRef(onSelectBond);
  onSelectBondRef.current = onSelectBond;

  const lastGraphIdRef = useRef<string>('');
  const lastResetSignalRef = useRef<number>(resetSignal);
  const hasUserInteractedRef = useRef<boolean>(false);

  const sceneDataRef = useRef<{
    renderer?: THREE.WebGLRenderer;
    camera?: THREE.PerspectiveCamera;
    scene?: THREE.Scene;
    controls?: OrbitControls;
    molGroup?: THREE.Group;
    hemiLight?: THREE.HemisphereLight;
    frameId?: number;
  }>({});

  const fitCamera = useCallback(() => {
    const { molGroup, camera, controls } = sceneDataRef.current;
    if (!molGroup || !camera || !controls) return;
    const box = new THREE.Box3().setFromObject(molGroup);
    if (box.isEmpty()) return;
    const center = new THREE.Vector3();
    const sphere = new THREE.Sphere();
    box.getCenter(center);
    box.getBoundingSphere(sphere);
    const radius = Math.max(1.1, sphere.radius);
    const fovV = (camera.fov * Math.PI) / 180;
    const fovH = 2 * Math.atan(Math.tan(fovV / 2) * Math.max(0.5, camera.aspect));
    const minHalfFov = Math.min(fovV, fovH) / 2;
    const dist = (radius / Math.sin(minHalfFov)) * 1.35;

    camera.near = Math.max(0.05, dist * 0.005);
    camera.far = Math.max(180, dist * 10);
    camera.updateProjectionMatrix();
    controls.minDistance = Math.max(1.2, Math.min(2.2, radius * 0.75));
    controls.maxDistance = Math.max(45, dist * 4);

    camera.position.set(center.x + dist * 0.12, center.y + dist * 0.24, center.z + dist * 0.96);
    controls.target.copy(center);
    controls.update();
  }, []);

  // Initialize Three.js WebGL stage once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      setWebglError(true);
      return;
    }

    const rect = container.getBoundingClientRect();
    const width = Math.max(
      1,
      Math.round(rect.width || container.clientWidth || container.parentElement?.clientWidth || 640)
    );
    const height = Math.max(
      1,
      Math.round(rect.height || container.clientHeight || container.parentElement?.clientHeight || 480)
    );
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.cursor = 'grab';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 180);
    camera.position.set(0, 1.4, 7.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.screenSpacePanning = true;
    controls.minDistance = 1.2;
    controls.maxDistance = 45;

    const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.2);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.3);
    keyLight.position.set(5, 8, 7);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0xe2e8f0, 0.65);
    rimLight.position.set(-6, -4, -6);
    scene.add(rimLight);

    const molGroup = new THREE.Group();
    scene.add(molGroup);

    sceneDataRef.current = { renderer, camera, scene, controls, molGroup, hemiLight: hemi };

    const raycaster = new THREE.Raycaster();
    let downX = 0;
    let downY = 0;
    let isPointerDown = false;

    const hitTest = (e: PointerEvent) => {
      const elRect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - elRect.left) / Math.max(1, elRect.width)) * 2 - 1,
        -((e.clientY - elRect.top) / Math.max(1, elRect.height)) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      return raycaster.intersectObjects(molGroup.children, true);
    };

    const onControlsStart = () => {
      hasUserInteractedRef.current = true;
    };
    controls.addEventListener('start', onControlsStart);

    const onPointerDown = (e: PointerEvent) => {
      isPointerDown = true;
      downX = e.clientX;
      downY = e.clientY;
      renderer.domElement.style.cursor = 'grabbing';
    };

    const onPointerMove = (e: PointerEvent) => {
      if (isPointerDown) return;
      const hits = hitTest(e);
      const interactive = hits.some((h) => h.object.userData?.atomId || h.object.userData?.bondId);
      renderer.domElement.style.cursor = interactive ? 'pointer' : 'grab';
    };

    const onPointerUp = (e: PointerEvent) => {
      isPointerDown = false;
      renderer.domElement.style.cursor = 'grab';
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
      const hits = hitTest(e);
      if (hits.length > 0) {
        const ud = hits[0].object.userData;
        if (ud?.atomId) {
          onSelectAtomRef.current(ud.atomId);
          return;
        }
        if (ud?.bondId) {
          onSelectBondRef.current(ud.bondId);
          return;
        }
      }
      onSelectAtomRef.current(null);
      onSelectBondRef.current(null);
    };

    const onDoubleClick = () => {
      hasUserInteractedRef.current = false;
      fitCamera();
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('dblclick', onDoubleClick);

    let lastW = width;
    let lastH = height;
    const ro = new ResizeObserver((entries) => {
      const ent = entries[0];
      if (!ent) return;
      const w = Math.round(ent.contentRect.width);
      const h = Math.round(ent.contentRect.height);
      if (w < 2 || h < 2) return;
      if (Math.abs(w - lastW) <= 1 && Math.abs(h - lastH) <= 1) return;

      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      if (!hasUserInteractedRef.current && (Math.abs(w - lastW) > 8 || Math.abs(h - lastH) > 8)) {
        fitCamera();
      }
      lastW = w;
      lastH = h;
    });
    ro.observe(container);

    let tick = 0;
    const animate = () => {
      sceneDataRef.current.frameId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
      tick++;
      if (tick % 3 === 0 && labelsRef.current) {
        const w = renderer.domElement.clientWidth;
        const h = renderer.domElement.clientHeight;
        const raw: Array<ProjectedLabel & { z: number }> = [];
        molGroup.traverse((obj) => {
          if (obj.userData?.labelText && obj instanceof THREE.Mesh) {
            const p = obj.position.clone().project(camera);
            if (p.z < 1) {
              const x = (p.x * 0.5 + 0.5) * w;
              const y = (-p.y * 0.5 + 0.5) * h;
              if (x > 16 && x < w - 16 && y > 22 && y < h - 16) {
                raw.push({
                  id: obj.userData.atomId || obj.uuid,
                  text: obj.userData.labelText,
                  x,
                  y,
                  z: p.z,
                  selected: obj.userData.atomId === selectedAtomRef.current,
                });
              }
            }
          }
        });
        // Prioritize selected atom then front-to-back, cull colliding labels within 22px
        raw.sort((a, b) => (a.selected === b.selected ? a.z - b.z : a.selected ? -1 : 1));
        const accepted: ProjectedLabel[] = [];
        for (const lbl of raw) {
          const overlaps = accepted.some((k) => Math.hypot(k.x - lbl.x, k.y - lbl.y) < 22);
          if (!overlaps) {
            accepted.push({ id: lbl.id, text: lbl.text, x: lbl.x, y: lbl.y, selected: lbl.selected });
          }
        }
        setLabels(accepted);
      } else if (!labelsRef.current) {
        setLabels((prev) => (prev.length > 0 ? [] : prev));
      }
    };
    animate();

    return () => {
      if (sceneDataRef.current.frameId) cancelAnimationFrame(sceneDataRef.current.frameId);
      ro.disconnect();
      controls.removeEventListener('start', onControlsStart);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('dblclick', onDoubleClick);
      disposeObject3D(molGroup);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [fitCamera]);

  // Adjust lighting on theme change
  useEffect(() => {
    const { hemiLight } = sceneDataRef.current;
    if (!hemiLight) return;
    hemiLight.groundColor.set(resolvedTheme === 'dark' ? 0x334155 : 0xcbd5e1);
    hemiLight.intensity = resolvedTheme === 'dark' ? 1.35 : 1.18;
  }, [resolvedTheme]);

  // Rebuild 3D geometry whenever graph, selection, toggles, or theme change
  useEffect(() => {
    const { molGroup } = sceneDataRef.current;
    if (!molGroup) return;

    disposeObject3D(molGroup);
    while (molGroup.children.length > 0) {
      molGroup.remove(molGroup.children[0]);
    }

    const accentHex = resolvedTheme === 'dark' ? '#5fa8eb' : '#0f4c81';
    const altOrbitalHex = resolvedTheme === 'dark' ? '#f59e0b' : '#b45309';

    if (graph.crystalSpec) {
      const spec = graph.crystalSpec;
      const siteMap = new Map(spec.sites.map((s) => [s.id, s]));

      for (const site of spec.sites) {
        const el = getElementData(site.element);
        const radius =
          spec.crystalType === 'ionic'
            ? Math.max(0.24, Math.min(0.62, el.ionicRadiusPm / 290))
            : Math.max(0.24, Math.min(0.55, el.covalentRadiusPm / 260));
        const geo = new THREE.SphereGeometry(radius, 24, 20);
        const mat = new THREE.MeshStandardMaterial({
          color: adaptAtomColor(el.cpkColor, resolvedTheme),
          roughness: spec.crystalType === 'metallic' ? 0.22 : 0.32,
          metalness: spec.crystalType === 'metallic' ? 0.65 : 0.08,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(site.position.x, site.position.y, site.position.z);
        mesh.userData = { atomId: site.id, labelText: site.element };
        molGroup.add(mesh);

        if (site.id === selectedAtomId) {
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(radius + 0.12, 0.03, 12, 36),
            new THREE.MeshBasicMaterial({ color: accentHex })
          );
          ring.position.copy(mesh.position);
          molGroup.add(ring);
        }
      }

      for (const cb of spec.bonds) {
        const sa = siteMap.get(cb.from);
        const sb = siteMap.get(cb.to);
        if (!sa || !sb) continue;
        const pA = new THREE.Vector3(sa.position.x, sa.position.y, sa.position.z);
        const pB = new THREE.Vector3(sb.position.x, sb.position.y, sb.position.z);
        const dir = new THREE.Vector3().subVectors(pB, pA);
        const len = dir.length();
        const radius = cb.type === 'covalent' ? 0.06 : cb.type === 'hbond' ? 0.032 : 0.035;
        const geom = new THREE.CylinderGeometry(radius, radius, len, 10);
        const mat = new THREE.MeshStandardMaterial({
          color: cb.type === 'hbond' ? accentHex : '#94a3b8',
          transparent: cb.type !== 'covalent',
          opacity: cb.type === 'covalent' ? 0.92 : 0.45,
        });
        const mesh = new THREE.Mesh(geom, mat);
        mesh.position.copy(pA).add(pB).multiplyScalar(0.5);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
        molGroup.add(mesh);
      }

      if (showUnitCell) {
        // Exact Bravais parallelepiped primary unit cell [0,1]^3 shifted by originOffset
        const gammaRad = (spec.gammaDeg * Math.PI) / 180;
        const ax = spec.aAngstrom;
        const bx = spec.bAngstrom * Math.cos(gammaRad);
        const by = spec.bAngstrom * Math.sin(gammaRad);
        const cz = spec.cAngstrom;
        const off = spec.originOffset;
        const pt = (u: number, v: number, w: number) =>
          new THREE.Vector3(u * ax + v * bx + off.x, v * by + off.y, w * cz + off.z);
        const corners = [
          pt(0, 0, 0), pt(1, 0, 0), pt(1, 1, 0), pt(0, 1, 0),
          pt(0, 0, 1), pt(1, 0, 1), pt(1, 1, 1), pt(0, 1, 1),
        ];
        const edgePairs = [
          [0, 1], [1, 2], [2, 3], [3, 0],
          [4, 5], [5, 6], [6, 7], [7, 4],
          [0, 4], [1, 5], [2, 6], [3, 7],
        ];
        const verts: number[] = [];
        for (const [i, j] of edgePairs) {
          verts.push(corners[i].x, corners[i].y, corners[i].z, corners[j].x, corners[j].y, corners[j].z);
        }
        const cellGeo = new THREE.BufferGeometry();
        cellGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        molGroup.add(
          new THREE.LineSegments(
            cellGeo,
            new THREE.LineBasicMaterial({ color: accentHex, transparent: true, opacity: 0.78 })
          )
        );
      }
    } else {
      // Molecular / Polyatomic Ion 3D Scene
      const atomMap = new Map(graph.atoms.map((a) => [a.id, a]));

      for (const atom of graph.atoms) {
        const el = getElementData(atom.element);
        const radius = atom.element === 'H' ? 0.24 : Math.max(0.32, Math.min(0.62, el.covalentRadiusPm / 195));
        const geo = new THREE.SphereGeometry(radius, 32, 24);
        const mat = new THREE.MeshStandardMaterial({
          color: adaptAtomColor(el.cpkColor, resolvedTheme),
          roughness: 0.28,
          metalness: el.category === 'metal' ? 0.45 : 0.06,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(atom.position.x, atom.position.y, atom.position.z);
        mesh.userData = { atomId: atom.id, labelText: atom.element };
        molGroup.add(mesh);

        if (atom.id === selectedAtomId) {
          const ringGeo = new THREE.TorusGeometry(radius + 0.11, 0.028, 12, 36);
          const ringMat = new THREE.MeshBasicMaterial({ color: accentHex });
          const ring = new THREE.Mesh(ringGeo, ringMat);
          ring.position.copy(mesh.position);
          molGroup.add(ring);
        }

        if (showOrbitals && atom.lonePairVectors.length > 0) {
          for (const lpVec of atom.lonePairVectors) {
            molGroup.add(createLonePairLobe(atom.position, lpVec, accentHex));
          }
        }

        if (showOrbitals && atom.hybridization === 'sp2') {
          const nbrs = graph.bonds
            .filter((b) => b.from === atom.id || b.to === atom.id)
            .map((b) => atomMap.get(b.from === atom.id ? b.to : b.from)!)
            .filter(Boolean);
          let pAxis = new THREE.Vector3(0, 0, 1);
          if (nbrs.length >= 2) {
            const v1 = new THREE.Vector3(nbrs[0].position.x - atom.position.x, nbrs[0].position.y - atom.position.y, nbrs[0].position.z - atom.position.z);
            const v2 = new THREE.Vector3(nbrs[1].position.x - atom.position.x, nbrs[1].position.y - atom.position.y, nbrs[1].position.z - atom.position.z);
            const c = new THREE.Vector3().crossVectors(v1, v2);
            if (c.length() > 0.05) pAxis = c.normalize();
          }
          molGroup.add(createPOrbitalDumbbell(atom.position, pAxis, accentHex, altOrbitalHex));
        }
      }

      for (const bond of graph.bonds) {
        const a = atomMap.get(bond.from);
        const b = atomMap.get(bond.to);
        if (!a || !b) continue;
        const pA = new THREE.Vector3(a.position.x, a.position.y, a.position.z);
        const pB = new THREE.Vector3(b.position.x, b.position.y, b.position.z);
        const colA = new THREE.Color(adaptAtomColor(getElementData(a.element).cpkColor, resolvedTheme));
        const colB = new THREE.Color(adaptAtomColor(getElementData(b.element).cpkColor, resolvedTheme));
        addBondMeshes(molGroup, pA, pB, bond.order, colA, colB, bond.id, bond.id === selectedBondId, accentHex);
      }

      if (showDipole && graph.isPolar && graph.dipoleMagnitude > 0.2) {
        const d = new THREE.Vector3(graph.dipoleMoment.x, graph.dipoleMoment.y, graph.dipoleMoment.z).normalize();
        const arrowLen = Math.min(2.6, 1.2 + graph.dipoleMagnitude * 0.5);
        const origin = d.clone().multiplyScalar(-arrowLen * 0.5);
        const arrowHex = resolvedTheme === 'dark' ? 0x5fa8eb : 0x0f4c81;
        molGroup.add(new THREE.ArrowHelper(d, origin, arrowLen, arrowHex, 0.34, 0.18));
      }
    }

    // Only re-fit camera when switching substance/crystal or clicking Reset View
    if (lastGraphIdRef.current !== graph.id || lastResetSignalRef.current !== resetSignal) {
      lastGraphIdRef.current = graph.id;
      lastResetSignalRef.current = resetSignal;
      hasUserInteractedRef.current = false;
      fitCamera();
    }
  }, [graph, resolvedTheme, resetSignal, selectedAtomId, selectedBondId, showOrbitals, showDipole, showUnitCell, fitCamera]);

  // Dynamic fallback SVG viewBox for non-WebGL environments
  const fallbackBox = useMemo(() => {
    const pts = graph.crystalSpec ? graph.crystalSpec.sites : graph.atoms;
    if (pts.length === 0) return '-4 -4 8 8';
    const xs = pts.map((p) => p.position.x);
    const ys = pts.map((p) => -p.position.y);
    const pad = 1.4;
    const minX = Math.min(...xs) - pad;
    const maxX = Math.max(...xs) + pad;
    const minY = Math.min(...ys) - pad;
    const maxY = Math.max(...ys) + pad;
    return `${minX.toFixed(2)} ${minY.toFixed(2)} ${(maxX - minX).toFixed(2)} ${(maxY - minY).toFixed(2)}`;
  }, [graph]);

  if (webglError) {
    return (
      <div className="stage-canvas-mount" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg viewBox={fallbackBox} style={{ width: '100%', height: '100%' }}>
          {graph.bonds.map((b) => {
            const a = graph.atoms.find((x) => x.id === b.from);
            const c = graph.atoms.find((x) => x.id === b.to);
            if (!a || !c) return null;
            return (
              <line
                key={b.id}
                x1={a.position.x}
                y1={-a.position.y}
                x2={c.position.x}
                y2={-c.position.y}
                stroke="#64748b"
                strokeWidth={0.09 * b.order}
                onClick={() => onSelectBond(b.id)}
              />
            );
          })}
          {graph.atoms.map((a) => (
            <g key={a.id} onClick={() => onSelectAtom(a.id)} style={{ cursor: 'pointer' }}>
              <circle
                cx={a.position.x}
                cy={-a.position.y}
                r={a.element === 'H' ? 0.24 : 0.38}
                fill={adaptAtomColor(getElementData(a.element).cpkColor, resolvedTheme)}
                stroke={selectedAtomId === a.id ? 'var(--accent)' : '#334155'}
                strokeWidth={0.05}
              />
              <text x={a.position.x} y={-a.position.y + 0.12} textAnchor="middle" fontSize="0.28" fill="#0f172a">
                {a.element}
              </text>
            </g>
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
                background: lbl.selected ? 'var(--accent)' : 'var(--glass-bg-elevated)',
                border: `0.5px solid ${lbl.selected ? 'var(--accent)' : 'var(--hairline)'}`,
                color: lbl.selected ? '#ffffff' : 'var(--ink-primary)',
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
