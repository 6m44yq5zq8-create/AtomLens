import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { MolecularGraph, Vec3 } from '../../engine/graph/types';
import { getElementData } from '../../engine/data/elements';

interface ProjectedLabel {
  id: string;
  text: string;
  x: number;
  y: number;
  kind: 'atom' | 'angle' | 'bond';
}

interface Molecule3DCanvasProps {
  graph: MolecularGraph;
  selectedAtomId: string | null;
  selectedBondId: string | null;
  showOrbitals: boolean;
  showDipole: boolean;
  showLabels: boolean;
  showUnitCell: boolean;
  onSelectAtom: (atomId: string | null) => void;
  onSelectBond: (bondId: string | null) => void;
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
  isDashed = false
) {
  const dir = new THREE.Vector3().subVectors(pB, pA);
  const len = dir.length();
  if (len < 1e-4) return;
  const mid = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5);
  const up = new THREE.Vector3(0, 1, 0);
  const quat = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());

  // Perpendicular offset axis for multi-bonds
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
        color: isSelected ? new THREE.Color('#0f4c81') : col,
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

function createLonePairLobe(origin: Vec3, dir: Vec3): THREE.Group {
  const grp = new THREE.Group();
  const d = new THREE.Vector3(dir.x, dir.y, dir.z).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);

  // Teardrop orbital cloud
  const lobeGeo = new THREE.SphereGeometry(0.28, 18, 16);
  lobeGeo.scale(0.85, 1.35, 0.85);
  const lobeMat = new THREE.MeshStandardMaterial({
    color: '#0f4c81',
    transparent: true,
    opacity: 0.22,
    roughness: 0.25,
    depthWrite: false,
  });
  const lobe = new THREE.Mesh(lobeGeo, lobeMat);
  lobe.position.set(0, 0.56, 0);
  grp.add(lobe);

  // Paired electron dots inside lone pair
  const dotGeo = new THREE.SphereGeometry(0.055, 10, 10);
  const dotMat = new THREE.MeshStandardMaterial({ color: '#0f4c81', roughness: 0.2 });
  const e1 = new THREE.Mesh(dotGeo, dotMat);
  const e2 = new THREE.Mesh(dotGeo, dotMat);
  e1.position.set(0.08, 0.62, 0);
  e2.position.set(-0.08, 0.62, 0);
  grp.add(e1, e2);

  grp.position.set(origin.x, origin.y, origin.z);
  grp.quaternion.copy(q);
  return grp;
}

function createPOrbitalDumbbell(origin: Vec3, axis: THREE.Vector3): THREE.Group {
  const grp = new THREE.Group();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize());
  const geo = new THREE.SphereGeometry(0.24, 16, 14);
  geo.scale(0.75, 1.25, 0.75);

  const posMesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color: '#0f4c81', transparent: true, opacity: 0.20, depthWrite: false })
  );
  posMesh.position.set(0, 0.44, 0);

  const negMesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color: '#b45309', transparent: true, opacity: 0.20, depthWrite: false })
  );
  negMesh.position.set(0, -0.44, 0);

  grp.add(posMesh, negMesh);
  grp.position.set(origin.x, origin.y, origin.z);
  grp.quaternion.copy(q);
  return grp;
}

