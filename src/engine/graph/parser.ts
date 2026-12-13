import type { AtomNode, BondEdge, BondOrder, MolecularGraph, Vec3 } from './types';
import { getElementData } from '../data/elements';
import { computeElectronicStructure, getAdjacency } from './electronicStructure';
import { detectFunctionalGroups } from './functionalGroups';
import { formatMolecularFormula, generateSubstanceName } from './nomenclature';
import { buildInorganicMolecularGraph } from './inorganicBuilder';
import { solveMolecular3DGeometry } from '../geometry/forceRelaxer';
import { buildCrystalGraph } from '../geometry/crystalBuilder';

const ZERO: Vec3 = { x: 0, y: 0, z: 0 };

function makeAtom(id: string, element: string, formalCharge = 0, isAromatic = false): AtomNode {
  return {
    id,
    element,
    formalCharge,
    implicitHydrogens: 0,
    valenceElectrons: getElementData(element).valenceElectrons,
    sigmaBonds: 0,
    piBonds: 0,
    lonePairs: 0,
    stericNumber: 0,
    hybridization: 'none',
    oxidationState: 0,
    partialCharge: 0,
    position: { ...ZERO },
    lonePairVectors: [],
    isAromatic,
  };
}

function makeBond(id: string, from: string, to: string, order: BondOrder = 1, isAromatic = false, delocalizedPiLabel?: string): BondEdge {
  return {
    id,
    from,
    to,
    order,
    isAromatic,
    delocalizedPiLabel,
    lengthPm: 140,
    energyKjMol: 350,
    polarityDeltaEN: 0,
  };
}

/**
 * Recomputes electronic structure, 3D geometry, functional groups, formula, and Chinese IUPAC name
 * for any MolecularGraph (both newly parsed graphs and reaction-transformed organic graphs).
 */
export function finalizeMolecularGraph(graph: MolecularGraph, preserveRawLabel = false): MolecularGraph {
  if (graph.crystalSpec) return graph;
  computeElectronicStructure(graph);
  solveMolecular3DGeometry(graph);
  const groups = detectFunctionalGroups(graph);
  graph.functionalGroups = groups;

  if (!preserveRawLabel) {
    const compFormula = formatMolecularFormula(graph.composition, graph.charge);
    if (!graph.rawInput || graph.rawInput.startsWith('SMILES:')) {
      graph.formula = compFormula;
      graph.displayFormula = compFormula;
    } else if (!graph.formula) {
      graph.formula = compFormula;
      graph.displayFormula = compFormula;
    }
  }
  const names = generateSubstanceName(graph, groups);
  graph.nameZh = names.nameZh;
  graph.iupacName = names.iupacName;
  return graph;
}

/**
 * Checks whether a string looks like a SMILES expression rather than an inorganic/condensed formula.
 */
