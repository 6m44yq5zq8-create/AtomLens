import type {
  BondEdge,
  CrystalType,
  Hybridization,
  MolecularGraph,
} from './types';
import { getElementData } from '../data/elements';
import { computeBondEnergy, computeBondLengthPm } from '../data/bondParams';

export function getAdjacency(graph: Pick<MolecularGraph, 'atoms' | 'bonds'>): Map<string, Array<{ neighborId: string; bond: BondEdge }>> {
  const adj = new Map<string, Array<{ neighborId: string; bond: BondEdge }>>();
  for (const a of graph.atoms) adj.set(a.id, []);
  for (const b of graph.bonds) {
    adj.get(b.from)?.push({ neighborId: b.to, bond: b });
    adj.get(b.to)?.push({ neighborId: b.from, bond: b });
  }
  return adj;
}

export function computeVseprGeometryName(steric: number, lonePairs: number, hybridization?: Hybridization): { notation: string; nameZh: string } {
  const bondDomains = Math.max(0, steric - lonePairs);
  if (hybridization === 'dsp2' && bondDomains === 4 && lonePairs === 0) {
    return { notation: 'AX4 (dsp2)', nameZh: '平面正方形 (90°)' };
  }
  if (steric <= 1) return { notation: 'AX', nameZh: '单原子 / 双原子线性' };
  const notation = `AX${bondDomains}${lonePairs > 0 ? `E${lonePairs}` : ''}`;

  if (steric === 2) {
    return { notation, nameZh: '直线形 (180°)' };
  }
  if (steric === 3) {
    if (lonePairs === 0) return { notation, nameZh: '平面三角形 (120°)' };
    return { notation, nameZh: 'V形 / 角形 (~118°)' };
  }
  if (steric === 4) {
    if (lonePairs === 0) return { notation, nameZh: '正四面体形 (109.5°)' };
    if (lonePairs === 1) return { notation, nameZh: '三角锥形 (~107°)' };
    if (lonePairs === 2) return { notation, nameZh: 'V形 / 角形 (~104.5°)' };
    return { notation, nameZh: '直线形' };
  }
  if (steric === 5) {
    if (lonePairs === 0) return { notation, nameZh: '三角双锥形 (90°/120°)' };
    if (lonePairs === 1) return { notation, nameZh: '变形四面体 (跷跷板形)' };
    if (lonePairs === 2) return { notation, nameZh: 'T形 (~90°)' };
    return { notation, nameZh: '直线形 (180°)' };
  }
  if (steric === 6) {
    if (lonePairs === 0) return { notation, nameZh: '正八面体形 (90°)' };
    if (lonePairs === 1) return { notation, nameZh: '四方锥形 (~90°)' };
    if (lonePairs === 2) return { notation, nameZh: '平面正方形 (90°)' };
    return { notation, nameZh: 'T形' };
  }
  return { notation, nameZh: '多面体配位' };
}

function getHybridizationFromSteric(steric: number, hasAdjacentConjugatedPi: boolean, lonePairs: number): Hybridization {
  if (steric <= 1) return 'none';
  if (steric === 2) return 'sp';
  if (steric === 3) return 'sp2';
  if (steric === 4) {
    // High school chemistry conjugation rule:
    // Lone pair on O/N directly adjacent to C=C / C=O / aromatic ring conjugates into p orbital => sp2
    if (lonePairs > 0 && hasAdjacentConjugatedPi) {
      return 'sp2';
    }
    return 'sp3';
  }
  if (steric === 5) return 'sp3d';
  return 'sp3d2';
}

export function chooseCentralAtomId(graph: Pick<MolecularGraph, 'atoms' | 'bonds'>): string | undefined {
  if (graph.atoms.length === 0) return undefined;
  if (graph.atoms.length === 1) return graph.atoms[0].id;
  const adj = getAdjacency(graph);

  // Prefer heaviest-degree non-H atom; give coordination metal centers strong priority
  let bestId = graph.atoms[0].id;
  let bestScore = -1e9;
  for (const a of graph.atoms) {
    const deg = adj.get(a.id)?.length ?? 0;
    const el = getElementData(a.element);
    let score = deg * 100;
    if (a.element === 'H') score -= 1000;
    if (el.category === 'metal' && deg >= 2) score += 220;
    if (a.element === 'C') score += 45;
    if (a.element === 'F' || a.element === 'Cl' || a.element === 'Br' || a.element === 'I') {
      if (deg <= 1) score -= 50;
    }
    if (a.element === 'O' && deg <= 2) score -= 15;
    score -= el.electronegativity * 3;
    if (score > bestScore) {
      bestScore = score;
      bestId = a.id;
    }
  }
  return bestId;
}

