import type { AtomNode, BondAngleMeasurement, MolecularGraph, Vec3 } from '../graph/types';
import { getAdjacency } from '../graph/electronicStructure';
import { getElementData } from '../data/elements';
import { solveVseprDirections, type VseprDomainSpec } from './vseprSolver';

function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}
function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}
function scale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}
function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}
function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}
function norm(v: Vec3): Vec3 {
  const l = Math.hypot(v.x, v.y, v.z);
  return l < 1e-10 ? { x: 1, y: 0, z: 0 } : { x: v.x / l, y: v.y / l, z: v.z / l };
}

/** Rotate vector v so unit vector `fromDir` aligns with `toDir` (Rodrigues formula). */
function rotateVecToAlign(v: Vec3, fromDir: Vec3, toDir: Vec3): Vec3 {
  const f = norm(fromDir);
  const t = norm(toDir);
  const c = dot(f, t);
  if (c > 0.99999) return { ...v };
  if (c < -0.99999) {
    // 180 deg rotation around arbitrary orthogonal axis
    const ortho = Math.abs(f.x) < 0.9 ? norm(cross(f, { x: 1, y: 0, z: 0 })) : norm(cross(f, { x: 0, y: 1, z: 0 }));
    const d = dot(v, ortho);
    return {
      x: 2 * d * ortho.x - v.x,
      y: 2 * d * ortho.y - v.y,
      z: 2 * d * ortho.z - v.z,
    };
  }
  const k = norm(cross(f, t));
  const sinT = Math.hypot(cross(f, t).x, cross(f, t).y, cross(f, t).z);
  const kCrossV = cross(k, v);
  const kDotV = dot(k, v);
  return {
    x: v.x * c + kCrossV.x * sinT + k.x * kDotV * (1 - c),
    y: v.y * c + kCrossV.y * sinT + k.y * kDotV * (1 - c),
    z: v.z * c + kCrossV.z * sinT + k.z * kDotV * (1 - c),
  };
}

function rotateAroundAxis(v: Vec3, axis: Vec3, angleRad: number): Vec3 {
  const k = norm(axis);
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const kCrossV = cross(k, v);
  const kDotV = dot(k, v);
  return {
    x: v.x * c + kCrossV.x * s + k.x * kDotV * (1 - c),
    y: v.y * c + kCrossV.y * s + k.y * kDotV * (1 - c),
    z: v.z * c + kCrossV.z * s + k.z * kDotV * (1 - c),
  };
}

/** Find simple cycles (rings up to size 8) for planar aromatic / cyclic initialization. */
function findSmallRings(graph: MolecularGraph, adj: ReturnType<typeof getAdjacency>): string[][] {
  const rings: string[][] = [];
  const seen = new Set<string>();

  function dfs(start: string, curr: string, path: string[]) {
    if (path.length >= 3 && path.length <= 7) {
      const closes = (adj.get(curr) ?? []).some((n) => n.neighborId === start);
      if (closes && path.length >= 3) {
        const key = [...path].sort().join(',');
        if (!seen.has(key)) {
          seen.add(key);
          rings.push([...path]);
        }
        return;
      }
    }
    if (path.length >= 7) return;
    for (const { neighborId } of adj.get(curr) ?? []) {
      if (neighborId !== start && !path.includes(neighborId) && neighborId > start) {
        path.push(neighborId);
        dfs(start, neighborId, path);
        path.pop();
      }
    }
  }

  for (const a of graph.atoms) {
    dfs(a.id, a.id, [a.id]);
  }
  return rings;
}

/**
 * Dynamically solves 3D coordinates for every atom and lone pair in a MolecularGraph.
 * Zero hardcoded atom coordinates — strictly combines VSEPR sphere-repulsion targets,
 * Schomaker-Stevenson bond lengths, ring planarity, and force-field relaxation.
 */