function looksLikeSmiles(input: string): boolean {
  const s = input.trim();
  if (s === 'C' || s === 'CO' || s === 'CO2' || s === 'CS2' || s === 'CN-' || s === 'CN') return false;
  // Reject inorganic bare ions (with +/- suffix) unless formatted as SMILES bracket complex like [NH4+] or c1ccccc1
  if (/([+-]$|\^\d*[+-]$)/.test(s) && !/^\[/.test(s)) return false;
  if (/^(Cl|Ca|Cu|Cr|Co|Cs|Cd|Ce)/.test(s)) return false;
  if (/^c1ccccc1/.test(s) || /[cnos]1/.test(s)) return true;
  if (/^\[\w+[+-]?\d*\]$/.test(s)) return false;
  if (!/C(?![a-z])/.test(s)) return false;
  if (/^C[C(=#)\d\[\]NOSFClBrI+-]+$/.test(s) && !/CH\d|H\d|OH$|COOH$|CHO$|COONa$|Na$|K$|Ca$|Fe$|Cu$|Ag$|Al$/.test(s)) {
    if (s.length <= 2) return false;
    if (!/\d/.test(s) || /\(=O\)|1/.test(s)) return true;
  }
  return false;
}

/**
 * Algorithmic SMILES Parser supporting organic subset, aromatic rings, branches, ring closures, and implicit H filling.
 */
function parseSmiles(smiles: string): MolecularGraph {
  const atoms: AtomNode[] = [];
  const bonds: BondEdge[] = [];
  let atomSeq = 1;
  let bondSeq = 1;
  const nextA = () => `a${atomSeq++}`;
  const nextB = () => `b${bondSeq++}`;

  const ringAnchors = new Map<string, { atomId: string; order?: BondOrder }>();
  const stack: string[] = [];
  let prevAtomId: string | null = null;
  let pendingOrder: BondOrder | null = null;
  let pendingAromatic = false;

  let i = 0;
  while (i < smiles.length) {
    const ch = smiles[i];
    if (ch === '(') {
      if (prevAtomId) stack.push(prevAtomId);
      i++;
    } else if (ch === ')') {
      prevAtomId = stack.pop() ?? prevAtomId;
      i++;
    } else if (ch === '=') {
      pendingOrder = 2;
      i++;
    } else if (ch === '#') {
      pendingOrder = 3;
      i++;
    } else if (ch === ':') {
      pendingOrder = 1.5;
      pendingAromatic = true;
      i++;
    } else if (ch === '-') {
      pendingOrder = 1;
      i++;
    } else if (/\d/.test(ch)) {
      const digit = ch;
      i++;
      if (prevAtomId) {
        const anchor = ringAnchors.get(digit);
        if (anchor) {
          const a1 = atoms.find((a) => a.id === anchor.atomId)!;
          const a2 = atoms.find((a) => a.id === prevAtomId)!;
          const isAr = !!(a1.isAromatic && a2.isAromatic);
          const ord: BondOrder = pendingOrder ?? anchor.order ?? (isAr ? 1.5 : 1);
          bonds.push(makeBond(nextB(), anchor.atomId, prevAtomId, ord, isAr, isAr ? 'Π_6^6' : undefined));
          ringAnchors.delete(digit);
          pendingOrder = null;
          pendingAromatic = false;
        } else {
          ringAnchors.set(digit, { atomId: prevAtomId, order: pendingOrder ?? undefined });
          pendingOrder = null;
        }
      }
    } else if (ch === '[') {
      const closeIdx = smiles.indexOf(']', i);
      const inner = closeIdx > i ? smiles.slice(i + 1, closeIdx) : 'C';
      i = closeIdx > i ? closeIdx + 1 : i + 1;
      const m = inner.match(/^([A-Za-z][a-z]?)(?:H\d*)?([+-]\d*|[+-])?$/);
      const rawEl = m ? m[1] : 'C';
      const el = rawEl.charAt(0).toUpperCase() + rawEl.slice(1);
      const isAr = rawEl === rawEl.toLowerCase();
      let fc = 0;
      if (m && m[2]) {
        const sign = m[2][0] === '+' ? 1 : -1;
        const mag = m[2].slice(1) ? parseInt(m[2].slice(1), 10) : 1;
        fc = sign * mag;
      }
      const atom = makeAtom(nextA(), el, fc, isAr);
      atoms.push(atom);
      if (prevAtomId) {
        const prev = atoms.find((a) => a.id === prevAtomId)!;
        const isArBond = pendingAromatic || (prev.isAromatic && atom.isAromatic);
        const ord: BondOrder = pendingOrder ?? (isArBond ? 1.5 : 1);
        bonds.push(makeBond(nextB(), prevAtomId, atom.id, ord, isArBond, isArBond ? 'Π_6^6' : undefined));
      }
      prevAtomId = atom.id;
      pendingOrder = null;
      pendingAromatic = false;
    } else {
      let el = ch;
      let isAr = ch >= 'a' && ch <= 'z';
      if (ch === 'C' && smiles[i + 1] === 'l') {
        el = 'Cl';
        i += 2;
      } else if (ch === 'B' && smiles[i + 1] === 'r') {
        el = 'Br';
        i += 2;
      } else {
        el = ch.toUpperCase();
        isAr = ch >= 'a' && ch <= 'z';
        i++;
      }
      const atom = makeAtom(nextA(), el, 0, isAr);
      atoms.push(atom);
      if (prevAtomId) {
        const prev = atoms.find((a) => a.id === prevAtomId)!;
        const isArBond = pendingAromatic || (prev.isAromatic && atom.isAromatic);
        const ord: BondOrder = pendingOrder ?? (isArBond ? 1.5 : 1);
        bonds.push(makeBond(nextB(), prevAtomId, atom.id, ord, isArBond, isArBond ? 'Π_6^6' : undefined));
      }
      prevAtomId = atom.id;
      pendingOrder = null;
      pendingAromatic = false;
    }
  }

  // Expand implicit hydrogens to satisfy standard organic valences
  const adj = getAdjacency({ atoms, bonds });
  const targetValence: Record<string, number> = { C: 4, N: 3, O: 2, S: 2, P: 3, F: 1, Cl: 1, Br: 1, I: 1 };
  const heavyCount = atoms.length;
  for (let idx = 0; idx < heavyCount; idx++) {
    const a = atoms[idx];
    const baseVal = targetValence[a.element];
    if (baseVal === undefined) continue;
    const usedOrder = (adj.get(a.id) ?? []).reduce((s, n) => s + n.bond.order, 0);
    // Aromatic atoms share 1.5 + 1.5 = 3, leaving 1 H (for C)
    const effectiveVal = baseVal + a.formalCharge;
    const hNeeded = Math.max(0, Math.round(effectiveVal - usedOrder));
    for (let h = 0; h < hNeeded; h++) {
      const hAtom = makeAtom(nextA(), 'H', 0, false);
      atoms.push(hAtom);
      bonds.push(makeBond(nextB(), a.id, hAtom.id, 1, false));
    }
  }

  const totalCharge = atoms.reduce((s, a) => s + a.formalCharge, 0);
  return {
    id: `mol_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    rawInput: smiles,
    formula: '',
    displayFormula: '',
    nameZh: '',
    iupacName: '',
    charge: totalCharge,
    atoms,
    bonds,
    composition: {},
    molarMass: 0,
    vseprNotation: '',
    geometryNameZh: '',
    crystalType: 'molecular',
    intermolecularForcesZh: [],
    dipoleMoment: { ...ZERO },
    dipoleMagnitude: 0,
    isPolar: false,
    bondAngles: [],
    sigmaBondCount: 0,
    piBondCount: 0,
    delocalizedSystems: [],
    functionalGroups: [],
  };
}

/**
 * Convert condensed high school organic formula into canonical SMILES or directly into MolecularGraph.
 */
function condensedOrganicToSmiles(raw: string): string | null {
  let s = raw.trim().replace(/\s+/g, '').replace(/≡/g, '#');
  // Normalize some exact standard condensed/molecular formulas
  const directMap: Record<string, string> = {
    CH4: 'C',
    C2H6: 'CC',
    C2H4: 'C=C',
    C2H2: 'C#C',
    C3H8: 'CCC',
    C3H6: 'CC=C',
    C3H4: 'CC#C',
    C4H10: 'CCCC',
    C6H6: 'c1ccccc1',
    HCHO: 'C=O',
    CH2O: 'C=O',
    HCOOH: 'O=CO',
    HCOOCH3: 'O=COC',
    HCOOCH2CH3: 'O=COCC',
    HCOOC2H5: 'O=COCC',
    'HOOC-COOH': 'O=C(O)C(=O)O',
    HOOCCOOH: 'O=C(O)C(=O)O',
    CCl4: 'ClC(Cl)(Cl)Cl',
    CHCl3: 'ClC(Cl)Cl',
    CH2Cl2: 'ClCCl',
    C6H5OH: 'Oc1ccccc1',
    C6H5CH3: 'Cc1ccccc1',
    C6H5Br: 'Brc1ccccc1',
    C6H5Cl: 'Clc1ccccc1',
    C6H5NO2: 'O=[N+]([O-])c1ccccc1',
    C6H5CHO: 'O=Cc1ccccc1',
    C6H5COOH: 'O=C(O)c1ccccc1',
    'C6H5CH=CH2': 'C=Cc1ccccc1',
    'C6H2(Br)3OH': 'Oc1c(Br)cc(Br)cc1Br',
    'C6H2(NO2)3OH': 'Oc1c([N+](=O)[O-])cc([N+](=O)[O-])cc1[N+](=O)[O-]',
    'C6H2(NO2)3CH3': 'Cc1c([N+](=O)[O-])cc([N+](=O)[O-])cc1[N+](=O)[O-]',
    'CH2(NH2)COOH': 'NCC(=O)O',
  };
  if (directMap[s]) return directMap[s];

  // Check if it looks like an organic formula (contains actual C atom and NO ionic charge)
  if (/[+-]$|\^/.test(s)) return null;
  if (!/^[\w()=#-]+$/.test(s)) return null;
  if (!/C(?![a-z])/.test(s) || /^(CO2|CO|CS2|Ca|Na|K|Fe|Cu|Al|Mg|Zn|Ba|Ag|Pb|Cr|Mn|NH4|H2CO3|Cl)/.test(s)) {
    return null;
  }

  // Expand C2H5 -> CH2CH3 and C3H7 -> CH2CH2CH3
  s = s.replace(/C2H5/g, 'CH2CH3').replace(/C3H7/g, 'CH2CH2CH3');

  // Expand leading (CH3)kC... -> CH3C(CH3)_{k-1}...
  s = s.replace(/^\(([^()]+)\)(\d)(CH?\d*)/, (_m, grp: string, cntStr: string, atomPart: string) => {
    const cnt = parseInt(cntStr, 10);
    return `${grp}${atomPart}${`(${grp})`.repeat(Math.max(0, cnt - 1))}`;
  });
  // Expand trailing/inline (group)k -> (group)(group)...
  s = s.replace(/\(([^()]+)\)(\d)/g, (_m, grp: string, cntStr: string) => {
    const cnt = parseInt(cntStr, 10);
    return `(${grp})`.repeat(cnt);
  });
  // Expand terminal halogen multiplicity e.g. CH3CHCl2 -> CH3CH(Cl)(Cl)
  s = s.replace(/(F|Cl|Br|I)(\d)/g, (_m, hal: string, cntStr: string) => {
    const cnt = parseInt(cntStr, 10);
    return `(${hal})`.repeat(cnt);
  });

  // Replace functional group tokens with SMILES-like markers before scanning
  let work = s
    .replace(/^HOOC-?/, 'OC(=O)')
    .replace(/COOH/g, 'C(=O)O')
    .replace(/COO/g, 'C(=O)O')
    .replace(/CHO/g, 'C=O')
    .replace(/\(NO2\)/g, '([N+](=O)[O-])')
    .replace(/NO2/g, '[N+](=O)[O-]')
    .replace(/\(NH2\)/g, '(N)')
    .replace(/NH2/g, 'N')
    .replace(/\(OH\)/g, '(O)')
    .replace(/OH/g, 'O')
    .replace(/\(Cl\)/g, '(Cl)')
    .replace(/\(Br\)/g, '(Br)')
    .replace(/\(F\)/g, '(F)')
    .replace(/\(I\)/g, '(I)');

  // Handle ketone CO between carbons e.g. CH3COCH3 -> CH3C(=O)CH3
  work = work.replace(/CO(?=C|\()/g, 'C(=O)');
  // Strip explicit single-bond dashes
  work = work.replace(/-/g, '');
  // Strip H_k attached to C (like CH3 -> C, CH2 -> C, CH -> C)
  work = work.replace(/CH\d*/g, 'C');
  if (/^[CHONFBrIl()=#\[\]+0-9-]+$/.test(work) && work.includes('C')) {
    return work;
  }
  return null;
}

export function isCrystalQuery(input: string): boolean {
  const clean = input.trim();
  return /\[crystal\]$/i.test(clean) || /^(diamond|graphite|CsCl|CaF2|ZnS)$/i.test(clean);
}

/**
 * Unified entry point converting ANY chemical notation (SMILES, condensed organic formula,
 * inorganic formula, polyatomic ion, metal, or crystal) into a complete 3D MolecularGraph.
 */
export function parseSubstance(rawInput: string): MolecularGraph {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return parseSubstance('H2O');
  }

  // 1. Crystal lattice specification
  if (isCrystalQuery(trimmed)) {
    return buildCrystalGraph(trimmed);
  }

  // 2. Organic SMILES or condensed organic formula
  // Exclude organic salts like CH3COONa, C6H5ONa, HCOONa (route to ionic/inorganic builder)
  const isOrganicSalt = /(Na|K|Ca|Mg|NH4)$/.test(trimmed) || /^(CH3COO|HCOO|C6H5O)(Na|K)/.test(trimmed);

  if (!isOrganicSalt) {
    if (looksLikeSmiles(trimmed)) {
      const g = parseSmiles(trimmed);
      g.rawInput = trimmed;
      return finalizeMolecularGraph(g, false);
    }
    const smiles = condensedOrganicToSmiles(trimmed);
    if (smiles) {
      const g = parseSmiles(smiles);
      g.rawInput = trimmed;
      // Preserve clean condensed formula for common high school inputs, or canonical formula
      g.formula = trimmed.replace(/#/g, '≡');
      g.displayFormula = g.formula;
      return finalizeMolecularGraph(g, true);
    }
  }

  // 3. Inorganic molecules, polyatomic ions, salts, metals, acids, bases
  const inorg = buildInorganicMolecularGraph(trimmed);
  return finalizeMolecularGraph(inorg, true);
}