export function inferCrystalType(graph: MolecularGraph): CrystalType {
  if (graph.crystalSpec) return graph.crystalSpec.crystalType;
  if (graph.isSaltOrIonic) return 'ionic';
  if (graph.charge !== 0 && graph.atoms.length <= 12) {
    return 'ion_aqueous';
  }
  // Single metal atom or metal cluster
  if (graph.atoms.length === 1) {
    const el = getElementData(graph.atoms[0].element);
    if (el.category === 'metal') return 'metallic';
    if (el.symbol === 'C' || el.symbol === 'Si' || el.symbol === 'B') return 'covalent_network';
    return 'molecular';
  }
  // Check if any metal-nonmetal ionic bond exists (e.g. NaCl, CaO, MgCl2)
  const hasMetal = graph.atoms.some((a) => getElementData(a.element).category === 'metal');
  const hasNonmetal = graph.atoms.some((a) => getElementData(a.element).category === 'nonmetal');
  if (hasMetal && hasNonmetal && graph.charge === 0) {
    // Check if it's an organic salt like CH3COONa
    return 'ionic';
  }
  if (hasMetal && !hasNonmetal && graph.charge === 0) {
    return 'metallic';
  }
  return 'molecular';
}

export function inferIntermolecularForces(graph: MolecularGraph, crystalType: CrystalType): string[] {
  if (crystalType === 'ionic') return ['离子键（强静电作用）'];
  if (crystalType === 'metallic') return ['金属键（金属阳离子与自由电子）'];
  if (crystalType === 'covalent_network') return ['共价键三维网状结构'];
  if (crystalType === 'ion_aqueous') return ['离子-水分子水合作用', '离子偶极作用'];

  const forces: string[] = ['范德华力（色散力）'];
  if (graph.isPolar) {
    forces.push('偶极-偶极取向力');
  }
  const adj = getAdjacency(graph);
  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]));
  let hasHBondDonor = false;
  let hasHBondAcceptor = false;
  for (const a of graph.atoms) {
    if (a.element === 'N' || a.element === 'O' || a.element === 'F') {
      hasHBondAcceptor = true;
      const neighbors = adj.get(a.id) ?? [];
      if (neighbors.some((n) => atomMap.get(n.neighborId)?.element === 'H')) {
        hasHBondDonor = true;
      }
    }
  }
  if (hasHBondDonor) {
    forces.push('分子间氢键（N/O/F—H···N/O/F）');
  } else if (hasHBondAcceptor) {
    forces.push('可作为氢键受体（含孤对电子 N/O/F）');
  }
  return forces;
}

