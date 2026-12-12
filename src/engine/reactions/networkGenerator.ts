import type { ReactionCondition, ReactionNetworkEdge, ReactionNetworkGraph, ReactionNetworkNode } from './types';
import { parseSubstance } from '../graph/parser';
import { solveReaction } from './reactionSolver';

interface ProbeConfig {
  reagent?: string;
  label: string;
  cond: Partial<ReactionCondition>;
}

const INORGANIC_PROBES: ProbeConfig[] = [
  { reagent: 'O2', label: '+ O2 (点燃)', cond: { temperature: 'ignite' } },
  { reagent: 'Cl2', label: '+ Cl2', cond: { temperature: 'heat' } },
  { reagent: 'H2O', label: '+ H2O', cond: { temperature: 'room' } },
  { reagent: 'H2O', label: '+ H2O (高温)', cond: { temperature: 'high_temp' } },
  { reagent: 'HCl', label: '+ HCl', cond: { temperature: 'room', concentration: 'dilute' } },
  { reagent: 'HCl', label: '+ 浓HCl (Δ)', cond: { temperature: 'heat', concentration: 'concentrated' } },
  { reagent: 'HNO3', label: '+ 稀HNO3', cond: { temperature: 'room', concentration: 'dilute' } },
  { reagent: 'HNO3', label: '+ 浓HNO3', cond: { temperature: 'room', concentration: 'concentrated' } },
  { reagent: 'H2SO4', label: '+ 浓H2SO4 (Δ)', cond: { temperature: 'heat', concentration: 'concentrated' } },
  { reagent: 'NaOH', label: '+ NaOH', cond: { temperature: 'room' } },
  { reagent: 'NaOH', label: '+ NaOH (过量)', cond: { temperature: 'room', excessReactantIndex: 1 } },
  { reagent: 'NH3·H2O', label: '+ 氨水', cond: { temperature: 'room' } },
  { reagent: 'CO2', label: '+ CO2', cond: { temperature: 'room' } },
  { reagent: 'CuSO4', label: '+ CuSO4', cond: { temperature: 'room' } },
  { reagent: 'FeCl3', label: '+ FeCl3', cond: { temperature: 'room' } },
  { reagent: 'KMnO4', label: '+ KMnO4(H+)', cond: { temperature: 'room', medium: 'acidic' } },
  { reagent: 'KI', label: '+ KI', cond: { temperature: 'room' } },
  { reagent: 'KSCN', label: '+ KSCN', cond: { temperature: 'room' } },
  { reagent: 'BaCl2', label: '+ BaCl2', cond: { temperature: 'room' } },
  { reagent: 'AgNO3', label: '+ AgNO3', cond: { temperature: 'room' } },
  { reagent: 'Cu', label: '+ Cu', cond: { temperature: 'room' } },
  { reagent: 'Fe', label: '+ Fe', cond: { temperature: 'room' } },
  { label: '受热分解 (Δ)', cond: { temperature: 'heat' } },
  { label: '电解 (通电)', cond: { electrolysis: true } },
];

const ORGANIC_PROBES: ProbeConfig[] = [
  { reagent: 'O2', label: '+ O2 (点燃)', cond: { temperature: 'ignite' } },
  { reagent: 'O2', label: '+ O2 (Cu, Δ)', cond: { temperature: 'heat', catalyst: 'Cu' } },
  { reagent: 'H2', label: '+ H2 (Ni, Δ)', cond: { temperature: 'heat', catalyst: 'Ni' } },
  { reagent: 'Br2', label: '+ Br2', cond: { temperature: 'room' } },
  { reagent: 'Br2', label: '+ Br2 (FeBr3)', cond: { temperature: 'room', catalyst: 'FeBr3' } },
  { reagent: 'HBr', label: '+ HBr', cond: { temperature: 'room' } },
  { reagent: 'HCl', label: '+ HCl', cond: { temperature: 'room' } },
  { reagent: 'H2O', label: '+ H2O (酸/催化)', cond: { temperature: 'heat', catalyst: 'H2SO4' } },
  { reagent: 'CH3COOH', label: '+ CH3COOH (浓H2SO4, Δ)', cond: { temperature: 'heat', catalyst: 'H2SO4_conc' } },
  { reagent: 'CH3CH2OH', label: '+ CH3CH2OH (浓H2SO4, Δ)', cond: { temperature: 'heat', catalyst: 'H2SO4_conc' } },
  { reagent: 'Na', label: '+ Na', cond: { temperature: 'room' } },
  { reagent: 'NaOH', label: '+ NaOH (aq)', cond: { temperature: 'heat', medium: 'aqueous' } },
  { reagent: 'NaOH', label: '+ NaOH (醇, Δ)', cond: { temperature: 'heat', medium: 'alcohol' } },
  { reagent: 'Na2CO3', label: '+ Na2CO3', cond: { temperature: 'room' } },
  { reagent: 'NaHCO3', label: '+ NaHCO3', cond: { temperature: 'room' } },
  { reagent: 'HNO3', label: '+ 浓HNO3 (浓H2SO4)', cond: { temperature: 'heat', catalyst: 'H2SO4_conc' } },
  { reagent: 'Cu(OH)2', label: '+ 新制 Cu(OH)2 (Δ)', cond: { temperature: 'heat' } },
  { reagent: 'KMnO4', label: '+ 酸性 KMnO4', cond: { temperature: 'room', medium: 'acidic' } },
  { label: '浓 H2SO4 消去 (Δ)', cond: { temperature: 'heat', catalyst: 'H2SO4_conc' } },
];

