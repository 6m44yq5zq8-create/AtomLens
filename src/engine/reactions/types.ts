import type { BondOrder, MolecularGraph } from '../graph/types';
import type { MatrixBalanceResult } from '../stoichiometry/matrixBalancer';

export type TemperatureRegime = 'room' | 'heat' | 'high_temp' | 'ignite' | 'cold';
export type MediumRegime = 'aqueous' | 'acidic' | 'alkaline' | 'alcohol' | 'organic' | 'neat';
export type ConcentrationRegime = 'dilute' | 'concentrated';

export interface ReactionCondition {
  temperature: TemperatureRegime;
  medium: MediumRegime;
  concentration: ConcentrationRegime;
  catalyst?: string; // e.g., 'MnO2' | 'FeBr3' | 'Ni' | 'Cu' | 'H2SO4_conc' | 'UV'
  electrolysis?: boolean;
  excessReactantIndex?: number; // 0 or 1 when stepwise polyprotic/amphoteric reaction applies
}

export interface ReactionSpecies {
  formula: string;
  coefficient: number;
  phase: 's' | 'l' | 'g' | 'aq';
  graph: MolecularGraph;
  isPrecipitate?: boolean;
  isGas?: boolean;
  precipitateColorHex?: string;
}

export interface BrokenBondDiff {
  bondId: string;
  fromAtomId: string;
  toAtomId: string;
  fromElement: string;
  toElement: string;
  oldOrder: BondOrder;
  newOrder?: BondOrder; // present if bond order decreased rather than broken completely
  bondEnergyKjMol: number;
}

export interface FormedBondDiff {
  bondId: string;
  fromAtomId: string;
  toAtomId: string;
  fromElement: string;
  toElement: string;
  newOrder: BondOrder;
  oldOrder?: BondOrder; // present if bond order increased (e.g. C=O forming from C-O)
  bondEnergyKjMol: number;
}

export interface ReactionGraphDiff {
  brokenBonds: BrokenBondDiff[];
  formedBonds: FormedBondDiff[];
  hybridizationChanges: Array<{ atomId: string; element: string; before: string; after: string }>;
  oxidationChanges: Array<{ element: string; before: number; after: number }>;
  atomIdMappingPreserved: boolean;
}

export type ReactionCategory =
  | 'redox'
  | 'acid_base'
  | 'precipitation'
  | 'amphoteric'
  | 'electrolysis'
  | 'decomposition'
  | 'combustion'
  | 'addition'
  | 'elimination'
  | 'substitution'
  | 'esterification'
  | 'hydrolysis'
  | 'organic_oxidation'
  | 'organic_reduction'
  | 'passivation'
  | 'no_reaction';

export interface ReactionResult {
  id: string;
  occurred: boolean;
  category: ReactionCategory;
  categoryZh: string;
  reactants: ReactionSpecies[];
  products: ReactionSpecies[];
  equationText: string;
  ionicEquationText?: string;
  spectatorIons?: string[];
  conditionSummaryZh: string;
  drivingForceZh: string;
  ruleExplanationZh: string;
  phenomenaZh: string[];
  deltaHKjMol: number;
  activationEnergyKjMol: number;
  eCellVolt?: number;
  electronsTransferred?: number;
  isReversible?: boolean;
  matrixProof?: MatrixBalanceResult;
  graphDiff: ReactionGraphDiff;
  halfReactions?: {
    oxidationZh: string;
    reductionZh: string;
  };
}

export interface ReactionNetworkNode {
  id: string;
  formula: string;
  nameZh: string;
  graph: MolecularGraph;
  depth: number;
  isSeed: boolean;
}

export interface ReactionNetworkEdge {
  id: string;
  sourceFormula: string;
  targetFormula: string;
  reagentLabel: string;
  conditionLabel: string;
  condition: Partial<ReactionCondition>;
  reaction: ReactionResult;
}

export interface ReactionNetworkGraph {
  seedFormula: string;
  nodes: ReactionNetworkNode[];
  edges: ReactionNetworkEdge[];
}