export function computeElectronicStructure(graph: MolecularGraph): MolecularGraph {
  const adj = getAdjacency(graph);
  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]));

  // First pass: bond metrics, sigma/pi counts, lone pairs, oxidation states
  let totalSigma = 0;
  let totalPi = 0;
  const delocalizedSet = new Set<string>();

  for (const bond of graph.bonds) {
    const a = atomMap.get(bond.from);
    const b = atomMap.get(bond.to);
    if (!a || !b) continue;
    bond.lengthPm = computeBondLengthPm(a.element, b.element, bond.order);
    bond.energyKjMol = computeBondEnergy(a.element, b.element, bond.order);

    const enA = getElementData(a.element).electronegativity;
    const enB = getElementData(b.element).electronegativity;
    bond.polarityDeltaEN = Number(Math.abs(enA - enB).toFixed(2));
    if (bond.polarityDeltaEN < 0.05) {
      bond.dipoleDirection = 'nonpolar';
    } else {
      bond.dipoleDirection = enB > enA ? 'from->to' : 'to->from';
    }

    totalSigma += 1;
    if (bond.order === 2) totalPi += 1;
    else if (bond.order === 3) totalPi += 2;
    else if (bond.order === 1.5) totalPi += 0.5;
    if (bond.delocalizedPiLabel) delocalizedSet.add(bond.delocalizedPiLabel);
  }

  // First compute sigmaBonds, piBonds, bondOrderSum, lonePairs
  for (const atom of graph.atoms) {
    const el = getElementData(atom.element);
    atom.valenceElectrons = el.valenceElectrons;
    const neighbors = adj.get(atom.id) ?? [];

    let sigma = 0;
    let pi = 0;
    let bondOrderSum = 0;
    let oxSum = atom.formalCharge;

    for (const { neighborId, bond } of neighbors) {
      sigma += 1;
      bondOrderSum += bond.order;
      if (bond.order === 2) pi += 1;
      else if (bond.order === 3) pi += 2;
      else if (bond.order === 1.5) pi += 0.5;

      const nbr = atomMap.get(neighborId)!;
      const nbrEl = getElementData(nbr.element);
      // Bond-by-bond oxidation state assignment via Pauling electronegativity
      if (nbrEl.symbol !== el.symbol) {
        if (nbrEl.electronegativity > el.electronegativity) {
          oxSum += bond.order; // Neighbor steals bonding electrons => atom becomes more positive
        } else if (nbrEl.electronegativity < el.electronegativity) {
          oxSum -= bond.order;
        }
      }
    }

    atom.sigmaBonds = sigma;
    atom.piBonds = Number(pi.toFixed(1));
    atom.oxidationState = Number(oxSum.toFixed(2));
    if (Math.abs(atom.oxidationState - Math.round(atom.oxidationState)) < 0.01) {
      atom.oxidationState = Math.round(atom.oxidationState);
    }

    // Lone pairs calculation
    if (el.category === 'metal' && el.symbol !== 'Pb' && el.symbol !== 'Sn') {
      atom.lonePairs = 0;
    } else if (el.symbol === 'B' || el.symbol === 'Be' || el.symbol === 'Al') {
      // Electron-deficient centers like BF3, BeCl2, AlCl3 have 0 lone pairs unless negatively charged
      const nonBondingElectrons = Math.max(0, el.valenceElectrons - atom.formalCharge - Math.round(bondOrderSum));
      atom.lonePairs = Math.floor(nonBondingElectrons / 2);
    } else {
      const nonBondingElectrons = Math.max(0, el.valenceElectrons - atom.formalCharge - bondOrderSum);
      atom.lonePairs = Math.max(0, Math.round(nonBondingElectrons / 2));
    }

    // Period 2 octet cap (e.g., 4-coordinate N in [Cu(NH3)4]2+, [Ag(NH3)2]+, NH3·H2O cannot exceed 4 electron pairs)
    if (el.period === 2) {
      const maxLP = Math.max(0, 4 - Math.ceil(bondOrderSum));
      atom.lonePairs = Math.min(atom.lonePairs, maxLP);
    }

    atom.stericNumber = atom.sigmaBonds + atom.lonePairs;

    // Partial charge estimation from formal charge + neighbor EN difference
    let partial = atom.formalCharge;
    for (const { neighborId, bond } of neighbors) {
      const nbr = atomMap.get(neighborId)!;
      const diff = getElementData(nbr.element).electronegativity - el.electronegativity;
      partial += diff * 0.16 * (bond.order >= 2 ? 1.2 : 1.0);
    }
    atom.partialCharge = Number(partial.toFixed(3));
  }

  // Second pass: hybridization (checking conjugation with adjacent C pi bonds)
  for (const atom of graph.atoms) {
    const neighbors = adj.get(atom.id) ?? [];
    const hasAdjacentCarbonPi = neighbors.some(({ neighborId }) => {
      const nbr = atomMap.get(neighborId);
      return nbr ? nbr.element === 'C' && nbr.piBonds > 0 : false;
    });
    if (atom.element === 'H' || atom.sigmaBonds === 0) {
      atom.hybridization = 'none';
    } else if (atom.element === 'Cu' && atom.sigmaBonds === 4 && atom.lonePairs === 0) {
      atom.hybridization = 'dsp2';
    } else if (getElementData(atom.element).category === 'metal' && atom.element !== 'Be' && atom.element !== 'Al') {
      // Transition metal complex centers (e.g. Ag+, Fe3+, Cu2+)
      atom.hybridization = atom.stericNumber === 4 ? 'sp3' : atom.stericNumber === 3 ? 'sp2' : atom.stericNumber === 2 ? 'sp' : 'none';
    } else {
      const canConjugateToSp2 =
        (atom.element === 'O' || atom.element === 'N') &&
        atom.piBonds === 0 &&
        atom.sigmaBonds <= 3 &&
        hasAdjacentCarbonPi;
      atom.hybridization = getHybridizationFromSteric(atom.stericNumber, canConjugateToSp2, atom.lonePairs);
    }
  }

  // Composition & Molar Mass (preserve exact formula stoichiometry for ionic salts!)
  if (!graph.isSaltOrIonic || Object.keys(graph.composition).length === 0) {
    const composition: Record<string, number> = {};
    for (const atom of graph.atoms) {
      composition[atom.element] = (composition[atom.element] ?? 0) + 1;
    }
    graph.composition = composition;
  }
  let molarMass = 0;
  for (const [el, count] of Object.entries(graph.composition)) {
    molarMass += getElementData(el).atomicMass * count;
  }
  graph.molarMass = Number(molarMass.toFixed(2));
  graph.sigmaBondCount = totalSigma;
  graph.piBondCount = Math.round(totalPi);
  graph.delocalizedSystems = Array.from(delocalizedSet);

  const centralId = chooseCentralAtomId(graph);
  graph.centralAtomId = centralId;
  if (centralId) {
    const cAtom = atomMap.get(centralId)!;
    if (graph.atoms.length === 1) {
      graph.vseprNotation = '单原子微粒';
      graph.geometryNameZh = cAtom.formalCharge === 0 ? '球对称单原子' : '单原子离子';
    } else if (graph.atoms.length === 2) {
      graph.vseprNotation = 'AX';
      graph.geometryNameZh = '直线形 (双原子)';
    } else {
      const { notation, nameZh } = computeVseprGeometryName(cAtom.stericNumber, cAtom.lonePairs, cAtom.hybridization);
      graph.vseprNotation = notation;
      graph.geometryNameZh = nameZh;
    }
  }

  graph.crystalType = inferCrystalType(graph);
  graph.intermolecularForcesZh = inferIntermolecularForces(graph, graph.crystalType);

  return graph;
}
