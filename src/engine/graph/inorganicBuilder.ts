import type { AtomNode, BondEdge, BondOrder, MolecularGraph, Vec3 } from './types';
import { getElementData } from '../data/elements';

const ZERO_VEC: Vec3 = { x: 0, y: 0, z: 0 };

function makeEmptyAtom(id: string, element: string, formalCharge = 0): AtomNode {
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
    position: { ...ZERO_VEC },
    lonePairVectors: [],
  };
}

function makeEdge(id: string, from: string, to: string, order: BondOrder = 1, delocalizedPiLabel?: string): BondEdge {
  return {
    id,
    from,
    to,
    order,
    isAromatic: false,
    delocalizedPiLabel,
    lengthPm: 120,
    energyKjMol: 350,
    polarityDeltaEN: 0,
  };
}

export function extractChargeAndCore(rawInput: string): { core: string; charge: number } {
  let s = rawInput.trim().replace(/\s+/g, '');
  // Strip phase suffix like (aq), (s), (l), (g)
  s = s.replace(/\((aq|s|l|g)\)$/i, '');

  // Handle explicit bracket complex e.g. [Cu(NH3)4]2+, [Al(OH)4]-, [Fe(SCN)]2+
  const bracketMatch = s.match(/^(\[.+\])(\^?)(\d*)([+-])$/);
  if (bracketMatch) {
    const mag = bracketMatch[3] ? parseInt(bracketMatch[3], 10) : 1;
    const sign = bracketMatch[4] === '+' ? 1 : -1;
    return { core: bracketMatch[1], charge: mag * sign };
  }

  const caretMatch = s.match(/^(.+?)\^(\d*)([+-])$/);
  if (caretMatch) {
    const mag = caretMatch[2] ? parseInt(caretMatch[2], 10) : 1;
    const sign = caretMatch[3] === '+' ? 1 : -1;
    return { core: caretMatch[1], charge: mag * sign };
  }

  // Monoatomic element ion with charge digit e.g. Fe3+, Cu2+, Mn2+, Al3+, S2-, O2-
  const monoMatch = s.match(/^([A-Z][a-z]?)(\d*)([+-])$/);
  if (monoMatch) {
    const mag = monoMatch[2] ? parseInt(monoMatch[2], 10) : 1;
    const sign = monoMatch[3] === '+' ? 1 : -1;
    return { core: monoMatch[1], charge: mag * sign };
  }

  // Polyatomic ion without caret e.g. MnO4-, NH4+, H3O+, NO3-, HCO3-, Al(OH)4- -> trailing sign is +/-1
  const polyMatch = s.match(/^(.+?)([+-])$/);
  if (polyMatch) {
    const sign = polyMatch[2] === '+' ? 1 : -1;
    return { core: polyMatch[1], charge: sign };
  }

  return { core: s, charge: 0 };
}

export function parseFormulaComposition(formula: string): { composition: Record<string, number>; charge: number } {
  const { core, charge } = extractChargeAndCore(formula);
  // Handle hydrates/adducts separated by · or . e.g. NH3·H2O, CuSO4·5H2O
  const parts = core.split(/[·.]/);
  const total: Record<string, number> = {};

  for (const rawPart of parts) {
    let part = rawPart.trim();
    if (!part) continue;
    let partMult = 1;
    const leadNum = part.match(/^(\d+)(.+)$/);
    if (leadNum) {
      partMult = parseInt(leadNum[1], 10);
      part = leadNum[2];
    }

    const stack: Array<Record<string, number>> = [{}];
    let i = 0;
    while (i < part.length) {
      const ch = part[i];
      if (ch === '(' || ch === '[') {
        stack.push({});
        i++;
      } else if (ch === ')' || ch === ']') {
        i++;
        let numStr = '';
        while (i < part.length && /\d/.test(part[i])) {
          numStr += part[i++];
        }
        const mult = numStr ? parseInt(numStr, 10) : 1;
        const popped = stack.pop() ?? {};
        const top = stack[stack.length - 1];
        for (const [el, cnt] of Object.entries(popped)) {
          top[el] = (top[el] ?? 0) + cnt * mult;
        }
      } else if (/[A-Z]/.test(ch)) {
        let sym = ch;
        i++;
        while (i < part.length && /[a-z]/.test(part[i])) {
          sym += part[i++];
        }
        let numStr = '';
        while (i < part.length && /\d/.test(part[i])) {
          numStr += part[i++];
        }
        const cnt = numStr ? parseInt(numStr, 10) : 1;
        const top = stack[stack.length - 1];
        top[sym] = (top[sym] ?? 0) + cnt;
      } else {
        i++;
      }
    }

    const res = stack[0];
    for (const [el, cnt] of Object.entries(res)) {
      total[el] = (total[el] ?? 0) + cnt * partMult;
    }
  }

  return { composition: total, charge };
}