const IGNORED_SIDE_PRODUCTS = new Set(['H2O', 'KCl', 'NaCl', 'K2SO4', 'Na2SO4', 'HBr', 'HCl']);

/**
 * Dynamically probes standard reagents & conditions through the live Reaction Solver
 * up to depth 2 to synthesize an interactive Reaction Network Graph (转化关系图谱).
 */
export function generateReactionNetwork(seedFormula: string, maxNodes = 14): ReactionNetworkGraph {
  const seedGraph = parseSubstance(seedFormula);
  const nodesMap = new Map<string, ReactionNetworkNode>();
  const edges: ReactionNetworkEdge[] = [];
  const edgeKeys = new Set<string>();

  nodesMap.set(seedGraph.formula, {
    id: `node_${seedGraph.formula}`,
    formula: seedGraph.formula,
    nameZh: seedGraph.nameZh,
    graph: seedGraph,
    depth: 0,
    isSeed: true,
  });

  const expandQueue: Array<{ formula: string; depth: number }> = [{ formula: seedGraph.formula, depth: 0 }];

  while (expandQueue.length > 0 && nodesMap.size < maxNodes) {
    const curr = expandQueue.shift()!;
    if (curr.depth >= 2) continue;

    const currGraph = nodesMap.get(curr.formula)!.graph;
    const isOrganic =
      (currGraph.composition['C'] ?? 0) > 0 &&
      !['CO2', 'CO', 'H2CO3', 'CaCO3', 'Na2CO3', 'NaHCO3'].includes(currGraph.formula);
    const probes = isOrganic ? ORGANIC_PROBES : INORGANIC_PROBES;

    for (const p of probes) {
      if (nodesMap.size >= maxNodes && curr.depth > 0) break;
      const inputs = p.reagent ? [curr.formula, p.reagent] : [curr.formula];
      if (p.reagent === curr.formula) continue;

      const rxn = solveReaction(inputs, p.cond);
      if (!rxn.occurred || rxn.products.length === 0) continue;

      // Pick primary product (non-water, non-simple byproduct)
      const primaryProds = rxn.products.filter((pr) => !IGNORED_SIDE_PRODUCTS.has(pr.formula));
      const targets = primaryProds.length > 0 ? primaryProds.slice(0, 2) : [rxn.products[0]];

      for (const target of targets) {
        if (target.formula === curr.formula) continue;
        const eKey = `${curr.formula}->${target.formula}:${rxn.equationText}`;
        if (edgeKeys.has(eKey)) continue;

        if (!nodesMap.has(target.formula)) {
          if (nodesMap.size >= maxNodes) continue;
          nodesMap.set(target.formula, {
            id: `node_${target.formula}`,
            formula: target.formula,
            nameZh: target.graph.nameZh,
            graph: target.graph,
            depth: curr.depth + 1,
            isSeed: false,
          });
          if (curr.depth + 1 < 2) {
            expandQueue.push({ formula: target.formula, depth: curr.depth + 1 });
          }
        }

        edgeKeys.add(eKey);
        edges.push({
          id: `edge_${edges.length + 1}`,
          sourceFormula: curr.formula,
          targetFormula: target.formula,
          reagentLabel: p.label,
          conditionLabel: rxn.conditionSummaryZh,
          reaction: rxn,
        });
      }
    }
  }

  return {
    seedFormula: seedGraph.formula,
    nodes: Array.from(nodesMap.values()),
    edges,
  };
}