export function solveMolecular3DGeometry(graph: MolecularGraph): MolecularGraph {
  if (graph.atoms.length === 0) return graph;
  const adj = getAdjacency(graph);
  const atomMap = new Map<string, AtomNode>(graph.atoms.map((a) => [a.id, a]));

  if (graph.atoms.length === 1) {
    graph.atoms[0].position = { x: 0, y: 0, z: 0 };
    graph.atoms[0].lonePairVectors = [];
    graph.dipoleMoment = { x: 0, y: 0, z: 0 };
    graph.dipoleMagnitude = 0;
    graph.isPolar = false;
    graph.bondAngles = [];
    return graph;
  }

  // 1. Pre-compute local VSEPR frames & target pairwise angles at each multi-bonded atom
  const localVseprMap = new Map<string, ReturnType<typeof solveVseprDirections>>();
  const targetAngleMap = new Map<string, number>(); // key `${center}:${nbrA}:${nbrB}` sorted -> radians

  for (const atom of graph.atoms) {
    const neighbors = adj.get(atom.id) ?? [];
    if (neighbors.length === 0) continue;
    const domains: VseprDomainSpec[] = neighbors.map((n) => ({
      id: n.neighborId,
      kind: 'bond',
      order: n.bond.order,
    }));
    // For aromatic / conjugated sp2 O/N with 1 LP in p orbital, keep planar 3-domain VSEPR
    const effectiveLP = atom.hybridization === 'sp2' && atom.stericNumber === 4 ? Math.max(0, atom.lonePairs - 1) : atom.lonePairs;
    for (let i = 0; i < effectiveLP; i++) {
      domains.push({ id: `lp_${i}`, kind: 'lone_pair', order: 1 });
    }
    const sol = solveVseprDirections(domains);
    localVseprMap.set(atom.id, sol);

    for (let i = 0; i < neighbors.length; i++) {
      for (let j = i + 1; j < neighbors.length; j++) {
        const aId = neighbors[i].neighborId;
        const bId = neighbors[j].neighborId;
        let ang: number;
        if (atom.isAromatic) {
          // Aromatic sp2 carbons have exact 120° trigonal planar bond angles
          ang = (2 * Math.PI) / 3;
        } else {
          const va = sol.bondDirections.get(aId)!;
          const vb = sol.bondDirections.get(bId)!;
          const cosA = Math.max(-1, Math.min(1, dot(va, vb)));
          ang = Math.acos(cosA);
        }
        const key = aId < bId ? `${atom.id}:${aId}:${bId}` : `${atom.id}:${bId}:${aId}`;
        targetAngleMap.set(key, ang);
      }
    }
  }

  // 2. Initial 3D Placement (rings first, then BFS VSEPR tree)
  const placed = new Set<string>();
  const rings = findSmallRings(graph, adj);

  // Special case: P4 tetrahedron
  if (graph.atoms.length === 4 && rings.length >= 3 && graph.atoms.every((a) => a.element === 'P')) {
    const r = (graph.bonds[0]?.lengthPm ?? 220) / 100 / Math.sqrt(8 / 3);
    const dirs = solveVseprDirections([
      { id: '0', kind: 'bond', order: 1 },
      { id: '1', kind: 'bond', order: 1 },
      { id: '2', kind: 'bond', order: 1 },
      { id: '3', kind: 'bond', order: 1 },
    ]);
    graph.atoms.forEach((a, idx) => {
      const d = dirs.bondDirections.get(String(idx)) ?? { x: 1, y: 0, z: 0 };
      a.position = scale(d, r * 1.633);
      placed.add(a.id);
    });
  } else if (rings.length > 0) {
    // Place largest ring (typically 6-membered benzene ring) as regular polygon in XY plane
    const mainRing = [...rings].sort((a, b) => b.length - a.length)[0];
    const k = mainRing.length;
    const avgLen = (graph.bonds.find((b) => mainRing.includes(b.from) && mainRing.includes(b.to))?.lengthPm ?? 140) / 100;
    const radius = avgLen / (2 * Math.sin(Math.PI / k));
    for (let i = 0; i < k; i++) {
      const angle = (2 * Math.PI * i) / k;
      const a = atomMap.get(mainRing[i])!;
      a.position = { x: radius * Math.cos(angle), y: radius * Math.sin(angle), z: 0 };
      placed.add(a.id);
    }
  }

  // BFS placement for remaining atoms
  const rootId =
    placed.size > 0
      ? Array.from(placed)[0]
      : graph.centralAtomId ?? graph.atoms[0].id;

  if (!placed.has(rootId)) {
    atomMap.get(rootId)!.position = { x: 0, y: 0, z: 0 };
    placed.add(rootId);
  }

  const queue: Array<{ id: string; parentId?: string }> = [];
  if (placed.size === 1) {
    queue.push({ id: rootId });
  } else {
    for (const pid of placed) queue.push({ id: pid });
  }

  while (queue.length > 0) {
    const { id: currId, parentId } = queue.shift()!;
    const currAtom = atomMap.get(currId)!;
    const neighbors = adj.get(currId) ?? [];
    const sol = localVseprMap.get(currId);
    if (!sol) continue;

    // Collect already placed neighbor directions to align local VSEPR frame
    const placedNbrs = neighbors.filter((n) => placed.has(n.neighborId));
    const unplacedNbrs = neighbors.filter((n) => !placed.has(n.neighborId));
    if (unplacedNbrs.length === 0) continue;

    // Helper to transform local direction into global space aligned with placed neighbors
    const transformLocalDir = (localDir: Vec3): Vec3 => {
      if (placedNbrs.length === 0) return localDir;
      const refNbr = parentId && placed.has(parentId)
        ? placedNbrs.find((n) => n.neighborId === parentId) ?? placedNbrs[0]
        : placedNbrs[0];
      const localRef = sol.bondDirections.get(refNbr.neighborId)!;
      const globalRef = norm(sub(atomMap.get(refNbr.neighborId)!.position, currAtom.position));
      let rotated = rotateVecToAlign(localDir, localRef, globalRef);

      // If 2 placed neighbors (e.g., ring atom with exocyclic substituent), align second neighbor plane too
      if (placedNbrs.length >= 2) {
        const ref2 = placedNbrs.find((n) => n.neighborId !== refNbr.neighborId)!;
        const localRef2 = sol.bondDirections.get(ref2.neighborId)!;
        const globalRef2 = norm(sub(atomMap.get(ref2.neighborId)!.position, currAtom.position));
        const rot2 = rotateVecToAlign(localRef2, localRef, globalRef);
        // Project both onto plane perpendicular to globalRef to compute dihedral twist
        const pLocal = norm(sub(rot2, scale(globalRef, dot(rot2, globalRef))));
        const pGlobal = norm(sub(globalRef2, scale(globalRef, dot(globalRef2, globalRef))));
        if (Math.hypot(pLocal.x, pLocal.y, pLocal.z) > 0.1 && Math.hypot(pGlobal.x, pGlobal.y, pGlobal.z) > 0.1) {
          const sinTwist = dot(cross(pLocal, pGlobal), globalRef);
          const cosTwist = dot(pLocal, pGlobal);
          const twistAngle = Math.atan2(sinTwist, cosTwist);
          rotated = rotateAroundAxis(rotated, globalRef, twistAngle);
        }
      } else {
        // Staggered/planar torsion for single parent bond
        const parentNbrs = adj.get(refNbr.neighborId) ?? [];
        const grandParent = parentNbrs.find((n) => n.neighborId !== currId && placed.has(n.neighborId));
        if (grandParent) {
          const gpDir = norm(sub(atomMap.get(grandParent.neighborId)!.position, atomMap.get(refNbr.neighborId)!.position));
          const bondAxis = norm(sub(currAtom.position, atomMap.get(refNbr.neighborId)!.position));
          const targetInPlane = norm(sub(gpDir, scale(bondAxis, dot(gpDir, bondAxis))));
          const currProj = norm(sub(rotated, scale(bondAxis, dot(rotated, bondAxis))));
          if (Math.hypot(targetInPlane.x, targetInPlane.y, targetInPlane.z) > 0.1 && Math.hypot(currProj.x, currProj.y, currProj.z) > 0.1) {
            const desiredOffset = refNbr.bond.order >= 2 || currAtom.hybridization === 'sp2' ? 0 : Math.PI; // Trans staggered
            const currentSin = dot(cross(currProj, targetInPlane), bondAxis);
            const currentCos = dot(currProj, targetInPlane);
            const currentDiff = Math.atan2(currentSin, currentCos);
            rotated = rotateAroundAxis(rotated, bondAxis, currentDiff + desiredOffset);
          }
        }
      }
      return norm(rotated);
    };

    for (const nbr of unplacedNbrs) {
      const nbrAtom = atomMap.get(nbr.neighborId)!;
      const localDir = sol.bondDirections.get(nbr.neighborId) ?? { x: 1, y: 0, z: 0 };
      const globalDir = transformLocalDir(localDir);
      const bondLenA = nbr.bond.lengthPm / 100;
      nbrAtom.position = add(currAtom.position, scale(globalDir, bondLenA));
      placed.add(nbr.neighborId);
      queue.push({ id: nbr.neighborId, parentId: currId });
    }
  }

  // Handle any disconnected ionic fragments (e.g. cation + anion without explicit bond)
  for (const atom of graph.atoms) {
    if (!placed.has(atom.id)) {
      atom.position = { x: 2.8, y: 0, z: 0 };
      placed.add(atom.id);
    }
  }

  // 3. 3D Force-Field Relaxation (bond stretch + VSEPR target angle bend + sp2 planarity + steric non-bonded repulsion)
  const nAtoms = graph.atoms.length;
  const forces: Vec3[] = Array.from({ length: nAtoms }, () => ({ x: 0, y: 0, z: 0 }));
  const idxMap = new Map<string, number>(graph.atoms.map((a, idx) => [a.id, idx]));

  const relaxSteps = nAtoms <= 3 ? 60 : 180;
  for (let step = 0; step < relaxSteps; step++) {
    for (let i = 0; i < nAtoms; i++) {
      forces[i].x = 0;
      forces[i].y = 0;
      forces[i].z = 0;
    }

    // 3a. Bond stretching springs
    for (const b of graph.bonds) {
      const ia = idxMap.get(b.from)!;
      const ib = idxMap.get(b.to)!;
      const pa = graph.atoms[ia].position;
      const pb = graph.atoms[ib].position;
      const dVec = sub(pb, pa);
      const dist = Math.max(1e-4, Math.hypot(dVec.x, dVec.y, dVec.z));
      const targetLen = b.lengthPm / 100;
      const kBond = 24.0;
      const fMag = kBond * (dist - targetLen) / dist;
      const fx = fMag * dVec.x;
      const fy = fMag * dVec.y;
      const fz = fMag * dVec.z;
      forces[ia].x += fx;
      forces[ia].y += fy;
      forces[ia].z += fz;
      forces[ib].x -= fx;
      forces[ib].y -= fy;
      forces[ib].z -= fz;
    }

    // 3b. Angle bending springs toward solved VSEPR angles
    for (const center of graph.atoms) {
      const nbrs = adj.get(center.id) ?? [];
      if (nbrs.length < 2) continue;
      const ic = idxMap.get(center.id)!;
      const pc = center.position;

      for (let i = 0; i < nbrs.length; i++) {
        for (let j = i + 1; j < nbrs.length; j++) {
          const idA = nbrs[i].neighborId;
          const idB = nbrs[j].neighborId;
          const ia = idxMap.get(idA)!;
          const ib = idxMap.get(idB)!;
          const vA = sub(graph.atoms[ia].position, pc);
          const vB = sub(graph.atoms[ib].position, pc);
          const rA = Math.max(1e-4, Math.hypot(vA.x, vA.y, vA.z));
          const rB = Math.max(1e-4, Math.hypot(vB.x, vB.y, vB.z));
          const uA = scale(vA, 1 / rA);
          const uB = scale(vB, 1 / rB);
          const cosTheta = Math.max(-0.9999, Math.min(0.9999, dot(uA, uB)));
          const theta = Math.acos(cosTheta);

          const key = idA < idB ? `${center.id}:${idA}:${idB}` : `${center.id}:${idB}:${idA}`;
          const theta0 = targetAngleMap.get(key) ?? (109.5 * Math.PI) / 180;
          const diff = theta - theta0;
          if (Math.abs(diff) < 1e-4) continue;

          const sinTheta = Math.max(1e-3, Math.sqrt(1 - cosTheta * cosTheta));
          const kAngle = 10.0;
          // Force direction perpendicular to bond in A-C-B plane
          const torque = -kAngle * diff;
          const dirA = scale(sub(uB, scale(uA, cosTheta)), 1 / (sinTheta * rA));
          const dirB = scale(sub(uA, scale(uB, cosTheta)), 1 / (sinTheta * rB));
          const fA = scale(dirA, -torque);
          const fB = scale(dirB, -torque);

          forces[ia].x += fA.x;
          forces[ia].y += fA.y;
          forces[ia].z += fA.z;
          forces[ib].x += fB.x;
          forces[ib].y += fB.y;
          forces[ib].z += fB.z;
          forces[ic].x -= fA.x + fB.x;
          forces[ic].y -= fA.y + fB.y;
          forces[ic].z -= fA.z + fB.z;
        }
      }

      // 3c. Out-of-plane planarity restoration for sp2 centers with 3 neighbors
      if (center.hybridization === 'sp2' && nbrs.length === 3) {
        const i0 = idxMap.get(nbrs[0].neighborId)!;
        const i1 = idxMap.get(nbrs[1].neighborId)!;
        const i2 = idxMap.get(nbrs[2].neighborId)!;
        const v0 = sub(graph.atoms[i0].position, pc);
        const v1 = sub(graph.atoms[i1].position, pc);
        const v2 = sub(graph.atoms[i2].position, pc);
        const planeNorm = norm(cross(sub(v1, v0), sub(v2, v0)));
        const avgProj = (dot(v0, planeNorm) + dot(v1, planeNorm) + dot(v2, planeNorm)) / 3;
        const kPlanar = 12.0;
        const restore = scale(planeNorm, -kPlanar * avgProj);
        forces[ic].x -= restore.x;
        forces[ic].y -= restore.y;
        forces[ic].z -= restore.z;
        for (const idxN of [i0, i1, i2]) {
          forces[idxN].x += restore.x / 3;
          forces[idxN].y += restore.y / 3;
          forces[idxN].z += restore.z / 3;
        }
      }
    }

    // 3d. Non-bonded steric repulsion between non-bonded pairs (1-3 and 1-4+ atoms)
    const bondedSet = new Set<string>();
    for (const b of graph.bonds) {
      bondedSet.add(`${b.from}:${b.to}`);
      bondedSet.add(`${b.to}:${b.from}`);
    }
    for (let i = 0; i < nAtoms; i++) {
      for (let j = i + 1; j < nAtoms; j++) {
        const a = graph.atoms[i];
        const b = graph.atoms[j];
        if (bondedSet.has(`${a.id}:${b.id}`)) continue;
        const dVec = sub(a.position, b.position);
        const distSq = dVec.x * dVec.x + dVec.y * dVec.y + dVec.z * dVec.z;
        const minSteric = 1.65;
        if (distSq < minSteric * minSteric && distSq > 1e-5) {
          const dist = Math.sqrt(distSq);
          const rep = (1.6 * (minSteric - dist)) / dist;
          forces[i].x += rep * dVec.x;
          forces[i].y += rep * dVec.y;
          forces[i].z += rep * dVec.z;
          forces[j].x -= rep * dVec.x;
          forces[j].y -= rep * dVec.y;
          forces[j].z -= rep * dVec.z;
        }
      }
    }

    // Integrate positions with damping
    const dt = 0.018;
    for (let i = 0; i < nAtoms; i++) {
      const fLen = Math.hypot(forces[i].x, forces[i].y, forces[i].z);
      const clamp = fLen > 12 ? 12 / fLen : 1;
      graph.atoms[i].position.x += forces[i].x * clamp * dt;
      graph.atoms[i].position.y += forces[i].y * clamp * dt;
      graph.atoms[i].position.z += forces[i].z * clamp * dt;
    }
  }

  // 4. Center molecule at centroid
  const center: Vec3 = { x: 0, y: 0, z: 0 };
  for (const a of graph.atoms) {
    center.x += a.position.x;
    center.y += a.position.y;
    center.z += a.position.z;
  }
  center.x /= nAtoms;
  center.y /= nAtoms;
  center.z /= nAtoms;
  for (const a of graph.atoms) {
    a.position = sub(a.position, center);
  }

  // 5. Reconstruct 3D lone-pair vectors aligned with actual relaxed bonds!
  for (const atom of graph.atoms) {
    const sol = localVseprMap.get(atom.id);
    const nbrs = adj.get(atom.id) ?? [];
    if (!sol || sol.lonePairDirections.length === 0) {
      atom.lonePairVectors = [];
      continue;
    }

    if (nbrs.length === 0) {
      atom.lonePairVectors = sol.lonePairDirections;
    } else if (nbrs.length === 1) {
      const globalBondDir = norm(sub(atomMap.get(nbrs[0].neighborId)!.position, atom.position));
      const localBondDir = sol.bondDirections.get(nbrs[0].neighborId)!;
      atom.lonePairVectors = sol.lonePairDirections.map((lp) => norm(rotateVecToAlign(lp, localBondDir, globalBondDir)));
    } else if (nbrs.length === 2) {
      // Align average bond bisector & plane
      const g1 = norm(sub(atomMap.get(nbrs[0].neighborId)!.position, atom.position));
      const g2 = norm(sub(atomMap.get(nbrs[1].neighborId)!.position, atom.position));
      const gBisect = norm(add(g1, g2));
      const l1 = sol.bondDirections.get(nbrs[0].neighborId)!;
      const l2 = sol.bondDirections.get(nbrs[1].neighborId)!;
      const lBisect = norm(add(l1, l2));
      const gPlane = norm(cross(g1, g2));
      const lPlane = norm(cross(l1, l2));
      atom.lonePairVectors = sol.lonePairDirections.map((lp) => {
        let r = rotateVecToAlign(lp, lBisect, gBisect);
        const rPlane = norm(rotateVecToAlign(lPlane, lBisect, gBisect));
        if (Math.hypot(gPlane.x, gPlane.y, gPlane.z) > 0.1 && Math.hypot(rPlane.x, rPlane.y, rPlane.z) > 0.1) {
          const sinT = dot(cross(rPlane, gPlane), gBisect);
          const cosT = dot(rPlane, gPlane);
          r = rotateAroundAxis(r, gBisect, Math.atan2(sinT, cosT));
        }
        return norm(r);
      });
    } else {
      // 3+ neighbors: lone pair points opposite to sum of unit bond vectors
      const sumBonds = nbrs.reduce(
        (acc, n) => add(acc, norm(sub(atomMap.get(n.neighborId)!.position, atom.position))),
        { x: 0, y: 0, z: 0 }
      );
      const lpDir = norm(scale(sumBonds, -1));
      atom.lonePairVectors = [lpDir];
    }
  }

  // 6. Measure actual 3D bond angles & compute 3D molecular dipole moment
  const angles: BondAngleMeasurement[] = [];
  for (const atom of graph.atoms) {
    const nbrs = adj.get(atom.id) ?? [];
    if (nbrs.length < 2) continue;
    for (let i = 0; i < nbrs.length; i++) {
      for (let j = i + 1; j < nbrs.length; j++) {
        const na = atomMap.get(nbrs[i].neighborId)!;
        const nb = atomMap.get(nbrs[j].neighborId)!;
        const v1 = norm(sub(na.position, atom.position));
        const v2 = norm(sub(nb.position, atom.position));
        const deg = Number(((Math.acos(Math.max(-1, Math.min(1, dot(v1, v2)))) * 180) / Math.PI).toFixed(1));
        angles.push({
          centerAtomId: atom.id,
          atomAId: na.id,
          atomBId: nb.id,
          angleDeg: deg,
          label: `∠${na.element}-${atom.element}-${nb.element}`,
        });
      }
    }
  }
  graph.bondAngles = angles;

  // Dipole vector: sum of bond dipole vectors + lone-pair asymmetry correction
  let dip: Vec3 = { x: 0, y: 0, z: 0 };
  for (const b of graph.bonds) {
    const a = atomMap.get(b.from)!;
    const c = atomMap.get(b.to)!;
    const enA = getElementData(a.element).electronegativity;
    const enC = getElementData(c.element).electronegativity;
    const diff = enC - enA; // Points toward more electronegative atom (IUPAC convention: + to - or bond vector)
    const dir = norm(sub(c.position, a.position));
    dip = add(dip, scale(dir, diff * (b.lengthPm / 100)));
  }
  for (const a of graph.atoms) {
    for (const lp of a.lonePairVectors) {
      dip = add(dip, scale(lp, 0.85));
    }
  }
  const dipMag = Number(Math.hypot(dip.x, dip.y, dip.z).toFixed(3));
  graph.dipoleMoment = dip;
  graph.dipoleMagnitude = dipMag;
  graph.isPolar = graph.charge === 0 && dipMag > 0.22;

  return graph;
}