const KNOWN_POLYATOMIC_ANIONS: Array<{ pattern: string; charge: number }> = [
  { pattern: 'Cr2O7', charge: -2 },
  { pattern: 'CrO4', charge: -2 },
  { pattern: 'MnO4', charge: -1 },
  { pattern: 'Al(OH)4', charge: -1 },
  { pattern: 'AlO2', charge: -1 },
  { pattern: 'CH3COO', charge: -1 },
  { pattern: 'HCOO', charge: -1 },
  { pattern: 'C6H5O', charge: -1 },
  { pattern: 'HCO3', charge: -1 },
  { pattern: 'HSO4', charge: -1 },
  { pattern: 'HSO3', charge: -1 },
  { pattern: 'H2PO4', charge: -1 },
  { pattern: 'HPO4', charge: -2 },
  { pattern: 'CO3', charge: -2 },
  { pattern: 'SO4', charge: -2 },
  { pattern: 'SO3', charge: -2 },
  { pattern: 'S2O3', charge: -2 },
  { pattern: 'SiO3', charge: -2 },
  { pattern: 'PO4', charge: -3 },
  { pattern: 'NO3', charge: -1 },
  { pattern: 'NO2', charge: -1 },
  { pattern: 'ClO4', charge: -1 },
  { pattern: 'ClO3', charge: -1 },
  { pattern: 'ClO', charge: -1 },
  { pattern: 'SCN', charge: -1 },
  { pattern: 'OH', charge: -1 },
  { pattern: 'O2', charge: -2 }, // Peroxide in Na2O2
  { pattern: 'Cl', charge: -1 },
  { pattern: 'Br', charge: -1 },
  { pattern: 'I', charge: -1 },
  { pattern: 'F', charge: -1 },
  { pattern: 'S', charge: -2 },
  { pattern: 'O', charge: -2 },
];

export function decomposeIonicFormula(formula: string): {
  isIonic: boolean;
  cation?: { formula: string; charge: number; count: number };
  anion?: { formula: string; charge: number; count: number };
} {
  const { core, charge } = extractChargeAndCore(formula);
  if (charge !== 0) return { isIonic: false };
  if (core.includes('=') || core.includes('#') || core.includes('≡')) return { isIonic: false };

  // Special common NH4 salts
  if (core.startsWith('NH4') || core.startsWith('(NH4)')) {
    const m = core.match(/^(?:\(NH4\)|NH4)(\d*)(.+)$/);
    if (m) {
      const catCount = m[1] ? parseInt(m[1], 10) : 1;
      const rest = m[2];
      for (const an of KNOWN_POLYATOMIC_ANIONS) {
        if (rest === an.pattern || rest === `(${an.pattern})`) {
          return {
            isIonic: true,
            cation: { formula: 'NH4+', charge: 1, count: catCount },
            anion: { formula: `${an.pattern}${an.charge === -1 ? '-' : `^${Math.abs(an.charge)}-`}`, charge: an.charge, count: 1 },
          };
        }
      }
      if (rest === 'HCO3') {
        return {
          isIonic: true,
          cation: { formula: 'NH4+', charge: 1, count: 1 },
          anion: { formula: 'HCO3-', charge: -1, count: 1 },
        };
      }
    }
  }

  // Handle organic salts like CH3COONa, C6H5ONa, HCOONa
  const orgSaltMatch = core.match(/^(CH3COO|HCOO|C6H5O)(Na|K)$/);
  if (orgSaltMatch) {
    return {
      isIonic: true,
      cation: { formula: `${orgSaltMatch[2]}+`, charge: 1, count: 1 },
      anion: { formula: `${orgSaltMatch[1]}-`, charge: -1, count: 1 },
    };
  }

  // Handle Na[Al(OH)4]
  if (core === 'Na[Al(OH)4]' || core === 'NaAl(OH)4') {
    return {
      isIonic: true,
      cation: { formula: 'Na+', charge: 1, count: 1 },
      anion: { formula: 'Al(OH)4-', charge: -1, count: 1 },
    };
  }

  // Standard metal cation prefix
  const catMatch = core.match(/^(K|Na|Li|Ca|Mg|Ba|Al|Zn|Fe|Cu|Ag|Pb|Cr|Mn|Cs|Sr)(\d*)(.+)$/);
  if (!catMatch) return { isIonic: false };

  const metal = catMatch[1];
  const catCount = catMatch[2] ? parseInt(catMatch[2], 10) : 1;
  const rest = catMatch[3];
  const metalEl = getElementData(metal);
  if (metalEl.category !== 'metal') return { isIonic: false };

  // Exclude covalent AlCl3? No, in water AlCl3 dissociates into Al3+ + 3Cl-
  for (const an of KNOWN_POLYATOMIC_ANIONS) {
    // Match exact anion or parenthesized anion with count e.g. (SO4)3, (OH)2, Cl2, (NO3)2
    const escaped = an.pattern.replace(/[()]/g, '\\$&');
    const reg = new RegExp(`^(?:\\(${escaped}\\)|${escaped})(\\d*)$`);
    const anMatch = rest.match(reg);
    if (anMatch) {
      // Special peroxide check: Na2O2 vs MnO2 / Cu2O
      if (an.pattern === 'O2' && (metal === 'Mn' || metal === 'Pb' || metal === 'Si')) continue;
      if (an.pattern === 'O2' && metal === 'Na' && catCount === 2 && !anMatch[1]) {
        return {
          isIonic: true,
          cation: { formula: 'Na+', charge: 1, count: 2 },
          anion: { formula: 'O2^2-', charge: -2, count: 1 },
        };
      }
      if (an.pattern === 'O2' && catCount !== 2) continue;

      const anCount = anMatch[1] ? parseInt(anMatch[1], 10) : 1;
      const totalAnCharge = an.charge * anCount;
      const catCharge = Math.round(Math.abs(totalAnCharge) / catCount);
      if (catCharge * catCount === Math.abs(totalAnCharge) && catCharge >= 1 && catCharge <= 4) {
        const catFormula = `${metal}${catCharge === 1 ? '' : catCharge}+`;
        const anFormula = `${an.pattern}${an.charge === -1 ? '-' : `^${Math.abs(an.charge)}-`}`;
        return {
          isIonic: true,
          cation: { formula: catFormula, charge: catCharge, count: catCount },
          anion: { formula: anFormula, charge: an.charge, count: anCount },
        };
      }
    }
  }

  return { isIonic: false };
}

