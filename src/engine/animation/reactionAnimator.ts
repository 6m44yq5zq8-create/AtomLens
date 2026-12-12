import type { BondOrder, Vec3 } from '../graph/types';
import type { ReactionResult, ReactionSpecies } from '../reactions/types';

export interface AnimatedAtomState {
  id: string;
  element: string;
  position: Vec3;
  speciesFormula: string;
  hybridizationBefore: string;
  hybridizationAfter: string;
  chargeDelta: number;
}

export interface AnimatedBondState {
  id: string;
  fromAtomId: string;
  toAtomId: string;
  order: BondOrder;
  status: 'persisted' | 'breaking' | 'forming' | 'order_changing';
  opacity: number;
  thicknessScale: number;
}

export interface ElectronShiftPacket {
  id: string;
  position: Vec3;
  opacity: number;
}

export interface EnergyPoint {
  progress: number;
  energyKj: number;
}

export interface ReactionAnimationFrame {
  progress: number; // 0..1
  phaseZh: string;
  phaseIndex: 0 | 1 | 2 | 3;
  atoms: AnimatedAtomState[];
  bonds: AnimatedBondState[];
  electronPackets: ElectronShiftPacket[];
  currentEnergyKj: number;
}

export interface ReactionTrajectory {
  reaction: ReactionResult;
  energyCurve: EnergyPoint[];
  transitionBarrierKj: number;
  sampleFrame: (progress: number) => ReactionAnimationFrame;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function lerpVec(a: Vec3, b: Vec3, t: number): Vec3 {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) };
}

interface PlacedAtomInstance {
  instId: string;
  origId: string;
  element: string;
  pos: Vec3;
  formula: string;
  hybridization: string;
  oxState: number;
}

interface PlacedBondInstance {
  instId: string;
  origId: string;
  fromInst: string;
  toInst: string;
  order: BondOrder;
}

function expandSpeciesSide(speciesList: ReactionSpecies[], xSign: -1 | 1, spreadScale = 1): {
  atoms: PlacedAtomInstance[];
  bonds: PlacedBondInstance[];
} {
  // Determine if stoichiometry can fit cleanly at exact ratios or reduced display scale
  const totalAtomsExact = speciesList.reduce(
    (sum, s) => sum + s.graph.atoms.length * s.coefficient,
    0
  );
  const useExactCoeffs = totalAtomsExact <= 42;

  const instances: Array<{ sp: ReactionSpecies; copyIdx: number }> = [];
  for (const sp of speciesList) {
    const copies = useExactCoeffs ? sp.coefficient : Math.min(2, sp.coefficient);
    for (let c = 0; c < copies; c++) {
      instances.push({ sp, copyIdx: c });
    }
  }

  const atoms: PlacedAtomInstance[] = [];
  const bonds: PlacedBondInstance[] = [];

  const nInst = instances.length;
  instances.forEach(({ sp, copyIdx }, idx) => {
    // Arrange molecules cleanly in space: left side (xSign = -1) or right side (xSign = +1)
    const yOffset = nInst === 1 ? 0 : (idx - (nInst - 1) / 2) * 2.5 * spreadScale;
    const xOffset = xSign * (nInst === 1 ? 1.8 : 2.1 + (idx % 2) * 0.6) * spreadScale;
    const zOffset = nInst > 2 ? ((idx % 2) - 0.5) * 1.1 : 0;

    const idMap = new Map<string, string>();
    for (const a of sp.graph.atoms) {
      const instId = `${xSign < 0 ? 'R' : 'P'}_${idx}_${copyIdx}_${a.id}`;
      idMap.set(a.id, instId);
      atoms.push({
        instId,
        origId: a.id,
        element: a.element,
        pos: {
          x: a.position.x + xOffset,
          y: a.position.y + yOffset,
          z: a.position.z + zOffset,
        },
        formula: sp.formula,
        hybridization: a.hybridization,
        oxState: a.oxidationState,
      });
    }
    for (const b of sp.graph.bonds) {
      const f = idMap.get(b.from);
      const t = idMap.get(b.to);
      if (f && t) {
        bonds.push({
          instId: `${xSign < 0 ? 'R' : 'P'}_${idx}_${copyIdx}_${b.id}`,
          origId: b.id,
          fromInst: f,
          toInst: t,
          order: b.order,
        });
      }
    }
  });

  return { atoms, bonds };
}

/**
 * Builds a continuous 3D trajectory directly from `ReactionResult` & `ReactionGraphDiff`.
 * Handles both ID-preserved organic graph transformations and general element-conserving atom matching.
 */