export const Molecule3DCanvas: React.FC<Molecule3DCanvasProps> = ({
  graph,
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

  const sceneDataRef = useRef<{
    renderer?: THREE.WebGLRenderer;
    camera?: THREE.PerspectiveCamera;
    scene?: THREE.Scene;
    controls?: OrbitControls;
    molGroup?: THREE.Group;
    frameId?: number;
  }>({});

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

    const width = Math.max(300, container.clientWidth);
    const height = Math.max(300, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 1.4, 7.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 2.2;
    controls.maxDistance = 26;

    // Clean laboratory studio lighting
    const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.15);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(5, 8, 7);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0xe2e8f0, 0.55);
    rimLight.position.set(-6, -4, -5);
    scene.add(rimLight);

    const molGroup = new THREE.Group();
    scene.add(molGroup);

    sceneDataRef.current = { renderer, camera, scene, controls, molGroup };

    // Raycast click listener
    const raycaster = new THREE.Raycaster();
    let downX = 0;
    let downY = 0;
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 5) return; // Dragged camera, not a click
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(molGroup.children, true);
      if (hits.length > 0) {
        const ud = hits[0].object.userData;
        if (ud?.atomId) {
          onSelectAtom(ud.atomId);
          return;
        }
        if (ud?.bondId) {
          onSelectBond(ud.bondId);
          return;
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const ro = new ResizeObserver((entries) => {
      const ent = entries[0];
      if (!ent) return;
      const w = Math.max(100, ent.contentRect.width);
      const h = Math.max(100, ent.contentRect.height);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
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
        const nextLabels: ProjectedLabel[] = [];
        molGroup.traverse((obj) => {
          if (obj.userData?.labelText && obj instanceof THREE.Mesh) {
            const p = obj.position.clone().project(camera);
            if (p.z < 1) {
              nextLabels.push({
                id: obj.userData.atomId || obj.uuid,
                text: obj.userData.labelText,
                x: (p.x * 0.5 + 0.5) * w,
                y: (-p.y * 0.5 + 0.5) * h,
                kind: 'atom',
              });
            }
          }
        });
        setLabels(nextLabels);
      } else if (!labelsRef.current) {
        setLabels((prev) => (prev.length > 0 ? [] : prev));
      }
    };
    animate();

    return () => {
      if (sceneDataRef.current.frameId) cancelAnimationFrame(sceneDataRef.current.frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [onSelectAtom, onSelectBond]);

  // Rebuild 3D geometry whenever graph or toggles change
  useEffect(() => {
    const { molGroup, camera, controls } = sceneDataRef.current;
    if (!molGroup || !camera || !controls) return;

    while (molGroup.children.length > 0) {
      const child = molGroup.children[0];
      molGroup.remove(child);
    }

    if (graph.crystalSpec) {
      // Crystal Lattice 3D Scene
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
          color: el.cpkColor,
          roughness: spec.crystalType === 'metallic' ? 0.22 : 0.32,
          metalness: spec.crystalType === 'metallic' ? 0.65 : 0.08,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(site.position.x, site.position.y, site.position.z);
        mesh.userData = { atomId: site.id, labelText: site.element };
        molGroup.add(mesh);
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
          color: cb.type === 'hbond' ? '#0f4c81' : '#94a3b8',
          transparent: cb.type !== 'covalent',
          opacity: cb.type === 'covalent' ? 0.92 : 0.42,
        });
        const mesh = new THREE.Mesh(geom, mat);
        mesh.position.copy(pA).add(pB).multiplyScalar(0.5);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
        molGroup.add(mesh);
      }

      if (showUnitCell) {
        // Draw primary unit cell wireframe box
        const boxGeo = new THREE.BoxGeometry(spec.aAngstrom, spec.bAngstrom, spec.cAngstrom);
        const edges = new THREE.EdgesGeometry(boxGeo);
        const line = new THREE.LineSegments(
          edges,
          new THREE.LineBasicMaterial({ color: '#0f4c81', transparent: true, opacity: 0.72 })
        );
        // Align wireframe with first cell if supercell=1
        molGroup.add(line);
      }

      camera.position.set(spec.aAngstrom * 1.45, spec.bAngstrom * 1.15, spec.cAngstrom * 1.75);
      controls.target.set(0, 0, 0);
      controls.update();
      return;
    }

    // Molecular / Polyatomic Ion 3D Scene
    const atomMap = new Map(graph.atoms.map((a) => [a.id, a]));
    const sp2NormalLookup = new Map<string, THREE.Vector3>();

    for (const atom of graph.atoms) {
      const el = getElementData(atom.element);
      const radius = atom.element === 'H' ? 0.24 : Math.max(0.32, Math.min(0.62, el.covalentRadiusPm / 195));
      const geo = new THREE.SphereGeometry(radius, 32, 24);
      const mat = new THREE.MeshStandardMaterial({
        color: el.cpkColor,
        roughness: 0.28,
        metalness: el.category === 'metal' ? 0.45 : 0.06,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(atom.position.x, atom.position.y, atom.position.z);
      mesh.userData = { atomId: atom.id, labelText: atom.element };
      molGroup.add(mesh);

      if (atom.id === selectedAtomId) {
        const ringGeo = new THREE.TorusGeometry(radius + 0.11, 0.025, 12, 36);
        const ringMat = new THREE.MeshBasicMaterial({ color: '#0f4c81' });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.copy(mesh.position);
        molGroup.add(ring);
      }

      if (showOrbitals && atom.lonePairVectors.length > 0) {
        for (const lpVec of atom.lonePairVectors) {
          molGroup.add(createLonePairLobe(atom.position, lpVec));
        }
      }

      // Compute sp2 p-orbital normal if atom has 2+ neighbors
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
        sp2NormalLookup.set(atom.id, pAxis);
        molGroup.add(createPOrbitalDumbbell(atom.position, pAxis));
      }
    }

    for (const bond of graph.bonds) {
      const a = atomMap.get(bond.from);
      const b = atomMap.get(bond.to);
      if (!a || !b) continue;
      const pA = new THREE.Vector3(a.position.x, a.position.y, a.position.z);
      const pB = new THREE.Vector3(b.position.x, b.position.y, b.position.z);
      const colA = new THREE.Color(getElementData(a.element).cpkColor);
      const colB = new THREE.Color(getElementData(b.element).cpkColor);
      addBondMeshes(molGroup, pA, pB, bond.order, colA, colB, bond.id, bond.id === selectedBondId);
    }

    // Optional molecular dipole arrow
    if (showDipole && graph.isPolar && graph.dipoleMagnitude > 0.2) {
      const d = new THREE.Vector3(graph.dipoleMoment.x, graph.dipoleMoment.y, graph.dipoleMoment.z).normalize();
      const arrowLen = Math.min(2.6, 1.2 + graph.dipoleMagnitude * 0.5);
      const origin = d.clone().multiplyScalar(-arrowLen * 0.5);
      const arrow = new THREE.ArrowHelper(d, origin, arrowLen, 0x0f4c81, 0.34, 0.18);
      molGroup.add(arrow);
    }

    // Fit camera comfortably to bounding box
    const box = new THREE.Box3().setFromObject(molGroup);
    const size = new THREE.Vector3();
    box.getSize(size);
    const maxDim = Math.max(2.5, size.x, size.y, size.z);
    camera.position.set(0, maxDim * 0.35, maxDim * 1.75);
    controls.target.set(0, 0, 0);
    controls.update();
  }, [graph, selectedAtomId, selectedBondId, showOrbitals, showDipole, showUnitCell]);

  if (webglError) {
    // Graceful 2D SVG projection fallback
    return (
      <div className="stage-canvas-wrap" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg viewBox="-4 -4 8 8" style={{ width: '100%', height: '100%', maxHeight: 480 }}>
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
                fill={getElementData(a.element).cpkColor}
                stroke={selectedAtomId === a.id ? '#0f4c81' : '#334155'}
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
    <div ref={mountRef} className="stage-canvas-wrap">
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
                transform: 'translate(-50%, -145%)',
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
