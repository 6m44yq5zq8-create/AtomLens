export type ElementCategory = 'metal' | 'nonmetal' | 'metalloid' | 'noble_gas';

export interface ElementData {
  Z: number;
  symbol: string;
  nameZh: string;
  nameEn: string;
  atomicMass: number;
  valenceElectrons: number;
  maxValenceShell: number; // 2 for H/He, 8 for period 2, 12-18 for period >=3
  electronegativity: number; // Pauling scale (0 for noble gases if unbonded)
  covalentRadiusPm: number;
  ionicRadiusPm: number;
  vdwRadiusPm: number;
  cpkColor: string;
  commonOxidationStates: number[];
  category: ElementCategory;
  period: number;
  group: number;
  flameColor?: { nameZh: string; hex: string };
  electronConfig: string;
  standardState: 'gas' | 'liquid' | 'solid';
  metalActivityRank?: number; // Lower = more active (K=1 .. Au=20)
}

export type BondOrder = 1 | 1.5 | 2 | 3;

export type Hybridization = 'none' | 'sp' | 'sp2' | 'sp3' | 'dsp2' | 'sp3d' | 'sp3d2';

export type CrystalType =
  | 'molecular'
  | 'ionic'
  | 'covalent_network'
  | 'metallic'
  | 'ion_aqueous';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AtomNode {
  id: string;
  element: string;
  formalCharge: number;
  implicitHydrogens: number;
  valenceElectrons: number;
  sigmaBonds: number;
  piBonds: number;
  lonePairs: number;
  stericNumber: number;
  hybridization: Hybridization;
  oxidationState: number;
  partialCharge: number;
  position: Vec3;
  lonePairVectors: Vec3[];
  isAromatic?: boolean;
  ringId?: number;
  label?: string;
}

export interface BondEdge {
  id: string;
  from: string;
  to: string;
  order: BondOrder;
  isAromatic: boolean;
  delocalizedPiLabel?: string; // e.g., "Π_4^6", "Π_3^4", "Π_6^6"
  lengthPm: number;
  energyKjMol: number;
  polarityDeltaEN: number;
  dipoleDirection?: 'from->to' | 'to->from' | 'nonpolar';
}

export type FunctionalGroupType =
  | 'alkene'
  | 'alkyne'
  | 'benzene'
  | 'alcohol'
  | 'phenol'
  | 'haloalkane'
  | 'aldehyde'
  | 'ketone'
  | 'carboxyl'
  | 'ester'
  | 'amine'
  | 'nitro'
  | 'carboxylate'
  | 'ether';

export interface FunctionalGroupMatch {
  type: FunctionalGroupType;
  nameZh: string;
  atomIds: string[];
  keyAtomId: string;
  reactiveSiteId?: string;
  degree?: 1 | 2 | 3; // For alcohols & haloalkanes
  alphaHydrogens?: number;
  betaHydrogens?: number;
  betaCarbonIds?: string[];
}

export interface BondAngleMeasurement {
  centerAtomId: string;
  atomAId: string;
  atomBId: string;
  angleDeg: number;
  label: string;
}

export interface CrystalAtomSite {
  id: string;
  element: string;
  position: Vec3;
  formalCharge: number;
  coordinationNumber: number;
  fractionalPos: Vec3;
  isInsidePrimaryCell: boolean;
  shareWeight: number; // 1 (body), 0.5 (face), 0.25 (edge), 0.125 (vertex)
}

export interface CrystalBond {
  id: string;
  from: string;
  to: string;
  distanceAngstrom: number;
  type: 'ionic' | 'covalent' | 'metallic' | 'hbond' | 'vdw';
}

export interface UnitCellContribution {
  element: string;
  positionTypeZh: string;
  countInCell: number;
  shareFraction: string;
  netAtoms: number;
}

export interface CrystalLatticeSpec {
  crystalKey: string;
  latticeSystemZh: string; // e.g. "面心立方 (FCC)", "体心立方 (BCC)", "简单立方 (SC)", "金刚石立方", "六方层状"
  crystalType: CrystalType;
  aAngstrom: number;
  bAngstrom: number;
  cAngstrom: number;
  alphaDeg: number;
  betaDeg: number;
  gammaDeg: number;
  formulaUnitsZ: number;
  supercellSize: number;
  originOffset: Vec3;
  coordinationDescZh: string;
  packingEfficiencyPct?: number;
  unitCellContributions: UnitCellContribution[];
  sites: CrystalAtomSite[];
  bonds: CrystalBond[];
}

export interface MolecularGraph {
  id: string;
  rawInput: string;
  formula: string; // Canonical formula string e.g. "H2O", "CH3COOH", "SO4^2-"
  displayFormula: string;
  nameZh: string;
  iupacName: string;
  charge: number;
  atoms: AtomNode[];
  bonds: BondEdge[];
  composition: Record<string, number>;
  molarMass: number;
  centralAtomId?: string;
  vseprNotation: string; // e.g. "AX2E2", "AX4", "AX3E1"
  geometryNameZh: string;
  crystalType: CrystalType;
  intermolecularForcesZh: string[];
  dipoleMoment: Vec3;
  dipoleMagnitude: number;
  isPolar: boolean;
  bondAngles: BondAngleMeasurement[];
  sigmaBondCount: number;
  piBondCount: number;
  delocalizedSystems: string[];
  functionalGroups: FunctionalGroupMatch[];
  crystalSpec?: CrystalLatticeSpec;
  isSaltOrIonic?: boolean;
  ionicCation?: { formula: string; charge: number; count: number };
  ionicAnion?: { formula: string; charge: number; count: number };
  phaseTag?: 's' | 'l' | 'g' | 'aq';
}
