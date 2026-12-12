import type { BondOrder } from '../graph/types';
import { getElementData } from './elements';

const BOND_ENERGY_TABLE: Record<string, number> = {
  'H-H:1': 436,
  'C-H:1': 413,
  'C-C:1': 347,
  'C-C:1.5': 518, // Aromatic C-C bond energy
  'C-C:2': 614,
  'C-C:3': 839,
  'C-O:1': 358,
  'C-O:1.5': 530, // Carboxylate / carbonate resonance
  'C-O:2': 745, // Carbonyl C=O (CO2 is ~799)
  'C-N:1': 305,
  'C-N:1.5': 460,
  'C-N:2': 615,
  'C-N:3': 891,
  'C-F:1': 485,
  'C-Cl:1': 339,
  'C-Br:1': 276,
  'C-I:1': 240,
  'C-S:1': 259,
  'C-S:2': 535,
  'O-H:1': 467,
  'O-O:1': 146,
  'O-O:1.5': 300, // Ozone resonance
  'O-O:2': 498,
  'N-H:1': 391,
  'N-N:1': 160,
  'N-N:2': 418,
  'N-N:3': 945,
  'N-O:1': 201,
  'N-O:1.5': 420,
  'N-O:2': 607,
  'H-F:1': 565,
  'H-Cl:1': 431,
  'H-Br:1': 366,
  'H-I:1': 299,
  'F-F:1': 154,
  'Cl-Cl:1': 243,
  'Br-Br:1': 193,
  'I-I:1': 151,
  'S-H:1': 347,
  'S-O:1': 265,
  'S-O:1.5': 430,
  'S-O:2': 523,
  'S-Cl:1': 253,
  'S-F:1': 327,
  'P-H:1': 322,
  'P-Cl:1': 326,
  'P-O:1': 335,
  'P-O:2': 544,
  'Si-O:1': 452,
  'Si-F:1': 565,
  'Si-H:1': 323,
  'Si-Si:1': 226,
  'B-F:1': 613,
  'B-Cl:1': 456,
  'Be-Cl:1': 463,
  'H-O:1': 467,
  'Cl-O:1': 203,
  'Cl-O:1.5': 260,
  'Cl-O:2': 320,
  'Mn-O:1.5': 380,
  'Mn-O:2': 430,
  'Cr-O:1.5': 390,
  'Cr-O:2': 440,
};

function makePairKey(a: string, b: string, order: BondOrder): string {
  const [x, y] = a <= b ? [a, b] : [b, a];
  return `${x}-${y}:${order}`;
}

export function computeBondLengthPm(elA: string, elB: string, order: BondOrder): number {
  const a = getElementData(elA);
  const b = getElementData(elB);
  // Schomaker-Stevenson empirical covalent bond length formula
  const deltaEN = Math.abs(a.electronegativity - b.electronegativity);
  let singleLen = a.covalentRadiusPm + b.covalentRadiusPm - 9.0 * deltaEN;
  singleLen = Math.max(singleLen, 72);

  if (order === 1) return Math.round(singleLen);
  if (order === 1.5) return Math.round(singleLen * 0.905);
  if (order === 2) return Math.round(singleLen * 0.865);
  return Math.round(singleLen * 0.785);
}

export function computeBondEnergy(elA: string, elB: string, order: BondOrder): number {
  const key = makePairKey(elA, elB, order);
  if (BOND_ENERGY_TABLE[key] !== undefined) {
    return BOND_ENERGY_TABLE[key];
  }
  const revKey = `${elB}-${elA}:${order}`;
  if (BOND_ENERGY_TABLE[revKey] !== undefined) {
    return BOND_ENERGY_TABLE[revKey];
  }
  // Pauling geometric mean + electronegativity ionic resonance correction
  const a = getElementData(elA);
  const b = getElementData(elB);
  const baseSingle =
    BOND_ENERGY_TABLE[makePairKey(elA, elB, 1)] ??
    (220 + 96.48 * Math.pow(a.electronegativity - b.electronegativity, 2));

  if (order === 1) return Math.round(baseSingle);
  if (order === 1.5) return Math.round(baseSingle * 1.45);
  if (order === 2) return Math.round(baseSingle * 1.78);
  return Math.round(baseSingle * 2.35);
}