export function buildReactionTrajectory(reaction: ReactionResult): ReactionTrajectory {
  const ea = Math.max(20, reaction.activationEnergyKjMol || 45);
  const deltaH = reaction.deltaHKjMol || -40;
  const prodBaseEnergy = deltaH;
  const barrierPeak = Math.max(ea, deltaH + 25);

  const energyCurve: EnergyPoint[] = [];
  for (let i = 0; i <= 40; i++) {
    const p = i / 40;
    const baseLine = lerp(0, prodBaseEnergy, smoothstep(p));
    const bump = barrierPeak * Math.exp(-Math.pow((p - 0.48) / 0.19, 2));
    energyCurve.push({ progress: p, energyKj: Number((baseLine + bump).toFixed(1)) });
  }

  const computeEnergyAt = (t: number) => {
    const baseLine = lerp(0, prodBaseEnergy, smoothstep(t));
    const bump = barrierPeak * Math.exp(-Math.pow((t - 0.48) / 0.19, 2));
    return Number((baseLine + bump).toFixed(1));
  };

  if (!reaction.occurred || reaction.products.length === 0) {
    const rSide = expandSpeciesSide(reaction.reactants, 1, 0);
    return {
      reaction,
      energyCurve,
      transitionBarrierKj: barrierPeak,
      sampleFrame: (p) => ({
        progress: p,
        phaseZh: '未发生化学反应（活化能垒过高或热力学非自发）',
        phaseIndex: 0,
        atoms: rSide.atoms.map((a) => ({
          id: a.instId,
          element: a.element,
          position: a.pos,
          speciesFormula: a.formula,
          hybridizationBefore: a.hybridization,
          hybridizationAfter: a.hybridization,
          chargeDelta: 0,
        })),
        bonds: rSide.bonds.map((b) => ({
          id: b.instId,
          fromAtomId: b.fromInst,
          toAtomId: b.toInst,
          order: b.order,
          status: 'persisted',
          opacity: 1,
          thicknessScale: 1,
        })),
        electronPackets: [],
        currentEnergyKj: 0,
      }),
    };
  }

  const rSide = expandSpeciesSide(reaction.reactants, -1, 1.0);
  const pSide = expandSpeciesSide(reaction.products, 1, 1.0);

  // Pair atoms between reactant complex and product complex:
  // 1) Exact original ID match (when atomIdMappingPreserved is true!)
  // 2) Greedy element match minimizing spatial distance
  const pairs: Array<{ r: PlacedAtomInstance; p?: PlacedAtomInstance }> = [];
  const usedP = new Set<string>();
  const usedR = new Set<string>();

  if (reaction.graphDiff.atomIdMappingPreserved) {
    for (const ra of rSide.atoms) {
      const matchP = pSide.atoms.find(
        (pa) => !usedP.has(pa.instId) && pa.origId === ra.origId && pa.element === ra.element
      );
      if (matchP) {
        usedR.add(ra.instId);
        usedP.add(matchP.instId);
        pairs.push({ r: ra, p: matchP });
      }
    }
  }

  // Element-wise nearest pairing for remaining atoms
  for (const ra of rSide.atoms) {
    if (usedR.has(ra.instId)) continue;
    let bestP: PlacedAtomInstance | undefined;
    let bestDist = Infinity;
    for (const pa of pSide.atoms) {
      if (usedP.has(pa.instId) || pa.element !== ra.element) continue;
      const d = Math.hypot(pa.pos.x - ra.pos.x, pa.pos.y - ra.pos.y, pa.pos.z - ra.pos.z);
      if (d < bestDist) {
        bestDist = d;
        bestP = pa;
      }
    }
    if (bestP) {
      usedR.add(ra.instId);
      usedP.add(bestP.instId);
      pairs.push({ r: ra, p: bestP });
    } else {
      usedR.add(ra.instId);
      pairs.push({ r: ra, p: undefined });
    }
  }

  // Any unmatched product atoms (e.g. if reactant stoichiometry was reduced)
  const unmatchedP = pSide.atoms.filter((pa) => !usedP.has(pa.instId));

  // Build map from reactant instId -> unified trajectory atom ID, and product instId -> unified ID
  const unifiedMapR = new Map<string, string>();
  const unifiedMapP = new Map<string, string>();
  const trajectoryAtoms: Array<{
    id: string;
    element: string;
    startPos: Vec3;
    tsPos: Vec3;
    endPos: Vec3;
    formula: string;
    hybBefore: string;
    hybAfter: string;
    chargeDelta: number;
  }> = [];

  pairs.forEach((pair, idx) => {
    const uid = `traj_${idx}`;
    unifiedMapR.set(pair.r.instId, uid);
    if (pair.p) unifiedMapP.set(pair.p.instId, uid);

    const start = pair.r.pos;
    const end = pair.p ? pair.p.pos : { x: pair.r.pos.x + 3.2, y: pair.r.pos.y, z: pair.r.pos.z };
    // Transition state brings fragments together near origin (compressed x)
    const mid = lerpVec(start, end, 0.5);
    const tsPos = { x: mid.x * 0.45, y: mid.y * 0.72, z: mid.z * 0.72 };

    trajectoryAtoms.push({
      id: uid,
      element: pair.r.element,
      startPos: start,
      tsPos,
      endPos: end,
      formula: pair.r.formula,
      hybBefore: pair.r.hybridization,
      hybAfter: pair.p ? pair.p.hybridization : pair.r.hybridization,
      chargeDelta: pair.p ? pair.p.oxState - pair.r.oxState : 0,
    });
  });

  unmatchedP.forEach((pa, idx) => {
    const uid = `traj_extra_${idx}`;
    unifiedMapP.set(pa.instId, uid);
    trajectoryAtoms.push({
      id: uid,
      element: pa.element,
      startPos: { x: -2.4, y: pa.pos.y, z: pa.pos.z },
      tsPos: { x: 0, y: pa.pos.y * 0.7, z: pa.pos.z * 0.7 },
      endPos: pa.pos,
      formula: pa.formula,
      hybBefore: pa.hybridization,
      hybAfter: pa.hybridization,
      chargeDelta: 0,
    });
  });

  // Classify unified bonds: persisted, breaking, forming, order_changing
  interface UnifiedBondSpec {
    id: string;
    uFrom: string;
    uTo: string;
    rOrder?: BondOrder;
    pOrder?: BondOrder;
    status: AnimatedBondState['status'];
  }
  const bondMap = new Map<string, UnifiedBondSpec>();
  const pairKey = (a: string, b: string) => (a < b ? `${a}__${b}` : `${b}__${a}`);

  for (const rb of rSide.bonds) {
    const uA = unifiedMapR.get(rb.fromInst);
    const uB = unifiedMapR.get(rb.toInst);
    if (!uA || !uB) continue;
    const k = pairKey(uA, uB);
    bondMap.set(k, {
      id: `ub_${k}`,
      uFrom: uA,
      uTo: uB,
      rOrder: rb.order,
      status: 'breaking',
    });
  }
  for (const pb of pSide.bonds) {
    const uA = unifiedMapP.get(pb.fromInst);
    const uB = unifiedMapP.get(pb.toInst);
    if (!uA || !uB) continue;
    const k = pairKey(uA, uB);
    const existing = bondMap.get(k);
    if (existing) {
      existing.pOrder = pb.order;
      existing.status = existing.rOrder === pb.order ? 'persisted' : 'order_changing';
    } else {
      bondMap.set(k, {
        id: `ub_${k}`,
        uFrom: uA,
        uTo: uB,
        pOrder: pb.order,
        status: 'forming',
      });
    }
  }
  const unifiedBonds = Array.from(bondMap.values());

  // Fallback electron shift anchors (breaking bonds -> forming bonds)
  const breakingList = unifiedBonds.filter((b) => b.status === 'breaking' || b.status === 'order_changing');
  const formingList = unifiedBonds.filter((b) => b.status === 'forming' || b.status === 'order_changing');

  const sampleFrame = (rawProgress: number): ReactionAnimationFrame => {
    const t = Math.max(0, Math.min(1, rawProgress));
    let phaseIndex: 0 | 1 | 2 | 3 = 0;
    let phaseZh = '阶段 I · 反应物分子碰撞趋近';
    if (t >= 0.25 && t < 0.55) {
      phaseIndex = 1;
      phaseZh = '阶段 II · 过渡态活化络合物与电子云重排';
    } else if (t >= 0.55 && t < 0.85) {
      phaseIndex = 2;
      phaseZh = '阶段 III · 旧键断裂与新键形成 (杂化构型重塑)';
    } else if (t >= 0.85) {
      phaseIndex = 3;
      phaseZh = '阶段 IV · 产物分子弛豫与分离';
    }

    // Smooth piecewise interpolation: start (0) -> ts (0.48) -> end (1.0)
    const atomPosMap = new Map<string, Vec3>();
    const atoms: AnimatedAtomState[] = trajectoryAtoms.map((ta) => {
      let pos: Vec3;
      if (t <= 0.48) {
        const localT = smoothstep(t / 0.48);
        pos = lerpVec(ta.startPos, ta.tsPos, localT);
      } else {
        const localT = smoothstep((t - 0.48) / 0.52);
        pos = lerpVec(ta.tsPos, ta.endPos, localT);
      }
      atomPosMap.set(ta.id, pos);
      return {
        id: ta.id,
        element: ta.element,
        position: pos,
        speciesFormula: ta.formula,
        hybridizationBefore: ta.hybBefore,
        hybridizationAfter: ta.hybAfter,
        chargeDelta: ta.chargeDelta,
      };
    });

    const bonds: AnimatedBondState[] = [];
    for (const ub of unifiedBonds) {
      if (ub.status === 'persisted') {
        bonds.push({
          id: ub.id,
          fromAtomId: ub.uFrom,
          toAtomId: ub.uTo,
          order: ub.rOrder!,
          status: 'persisted',
          opacity: 1,
          thicknessScale: 1,
        });
      } else if (ub.status === 'breaking') {
        // Alive until 0.35, stretches & fades from 0.35 to 0.70
        const fade = t < 0.32 ? 1 : t > 0.68 ? 0 : 1 - smoothstep((t - 0.32) / 0.36);
        if (fade > 0.02) {
          bonds.push({
            id: ub.id,
            fromAtomId: ub.uFrom,
            toAtomId: ub.uTo,
            order: ub.rOrder!,
            status: 'breaking',
            opacity: fade,
            thicknessScale: 0.4 + 0.6 * fade,
          });
        }
      } else if (ub.status === 'forming') {
        // Appears from 0.38 to 0.78
        const grow = t < 0.36 ? 0 : t > 0.78 ? 1 : smoothstep((t - 0.36) / 0.42);
        if (grow > 0.02) {
          bonds.push({
            id: ub.id,
            fromAtomId: ub.uFrom,
            toAtomId: ub.uTo,
            order: ub.pOrder!,
            status: 'forming',
            opacity: grow,
            thicknessScale: 0.4 + 0.6 * grow,
          });
        }
      } else {
        // order_changing (e.g. C=C -> C-C or C-O -> C=O)
        const switched = t >= 0.52;
        bonds.push({
          id: ub.id,
          fromAtomId: ub.uFrom,
          toAtomId: ub.uTo,
          order: switched ? ub.pOrder! : ub.rOrder!,
          status: 'order_changing',
          opacity: 1,
          thicknessScale: 0.85 + 0.15 * Math.cos((t - 0.52) * Math.PI),
        });
      }
    }

    // Electron cloud shift packets flowing during TS / bond redistribution window [0.22, 0.78]
    const electronPackets: ElectronShiftPacket[] = [];
    if (t >= 0.22 && t <= 0.78) {
      const eT = smoothstep((t - 0.22) / 0.56);
      const count = Math.max(1, Math.min(4, Math.max(breakingList.length, formingList.length)));
      for (let i = 0; i < count; i++) {
        const bSrc = breakingList[i % Math.max(1, breakingList.length)];
        const bDst = formingList[i % Math.max(1, formingList.length)];
        const pSrc = bSrc
          ? lerpVec(atomPosMap.get(bSrc.uFrom)!, atomPosMap.get(bSrc.uTo)!, 0.5)
          : { x: -0.9, y: (i - 0.5) * 0.6, z: 0 };
        const pDst = bDst
          ? lerpVec(atomPosMap.get(bDst.uFrom)!, atomPosMap.get(bDst.uTo)!, 0.5)
          : { x: 0.9, y: (i - 0.5) * 0.6, z: 0 };
        const ctrl = {
          x: (pSrc.x + pDst.x) * 0.5,
          y: (pSrc.y + pDst.y) * 0.5 + 0.65 * (i % 2 === 0 ? 1 : -1),
          z: (pSrc.z + pDst.z) * 0.5 + 0.45,
        };
        const omt = 1 - eT;
        const pos = {
          x: omt * omt * pSrc.x + 2 * omt * eT * ctrl.x + eT * eT * pDst.x,
          y: omt * omt * pSrc.y + 2 * omt * eT * ctrl.y + eT * eT * pDst.y,
          z: omt * omt * pSrc.z + 2 * omt * eT * ctrl.z + eT * eT * pDst.z,
        };
        electronPackets.push({
          id: `ep_${i}`,
          position: pos,
          opacity: Math.sin(eT * Math.PI),
        });
      }
    }

    return {
      progress: t,
      phaseZh,
      phaseIndex,
      atoms,
      bonds,
      electronPackets,
      currentEnergyKj: computeEnergyAt(t),
    };
  };

  return {
    reaction,
    energyCurve,
    transitionBarrierKj: barrierPeak,
    sampleFrame,
  };
}