/**
 * Algorithmic Lewis Structure & Molecular Graph Constructor for Inorganic Molecules and Polyatomic Ions.
 * Builds sigma skeleton, assigns valence electrons to minimize formal charges, promotes pi bonds (respecting
 * Period 2 octet limit and Period >=3 expanded octet), and identifies delocalized pi systems.
 */
export function buildInorganicMolecularGraph(rawInput: string): MolecularGraph {
  const { core, charge } = extractChargeAndCore(rawInput);
  const { composition } = parseFormulaComposition(rawInput);
  const ionicInfo = decomposeIonicFormula(rawInput);

  const atoms: AtomNode[] = [];
  const bonds: BondEdge[] = [];
  let atomSeq = 1;
  let bondSeq = 1;
  const nextAtomId = () => `a${atomSeq++}`;
  const nextBondId = () => `b${bondSeq++}`;

  // Case A: Special coordination complexes ([Cu(NH3)4]2+, [Ag(NH3)2]+, [Al(OH)4]-, [Fe(SCN)]2+)
  if (core.startsWith('[') && core.endsWith(']')) {
    const inner = core.slice(1, -1);
    if (inner === 'Cu(NH3)4') {
      const cu = makeEmptyAtom(nextAtomId(), 'Cu', 2);
      atoms.push(cu);
      for (let i = 0; i < 4; i++) {
        const n = makeEmptyAtom(nextAtomId(), 'N', 0);
        atoms.push(n);
        bonds.push(makeEdge(nextBondId(), cu.id, n.id, 1));
        for (let h = 0; h < 3; h++) {
          const ha = makeEmptyAtom(nextAtomId(), 'H', 0);
          atoms.push(ha);
          bonds.push(makeEdge(nextBondId(), n.id, ha.id, 1));
        }
      }
    } else if (inner === 'Ag(NH3)2') {
      const ag = makeEmptyAtom(nextAtomId(), 'Ag', 1);
      atoms.push(ag);
      for (let i = 0; i < 2; i++) {
        const n = makeEmptyAtom(nextAtomId(), 'N', 0);
        atoms.push(n);
        bonds.push(makeEdge(nextBondId(), ag.id, n.id, 1));
        for (let h = 0; h < 3; h++) {
          const ha = makeEmptyAtom(nextAtomId(), 'H', 0);
          atoms.push(ha);
          bonds.push(makeEdge(nextBondId(), n.id, ha.id, 1));
        }
      }
    } else if (inner === 'Al(OH)4') {
      const al = makeEmptyAtom(nextAtomId(), 'Al', -1);
      atoms.push(al);
      for (let i = 0; i < 4; i++) {
        const o = makeEmptyAtom(nextAtomId(), 'O', 0);
        const h = makeEmptyAtom(nextAtomId(), 'H', 0);
        atoms.push(o, h);
        bonds.push(makeEdge(nextBondId(), al.id, o.id, 1));
        bonds.push(makeEdge(nextBondId(), o.id, h.id, 1));
      }
    } else if (inner === 'Fe(SCN)') {
      const fe = makeEmptyAtom(nextAtomId(), 'Fe', 3);
      const n = makeEmptyAtom(nextAtomId(), 'N', -1);
      const c = makeEmptyAtom(nextAtomId(), 'C', 0);
      const s = makeEmptyAtom(nextAtomId(), 'S', 0);
      atoms.push(fe, n, c, s);
      bonds.push(makeEdge(nextBondId(), fe.id, n.id, 1));
      bonds.push(makeEdge(nextBondId(), n.id, c.id, 2));
      bonds.push(makeEdge(nextBondId(), c.id, s.id, 2));
    }
  } else if (core === 'Al(OH)4' && charge === -1) {
    const al = makeEmptyAtom(nextAtomId(), 'Al', -1);
    atoms.push(al);
    for (let i = 0; i < 4; i++) {
      const o = makeEmptyAtom(nextAtomId(), 'O', 0);
      const h = makeEmptyAtom(nextAtomId(), 'H', 0);
      atoms.push(o, h);
      bonds.push(makeEdge(nextBondId(), al.id, o.id, 1));
      bonds.push(makeEdge(nextBondId(), o.id, h.id, 1));
    }
  } else if (core === 'NH3·H2O') {
    const n = makeEmptyAtom(nextAtomId(), 'N');
    const o = makeEmptyAtom(nextAtomId(), 'O');
    atoms.push(n, o);
    for (let i = 0; i < 3; i++) {
      const h = makeEmptyAtom(nextAtomId(), 'H');
      atoms.push(h);
      bonds.push(makeEdge(nextBondId(), n.id, h.id, 1));
    }
    const hb = makeEmptyAtom(nextAtomId(), 'H');
    const h2 = makeEmptyAtom(nextAtomId(), 'H');
    atoms.push(hb, h2);
    bonds.push(makeEdge(nextBondId(), o.id, hb.id, 1));
    bonds.push(makeEdge(nextBondId(), o.id, h2.id, 1));
    bonds.push(makeEdge(nextBondId(), n.id, hb.id, 1)); // H-bonded adduct bridge
  } else if (ionicInfo.isIonic && ionicInfo.cation && ionicInfo.anion) {
    const anCore = extractChargeAndCore(ionicInfo.anion.formula).core;
    const catCore = extractChargeAndCore(ionicInfo.cation.formula).core;
    const isSingleMetal = !/\d/.test(catCore) && !/[A-Z].*[A-Z]/.test(catCore);
    const isSimpleLigand = ['F', 'Cl', 'Br', 'I', 'OH'].includes(anCore);

    if (isSingleMetal && ionicInfo.cation.count === 1 && ionicInfo.anion.count <= 4 && isSimpleLigand) {
      // Build full coordination unit M(X)_n e.g. FeCl3, AlCl3, CuCl2, Cu(OH)2, Fe(OH)3, Al(OH)3
      const metalAtom = makeEmptyAtom(nextAtomId(), catCore, 0);
      atoms.push(metalAtom);
      for (let k = 0; k < ionicInfo.anion.count; k++) {
        if (anCore === 'OH') {
          const o = makeEmptyAtom(nextAtomId(), 'O', 0);
          const h = makeEmptyAtom(nextAtomId(), 'H', 0);
          atoms.push(o, h);
          bonds.push(makeEdge(nextBondId(), metalAtom.id, o.id, 1));
          bonds.push(makeEdge(nextBondId(), o.id, h.id, 1));
        } else {
          const hal = makeEmptyAtom(nextAtomId(), anCore, 0);
          atoms.push(hal);
          bonds.push(makeEdge(nextBondId(), metalAtom.id, hal.id, 1));
        }
      }
    } else {
      // Polyatomic / multi-cation ionic compound: build discrete ion pair without artificial covalent bond
      const catGraph = buildSingleDiscreteLewis(ionicInfo.cation.formula);
      const anGraph = buildSingleDiscreteLewis(ionicInfo.anion.formula);
      const catOffset = atoms.length;
      for (const a of catGraph.atoms) {
        atoms.push({ ...a, id: nextAtomId() });
      }
      for (const b of catGraph.bonds) {
        const fi = catGraph.atoms.findIndex((x) => x.id === b.from);
        const ti = catGraph.atoms.findIndex((x) => x.id === b.to);
        bonds.push(makeEdge(nextBondId(), atoms[catOffset + fi].id, atoms[catOffset + ti].id, b.order, b.delocalizedPiLabel));
      }
      const anOffset = atoms.length;
      for (const a of anGraph.atoms) {
        atoms.push({ ...a, id: nextAtomId() });
      }
      for (const b of anGraph.bonds) {
        const fi = anGraph.atoms.findIndex((x) => x.id === b.from);
        const ti = anGraph.atoms.findIndex((x) => x.id === b.to);
        bonds.push(makeEdge(nextBondId(), atoms[anOffset + fi].id, atoms[anOffset + ti].id, b.order, b.delocalizedPiLabel));
      }
    }
  } else {
    // Discrete molecule / polyatomic ion via general Lewis algorithm
    const lewis = buildSingleDiscreteLewis(rawInput);
    atoms.push(...lewis.atoms);
    bonds.push(...lewis.bonds);
  }

  return {
    id: `mol_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    rawInput,
    formula: rawInput.trim(),
    displayFormula: rawInput.trim(),
    nameZh: '',
    iupacName: '',
    charge,
    atoms,
    bonds,
    composition,
    molarMass: 0,
    vseprNotation: '',
    geometryNameZh: '',
    crystalType: ionicInfo.isIonic ? 'ionic' : 'molecular',
    intermolecularForcesZh: [],
    dipoleMoment: { x: 0, y: 0, z: 0 },
    dipoleMagnitude: 0,
    isPolar: false,
    bondAngles: [],
    sigmaBondCount: 0,
    piBondCount: 0,
    delocalizedSystems: [],
    functionalGroups: [],
    isSaltOrIonic: ionicInfo.isIonic,
    ionicCation: ionicInfo.cation,
    ionicAnion: ionicInfo.anion,
  };
}

function buildSingleDiscreteLewis(formula: string): { atoms: AtomNode[]; bonds: BondEdge[] } {
  const { core, charge } = extractChargeAndCore(formula);
  const { composition } = parseFormulaComposition(formula);

  const atoms: AtomNode[] = [];
  const bonds: BondEdge[] = [];
  let atomSeq = 1;
  let bondSeq = 1;
  const nextAtomId = () => `a${atomSeq++}`;
  const nextBondId = () => `b${bondSeq++}`;

  const elements = Object.keys(composition).filter((k) => composition[k] > 0);
  const totalAtoms = Object.values(composition).reduce((s, n) => s + n, 0);

  // 1. Single atom
  if (totalAtoms === 1) {
    const el = elements[0];
    atoms.push(makeEmptyAtom(nextAtomId(), el, charge));
    return { atoms, bonds };
  }

  // 2. Homonuclear diatomic / triatomic (H2, O2, N2, Cl2, O3)
  if (elements.length === 1) {
    const el = elements[0];
    const count = composition[el];
    if (count === 2) {
      const a = makeEmptyAtom(nextAtomId(), el, 0);
      const b = makeEmptyAtom(nextAtomId(), el, 0);
      atoms.push(a, b);
      // Determine bond order from octet deficit
      const eData = getElementData(el);
      const targetShell = eData.maxValenceShell === 2 ? 2 : 8;
      let order: BondOrder = 1;
      if (charge === 0) {
        const deficit = targetShell - eData.valenceElectrons;
        if (deficit === 2) order = 2;
        else if (deficit >= 3) order = 3;
      } else if (charge === -2 && el === 'O') {
        order = 1; // Peroxide O2^2-
        a.formalCharge = -1;
        b.formalCharge = -1;
      }
      bonds.push(makeEdge(nextBondId(), a.id, b.id, order));
      return { atoms, bonds };
    }
    if (count === 3 && el === 'O') {
      // Ozone O3: central O(+) + two terminal O(-0.5) with Π_3^4 delocalized bond
      const c = makeEmptyAtom(nextAtomId(), 'O', 1);
      const o1 = makeEmptyAtom(nextAtomId(), 'O', -0.5);
      const o2 = makeEmptyAtom(nextAtomId(), 'O', -0.5);
      atoms.push(c, o1, o2);
      bonds.push(makeEdge(nextBondId(), c.id, o1.id, 1.5, 'Π_3^4'));
      bonds.push(makeEdge(nextBondId(), c.id, o2.id, 1.5, 'Π_3^4'));
      return { atoms, bonds };
    }
    if (count === 4 && el === 'P') {
      // White phosphorus P4 tetrahedron
      const ps = [0, 1, 2, 3].map(() => makeEmptyAtom(nextAtomId(), 'P', 0));
      atoms.push(...ps);
      for (let i = 0; i < 4; i++) {
        for (let j = i + 1; j < 4; j++) {
          bonds.push(makeEdge(nextBondId(), ps[i].id, ps[j].id, 1));
        }
      }
      return { atoms, bonds };
    }
  }

  // 3. Special high-school dimeric / chain molecules (H2O2, N2O4, Cr2O7^2-, S2O3^2-, SCN-)
  if (core === 'H2O2') {
    const o1 = makeEmptyAtom(nextAtomId(), 'O');
    const o2 = makeEmptyAtom(nextAtomId(), 'O');
    const h1 = makeEmptyAtom(nextAtomId(), 'H');
    const h2 = makeEmptyAtom(nextAtomId(), 'H');
    atoms.push(o1, o2, h1, h2);
    bonds.push(makeEdge(nextBondId(), o1.id, o2.id, 1));
    bonds.push(makeEdge(nextBondId(), o1.id, h1.id, 1));
    bonds.push(makeEdge(nextBondId(), o2.id, h2.id, 1));
    return { atoms, bonds };
  }
  if (core === 'N2O4') {
    const n1 = makeEmptyAtom(nextAtomId(), 'N', 1);
    const n2 = makeEmptyAtom(nextAtomId(), 'N', 1);
    const o1 = makeEmptyAtom(nextAtomId(), 'O', -0.5);
    const o2 = makeEmptyAtom(nextAtomId(), 'O', -0.5);
    const o3 = makeEmptyAtom(nextAtomId(), 'O', -0.5);
    const o4 = makeEmptyAtom(nextAtomId(), 'O', -0.5);
    atoms.push(n1, n2, o1, o2, o3, o4);
    bonds.push(makeEdge(nextBondId(), n1.id, n2.id, 1));
    bonds.push(makeEdge(nextBondId(), n1.id, o1.id, 1.5, 'Π_3^4'));
    bonds.push(makeEdge(nextBondId(), n1.id, o2.id, 1.5, 'Π_3^4'));
    bonds.push(makeEdge(nextBondId(), n2.id, o3.id, 1.5, 'Π_3^4'));
    bonds.push(makeEdge(nextBondId(), n2.id, o4.id, 1.5, 'Π_3^4'));
    return { atoms, bonds };
  }
  if (core === 'Cr2O7' && charge === -2) {
    const ob = makeEmptyAtom(nextAtomId(), 'O', 0);
    const cr1 = makeEmptyAtom(nextAtomId(), 'Cr', 0);
    const cr2 = makeEmptyAtom(nextAtomId(), 'Cr', 0);
    atoms.push(ob, cr1, cr2);
    bonds.push(makeEdge(nextBondId(), cr1.id, ob.id, 1));
    bonds.push(makeEdge(nextBondId(), cr2.id, ob.id, 1));
    for (let i = 0; i < 3; i++) {
      const ot1 = makeEmptyAtom(nextAtomId(), 'O', i === 0 ? -1 : 0);
      const ot2 = makeEmptyAtom(nextAtomId(), 'O', i === 0 ? -1 : 0);
      atoms.push(ot1, ot2);
      bonds.push(makeEdge(nextBondId(), cr1.id, ot1.id, i === 0 ? 1 : 2));
      bonds.push(makeEdge(nextBondId(), cr2.id, ot2.id, i === 0 ? 1 : 2));
    }
    return { atoms, bonds };
  }
  if (core === 'SCN' && charge === -1) {
    const c = makeEmptyAtom(nextAtomId(), 'C', 0);
    const n = makeEmptyAtom(nextAtomId(), 'N', -1);
    const s = makeEmptyAtom(nextAtomId(), 'S', 0);
    atoms.push(c, n, s);
    bonds.push(makeEdge(nextBondId(), c.id, n.id, 2));
    bonds.push(makeEdge(nextBondId(), c.id, s.id, 2));
    return { atoms, bonds };
  }

  // 4. General Central-Atom + Ligands Algorithmic Lewis Construction
  // Pick central atom: non-H element with lowest count, breaking ties by lower electronegativity
  const nonH = elements.filter((e) => e !== 'H');
  let centralEl = nonH[0] ?? 'H';
  let bestCentralScore = 1e9;
  for (const el of nonH) {
    const cnt = composition[el];
    const eData = getElementData(el);
    // Count first, then avoid O/F/Cl as central if another nonmetal like C/N/S/P/Cl(in oxyacid) exists
    let score = cnt * 100 + eData.electronegativity * 10;
    if (el === 'O' && nonH.length > 1) score += 80;
    if ((el === 'F' || el === 'Cl' || el === 'Br') && nonH.some((x) => x !== 'O' && x !== el)) {
      score += 60;
    }
    if (score < bestCentralScore) {
      bestCentralScore = score;
      centralEl = el;
    }
  }

  // Handle H2O, NH3, CH4, etc., and oxyacids HnXOm
  const centralCount = composition[centralEl];
  if (centralCount === 1) {
    const centralAtom = makeEmptyAtom(nextAtomId(), centralEl, 0);
    atoms.push(centralAtom);

    const centralData = getElementData(centralEl);
    const oCount = centralEl === 'O' ? 0 : (composition['O'] ?? 0);
    const hCount = centralEl === 'H' ? 0 : (composition['H'] ?? 0);

    // Other halogen/nonmetal/chalcogen ligands
    const otherLigands: string[] = [];
    for (const el of elements) {
      if (el === centralEl || el === 'O' || el === 'H') continue;
      for (let k = 0; k < composition[el]; k++) otherLigands.push(el);
    }

    // Oxyacid rule: if centralEl is NOT O and both H and O are present, attach H to O (OH groups),
    // except known exceptions like H3PO3/H3PO2 (we cover H3PO4, H2SO4, H2CO3, HNO3, HClO, H2SO3, H2SiO3)
    const terminalOAtoms: AtomNode[] = [];
    const ohOAtoms: AtomNode[] = [];

    if (oCount > 0) {
      const hOnO = Math.min(hCount, oCount);
      const remainingH = hCount - hOnO;

      for (let i = 0; i < oCount; i++) {
        const oAtom = makeEmptyAtom(nextAtomId(), 'O', 0);
        atoms.push(oAtom);
        bonds.push(makeEdge(nextBondId(), centralAtom.id, oAtom.id, 1));
        if (i < hOnO) {
          const hAtom = makeEmptyAtom(nextAtomId(), 'H', 0);
          atoms.push(hAtom);
          bonds.push(makeEdge(nextBondId(), oAtom.id, hAtom.id, 1));
          ohOAtoms.push(oAtom);
        } else {
          terminalOAtoms.push(oAtom);
        }
      }
      for (let i = 0; i < remainingH; i++) {
        const hAtom = makeEmptyAtom(nextAtomId(), 'H', 0);
        atoms.push(hAtom);
        bonds.push(makeEdge(nextBondId(), centralAtom.id, hAtom.id, 1));
      }
    } else {
      for (let i = 0; i < hCount; i++) {
        const hAtom = makeEmptyAtom(nextAtomId(), 'H', 0);
        atoms.push(hAtom);
        bonds.push(makeEdge(nextBondId(), centralAtom.id, hAtom.id, 1));
      }
    }

    for (const ligEl of otherLigands) {
      const lig = makeEmptyAtom(nextAtomId(), ligEl, 0);
      atoms.push(lig);
      bonds.push(makeEdge(nextBondId(), centralAtom.id, lig.id, 1));
    }

    // Formal charge & pi-bond promotion algorithm!
    // Total sigma bonds on central atom:
    const sigmaOnCentral = oCount + (oCount > 0 ? Math.max(0, hCount - oCount) : hCount) + otherLigands.length;

    // Initial formal charge on terminal O (with 1 sigma bond) = -1
    // Initial formal charge on central atom:
    // Calculate total valence electrons in species
    let totalVE = -charge;
    for (const a of atoms) totalVE += getElementData(a.element).valenceElectrons;

    // Electrons used in sigma bonds
    const sigmaElectrons = bonds.length * 2;
    let remainingE = totalVE - sigmaElectrons;

    // Fill terminal ligands' octets (except H)
    const centralNeighborMap = new Map<string, BondEdge>();
    for (const b of bonds) {
      if (b.from === centralAtom.id) centralNeighborMap.set(b.to, b);
      else if (b.to === centralAtom.id) centralNeighborMap.set(b.from, b);
    }

    const terminalNonH = atoms.filter(
      (a) => a.id !== centralAtom.id && a.element !== 'H' && !ohOAtoms.includes(a)
    );
    for (const term of terminalNonH) {
      const need = Math.min(6, remainingE);
      remainingE -= need;
      // Formal charge with 1 sigma bond and `need` nonbonding electrons:
      term.formalCharge = getElementData(term.element).valenceElectrons - 1 - need;
    }
    for (const ohO of ohOAtoms) {
      const need = Math.min(4, remainingE);
      remainingE -= need;
      ohO.formalCharge = getElementData('O').valenceElectrons - 2 - need;
    }

    // Remaining electrons sit on central atom as lone pairs
    centralAtom.formalCharge = centralData.valenceElectrons - sigmaOnCentral - remainingE;

    // Promote lone pairs from terminal ligands (especially terminal O, N, S) to pi bonds
    // to minimize central positive formal charge & satisfy central octet
    const maxCentralBonds = centralData.period <= 2 ? 4 : Math.max(4, centralData.valenceElectrons);
    let currentCentralBondOrder = sigmaOnCentral;

    // How many pi bonds can/should we promote?
    // Period 2 strictly cannot exceed 4 total bond orders (octet rule)
    // Period >= 3 (S, P, Cl, Mn, Cr) minimizes positive formal charge up to valenceElectrons
    const promotableTerms = [...terminalOAtoms, ...atoms.filter((a) => a.id !== centralAtom.id && (a.element === 'N' || a.element === 'S') && a.formalCharge < 0)];

    // Special check for odd-electron species like NO2 (17 VE) or NO (11 VE)
    if (centralEl === 'N' && oCount === 2 && charge === 0 && hCount === 0) {
      // NO2: resonance Π_3^4 (1.5 bond order each, N has 1 unpaired/formal +1, O each -0.5)
      for (const ot of terminalOAtoms) {
        const b = centralNeighborMap.get(ot.id)!;
        b.order = 1.5;
        b.delocalizedPiLabel = 'Π_3^4';
        ot.formalCharge = -0.5;
      }
      centralAtom.formalCharge = 1;
      return { atoms, bonds };
    }

    if (centralEl === 'N' && oCount === 1 && charge === 0 && hCount === 0) {
      // NO
      const b = centralNeighborMap.get(terminalOAtoms[0].id)!;
      b.order = 2;
      terminalOAtoms[0].formalCharge = 0;
      centralAtom.formalCharge = 0;
      return { atoms, bonds };
    }

    // Count how many bonds to add to satisfy octet or neutralize positive formal charge
    const centralElectronsInShell = sigmaOnCentral * 2 + remainingE;
    const octetDeficit = centralData.period <= 2 ? Math.max(0, Math.floor((8 - centralElectronsInShell) / 2)) : 0;

    let promotionsNeeded = 0;
    if (centralData.period <= 2) {
      // Must satisfy octet if possible (CO2, CO3^2-, NO3-, BF3? Wait: F never forms pi bonds to B in high school chemistry, only O/N/C/S!)
      promotionsNeeded = Math.max(
        octetDeficit,
        centralAtom.formalCharge > 0 ? Math.min(centralAtom.formalCharge, maxCentralBonds - currentCentralBondOrder) : 0
      );
    } else {
      // Period >= 3 (e.g. SO2, SO3, SO4^2-, H2SO4, PO4^3-, MnO4-, ClO4-): minimize formal charge down to 0
      promotionsNeeded = Math.max(0, Math.min(centralAtom.formalCharge, maxCentralBonds - currentCentralBondOrder));
    }

    // Filter promotable neighbors (only O, N, S, C — F/Cl terminal halides stay single-bonded)
    const piEligible = promotableTerms.filter((t) => ['O', 'N', 'S', 'C'].includes(t.element) && t.formalCharge < 0);

    // Check if there are multiple equivalent terminal O atoms -> delocalized pi resonance (e.g. CO3^2-, NO3-, SO4^2-)
    const avgOrderRaw = (terminalOAtoms.length + promotionsNeeded) / terminalOAtoms.length;
    if (
      terminalOAtoms.length >= 2 &&
      piEligible.length === terminalOAtoms.length &&
      promotionsNeeded > 0 &&
      promotionsNeeded < terminalOAtoms.length &&
      Math.abs(avgOrderRaw - 1.5) <= 0.2
    ) {
      const avgOrder: BondOrder = 1.5;
      const piElectrons = promotionsNeeded * 2 + terminalOAtoms.length * 2;
      const label =
        terminalOAtoms.length === 3 && promotionsNeeded === 1
          ? 'Π_4^6'
          : terminalOAtoms.length === 2 && promotionsNeeded === 1
          ? 'Π_3^4'
          : `Π_${terminalOAtoms.length + 1}^${piElectrons}`;
      for (const ot of terminalOAtoms) {
        const b = centralNeighborMap.get(ot.id)!;
        b.order = avgOrder;
        b.delocalizedPiLabel = label;
        ot.formalCharge = Number((ot.formalCharge + promotionsNeeded / terminalOAtoms.length).toFixed(2));
      }
      centralAtom.formalCharge -= promotionsNeeded;
      return { atoms, bonds };
    }

    // Standard localized pi promotion (e.g. CO2, SO2, SO3, H2SO4, H3PO4, MnO4-)
    for (let i = 0; i < promotionsNeeded && piEligible.length > 0; i++) {
      const target = piEligible[i % piEligible.length];
      const b = centralNeighborMap.get(target.id);
      if (!b || b.order >= 3) continue;
      b.order = (b.order + 1) as BondOrder;
      target.formalCharge += 1;
      centralAtom.formalCharge -= 1;
      currentCentralBondOrder += 1;
    }

    // Special case: SO2 has 18 VE => S has 1 lone pair, 2 double bonds in Period 3 expanded octet OR resonance Π_3^4
    if (centralEl === 'S' && oCount === 2 && charge === 0 && hCount === 0) {
      for (const ot of terminalOAtoms) {
        const b = centralNeighborMap.get(ot.id)!;
        b.order = 2;
        b.delocalizedPiLabel = 'Π_3^4';
        ot.formalCharge = 0;
      }
      centralAtom.formalCharge = 0;
    }

    // Special case: CO (triple bond with formal charges C:-1, O:+1)
    if (centralEl === 'C' && oCount === 1 && hCount === 0 && charge === 0) {
      const b = centralNeighborMap.get(terminalOAtoms[0].id)!;
      b.order = 3;
      centralAtom.formalCharge = -1;
      terminalOAtoms[0].formalCharge = 1;
    }

    return { atoms, bonds };
  }

  // Fallback for multi-central inorganic formulas (e.g. Mn2O7, P4O10, etc.)
  const created: AtomNode[] = [];
  for (const el of elements) {
    for (let i = 0; i < composition[el]; i++) {
      created.push(makeEmptyAtom(nextAtomId(), el, 0));
    }
  }
  atoms.push(...created);
  for (let i = 1; i < created.length; i++) {
    bonds.push(makeEdge(nextBondId(), created[0].id, created[i].id, 1));
  }
  return { atoms, bonds };
}
