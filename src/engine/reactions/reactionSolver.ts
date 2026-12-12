import type { MolecularGraph } from '../graph/types';
import type {
  BrokenBondDiff,
  FormedBondDiff,
  ReactionCondition,
  ReactionGraphDiff,
  ReactionResult,
  ReactionSpecies,
} from './types';
import { getInsolubleInfo, STRONG_ACIDS, STRONG_BASES, checkSaltSolubility } from '../data/thermodynamics';
import { decomposeIonicFormula, extractChargeAndCore } from '../graph/inorganicBuilder';
import { parseSubstance } from '../graph/parser';
import { balanceStoichiometryMatrix, type MatrixBalanceResult } from '../stoichiometry/matrixBalancer';
import { deduceInorganicReaction } from './inorganicRules';
import { deduceOrganicReaction } from './organicRules';

const GAS_FORMULAS = new Set(['H2', 'O2', 'N2', 'Cl2', 'CO2', 'CO', 'SO2', 'NH3', 'H2S', 'NO', 'NO2', 'CH4', 'C2H4', 'C2H2', 'CH2=CH2', 'CH#CH', 'CH≡CH']);
const HALO_GAS_OR_ACID = new Set(['HCl', 'HBr', 'HI']);
const LIQUID_FORMULAS = new Set(['H2O', 'Br2', 'H2O2', 'CH3CH2OH', 'C2H5OH', 'CH3COOH', 'CH3COOCH2CH3', 'C6H6', 'C6H5NO2', 'C6H5Br']);

function inferPhase(formula: string, condition: ReactionCondition, isProduct: boolean): 's' | 'l' | 'g' | 'aq' {
  const { charge } = extractChargeAndCore(formula);
  if (charge !== 0) return 'aq';
  if (GAS_FORMULAS.has(formula)) return 'g';
  if (HALO_GAS_OR_ACID.has(formula)) {
    return condition.medium === 'neat' || (isProduct && condition.temperature !== 'room') ? 'g' : 'aq';
  }
  if (LIQUID_FORMULAS.has(formula)) return 'l';
  const insol = getInsolubleInfo(formula);
  if (insol && (insol.status === 'insoluble' || insol.status === 'decomposes')) return 's';
  if (/^(Fe|Cu|Al|Zn|Mg|Na|K|Ca|Ag|Si|C|MnO2|Fe2O3|Fe3O4|CuO|Cu2O|Al2O3|CaO|CaCO3|Na2O2|SiO2|S|P|I2)$/.test(formula)) {
    return 's';
  }
  if (condition.medium === 'neat' || condition.temperature === 'high_temp' || condition.temperature === 'ignite') {
    if (isProduct && formula === 'H2O') return 'g';
  }
  return 'aq';
}

function buildGenericGraphDiff(reactants: ReactionSpecies[], products: ReactionSpecies[]): ReactionGraphDiff {
  const rBondList: BrokenBondDiff[] = [];
  const pBondList: FormedBondDiff[] = [];

  for (const r of reactants) {
    const atomMap = new Map(r.graph.atoms.map((a) => [a.id, a]));
    for (const b of r.graph.bonds) {
      rBondList.push({
        bondId: `${r.formula}_${b.id}`,
        fromAtomId: b.from,
        toAtomId: b.to,
        fromElement: atomMap.get(b.from)?.element ?? '?',
        toElement: atomMap.get(b.to)?.element ?? '?',
        oldOrder: b.order,
        bondEnergyKjMol: b.energyKjMol,
      });
    }
  }
  for (const p of products) {
    const atomMap = new Map(p.graph.atoms.map((a) => [a.id, a]));
    for (const b of p.graph.bonds) {
      pBondList.push({
        bondId: `${p.formula}_${b.id}`,
        fromAtomId: b.from,
        toAtomId: b.to,
        fromElement: atomMap.get(b.from)?.element ?? '?',
        toElement: atomMap.get(b.to)?.element ?? '?',
        newOrder: b.order,
        bondEnergyKjMol: b.energyKjMol,
      });
    }
  }

  // Oxidation state changes per element
  const rOx = new Map<string, number>();
  const pOx = new Map<string, number>();
  for (const r of reactants) {
    for (const a of r.graph.atoms) rOx.set(a.element, a.oxidationState);
  }
  for (const p of products) {
    for (const a of p.graph.atoms) pOx.set(a.element, a.oxidationState);
  }
  const oxidationChanges: ReactionGraphDiff['oxidationChanges'] = [];
  for (const [el, bOx] of rOx.entries()) {
    const aOx = pOx.get(el);
    if (aOx !== undefined && Math.abs(bOx - aOx) > 0.1) {
      oxidationChanges.push({ element: el, before: bOx, after: aOx });
    }
  }

  return {
    brokenBonds: rBondList.slice(0, 6),
    formedBonds: pBondList.slice(0, 6),
    hybridizationChanges: [],
    oxidationChanges,
    atomIdMappingPreserved: false,
  };
}

function deriveIonicEquation(
  reactants: ReactionSpecies[],
  products: ReactionSpecies[],
  preferIonic?: boolean
): { ionicText?: string; spectators?: string[] } {
  if (preferIonic) {
    const lhs = reactants.map((r) => `${r.coefficient > 1 ? r.coefficient : ''}${r.formula}`).join(' + ');
    const rhs = products.map((p) => `${p.coefficient > 1 ? p.coefficient : ''}${p.formula}${p.isGas ? '↑' : p.isPrecipitate ? '↓' : ''}`).join(' + ');
    return { ionicText: `${lhs} = ${rhs}`, spectators: [] };
  }

  // Only derive ionic equation if reaction happens in aqueous medium and involves ionic/acid/base species
  const hasAqueousElectrolyte = reactants.some(
    (r) => r.phase === 'aq' && (STRONG_ACIDS.has(r.formula) || STRONG_BASES.has(r.formula) || decomposeIonicFormula(r.formula).isIonic)
  );
  if (!hasAqueousElectrolyte) return {};

  const dissociateSide = (list: ReactionSpecies[]): Map<string, number> => {
    const counts = new Map<string, number>();
    const add = (tok: string, qty: number) => counts.set(tok, (counts.get(tok) ?? 0) + qty);

    for (const sp of list) {
      if (sp.phase !== 'aq' || sp.isPrecipitate || sp.isGas) {
        add(`${sp.formula}${sp.isGas ? '↑' : sp.isPrecipitate ? '↓' : ''}`, sp.coefficient);
        continue;
      }
      if (sp.formula === 'HCl' || sp.formula === 'HNO3' || sp.formula === 'HBr' || sp.formula === 'HI') {
        add('H+', sp.coefficient);
        add(`${sp.formula.slice(1)}-`, sp.coefficient);
      } else if (sp.formula === 'H2SO4') {
        add('H+', sp.coefficient * 2);
        add('SO4^2-', sp.coefficient);
      } else {
        const dec = decomposeIonicFormula(sp.formula);
        if (dec.isIonic && dec.cation && dec.anion) {
          const sol = checkSaltSolubility(dec.cation.formula, dec.anion.formula, sp.formula);
          if (sol.status === 'soluble' || STRONG_BASES.has(sp.formula)) {
            add(dec.cation.formula, sp.coefficient * dec.cation.count);
            add(dec.anion.formula, sp.coefficient * dec.anion.count);
          } else {
            add(sp.formula, sp.coefficient);
          }
        } else {
          add(sp.formula, sp.coefficient);
        }
      }
    }
    return counts;
  };

  const lhsMap = dissociateSide(reactants);
  const rhsMap = dissociateSide(products);
  const spectators: string[] = [];

  for (const [ion, lQty] of Array.from(lhsMap.entries())) {
    const rQty = rhsMap.get(ion);
    if (rQty && lQty > 0 && rQty > 0) {
      const cancel = Math.min(lQty, rQty);
      if (cancel === lQty && cancel === rQty) spectators.push(ion);
      lhsMap.set(ion, lQty - cancel);
      rhsMap.set(ion, rQty - cancel);
    }
  }

  const lhsEntries = Array.from(lhsMap.entries()).filter(([, c]) => c > 0);
  const rhsEntries = Array.from(rhsMap.entries()).filter(([, c]) => c > 0);
  if (lhsEntries.length === 0 || rhsEntries.length === 0) return {};

  // Divide by GCD of ionic coefficients
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const allVals = [...lhsEntries.map((e) => e[1]), ...rhsEntries.map((e) => e[1])];
  const g = allVals.reduce((acc, v) => gcd(acc, v), allVals[0]);

  const fmtSide = (entries: Array<[string, number]>) =>
    entries
      .map(([tok, c]) => {
        const k = c / g;
        return `${k > 1 ? k : ''}${tok}`;
      })
      .join(' + ');

  return {
    ionicText: `${fmtSide(lhsEntries)} = ${fmtSide(rhsEntries)}`,
    spectators,
  };
}

function estimateReactionEnthalpy(
  reactants: ReactionSpecies[],
  products: ReactionSpecies[],
  category: ReactionResult['category'],
  eCellVolt?: number,
  electronsTransferred?: number
): number {
  if (category === 'electrolysis') return 260;
  if (category === 'decomposition') return 95;
  if (category === 'acid_base') return -57;
  if (category === 'precipitation') return -28;
  if (category === 'redox' && eCellVolt && electronsTransferred) {
    // ΔG° ≈ -nFE° (~96.5 kJ/mol·V), ΔH roughly tracks exothermic redox
    return Math.round(-electronsTransferred * 45 * Math.max(0.4, eCellVolt));
  }

  // Sum covalent bond energies for reactants minus products (Hess's Law bond energy approximation!)
  let rEnergy = 0;
  let pEnergy = 0;
  let rBondTotal = 0;
  let pBondTotal = 0;
  for (const r of reactants) {
    const bSum = r.graph.bonds.reduce((s, b) => s + b.energyKjMol, 0);
    rEnergy += bSum * r.coefficient;
    rBondTotal += r.graph.bonds.length;
  }
  for (const p of products) {
    const bSum = p.graph.bonds.reduce((s, b) => s + b.energyKjMol, 0);
    pEnergy += bSum * p.coefficient;
    pBondTotal += p.graph.bonds.length;
  }
  if (rBondTotal > 0 && pBondTotal > 0 && Math.abs(rEnergy - pEnergy) > 5) {
    return Math.round(rEnergy - pEnergy);
  }
  return category === 'combustion' ? -890 : -65;
}

function formatConditionSummary(cond: ReactionCondition): string {
  const parts: string[] = [];
  const tempMap: Record<ReactionCondition['temperature'], string> = {
    cold: '冰水浴/低温',
    room: '常温常压',
    heat: '加热 (Δ)',
    high_temp: '高温煅烧',
    ignite: '点燃',
  };
  parts.push(tempMap[cond.temperature]);
  if (cond.concentration === 'concentrated') parts.push('浓溶液');
  if (cond.medium === 'acidic') parts.push('酸性介质');
  else if (cond.medium === 'alkaline') parts.push('碱性介质');
  else if (cond.medium === 'alcohol') parts.push('乙醇介质');
  if (cond.catalyst) parts.push(`催化剂/条件: ${cond.catalyst}`);
  if (cond.electrolysis) parts.push('通电/直流电解');
  return parts.join(' · ');
}

function balanceWithAutoWaterFlip(
  rGraphs: MolecularGraph[],
  pGraphs: MolecularGraph[]
): { rGraphs: MolecularGraph[]; pGraphs: MolecularGraph[]; balance: MatrixBalanceResult } {
  const toInputs = (list: MolecularGraph[]) =>
    list.map((g) => ({ formula: g.formula, composition: g.composition, charge: g.charge }));

  let res = balanceStoichiometryMatrix(toInputs(rGraphs), toInputs(pGraphs));
  if (res.balanced) return { rGraphs, pGraphs, balance: res };

  // Check if any species (e.g., H2O or H+) needs to flip sides due to negative coefficient
  if (res.negativeReactantIndices.length > 0 || res.negativeProductIndices.length > 0) {
    const nextR = [...rGraphs];
    const nextP = [...pGraphs];
    const flipR = res.negativeReactantIndices.filter((i) => ['H2O', 'H+', 'OH-'].includes(nextR[i].formula));
    const flipP = res.negativeProductIndices.filter((i) => ['H2O', 'H+', 'OH-'].includes(nextP[i].formula));
    if (flipR.length > 0 || flipP.length > 0) {
      const movedFromR = flipR.map((i) => nextR[i]);
      const movedFromP = flipP.map((i) => nextP[i]);
      const filteredR = nextR.filter((_, i) => !flipR.includes(i));
      const filteredP = nextP.filter((_, i) => !flipP.includes(i));
      filteredR.push(...movedFromP);
      filteredP.push(...movedFromR);
      const retry = balanceStoichiometryMatrix(toInputs(filteredR), toInputs(filteredP));
      if (retry.balanced) {
        return { rGraphs: filteredR, pGraphs: filteredP, balance: retry };
      }
    }
  }

  // If missing H2O on product or reactant side prevents balancing, try adding H2O
  const hasWater = rGraphs.some((g) => g.formula === 'H2O') || pGraphs.some((g) => g.formula === 'H2O');
  if (!hasWater) {
    const h2o = parseSubstance('H2O');
    const tryProd = balanceStoichiometryMatrix(toInputs(rGraphs), toInputs([...pGraphs, h2o]));
    if (tryProd.balanced) return { rGraphs, pGraphs: [...pGraphs, h2o], balance: tryProd };
    const tryReact = balanceStoichiometryMatrix(toInputs([...rGraphs, h2o]), toInputs(pGraphs));
    if (tryReact.balanced) return { rGraphs: [...rGraphs, h2o], pGraphs, balance: tryReact };
  }

  return { rGraphs, pGraphs, balance: res };
}

/**
 * Unified Rule-Based Reaction Deduction + Gaussian-Jordan Stoichiometry Balancer + Ionic & Graph Diff Engine.
 */
export function solveReaction(
  reactantsInput: string[],
  conditionInput?: Partial<ReactionCondition>
): ReactionResult {
  const condition: ReactionCondition = {
    temperature: conditionInput?.temperature ?? 'room',
    medium: conditionInput?.medium ?? 'aqueous',
    concentration: conditionInput?.concentration ?? 'dilute',
    catalyst: conditionInput?.catalyst,
    electrolysis: conditionInput?.electrolysis ?? false,
    excessReactantIndex: conditionInput?.excessReactantIndex,
  };

  const cleanInputs = reactantsInput.map((s) => s.trim()).filter(Boolean);
  const condStr = formatConditionSummary(condition);

  // 1. Try organic rule engine first
  const orgProposal = deduceOrganicReaction(cleanInputs, condition);
  if (orgProposal) {
    if (!orgProposal.occurred) {
      return {
        id: `rxn_${Date.now()}`,
        occurred: false,
        category: orgProposal.category,
        categoryZh: orgProposal.categoryZh,
        reactants: orgProposal.reactants.map((g) => ({
          formula: g.formula,
          coefficient: 1,
          phase: inferPhase(g.formula, condition, false),
          graph: g,
        })),
        products: [],
        equationText: `${cleanInputs.join(' + ')} ⇸ 不反应`,
        conditionSummaryZh: condStr,
        drivingForceZh: orgProposal.drivingForceZh,
        ruleExplanationZh: orgProposal.ruleExplanationZh,
        phenomenaZh: orgProposal.phenomenaZh,
        deltaHKjMol: 0,
        activationEnergyKjMol: 0,
        graphDiff: orgProposal.graphDiff,
      };
    }

    const rGraphs = orgProposal.reactants.map((g, i) =>
      orgProposal.reactantFormulasOverride?.[i] ? parseSubstance(orgProposal.reactantFormulasOverride[i]) : g
    );
    const pGraphs = orgProposal.products.map((g, i) =>
      orgProposal.productFormulasOverride?.[i] ? parseSubstance(orgProposal.productFormulasOverride[i]) : g
    );

    const { rGraphs: balR, pGraphs: balP, balance } = balanceWithAutoWaterFlip(rGraphs, pGraphs);
    const rSpecies: ReactionSpecies[] = balR.map((g, idx) => {
      const ph = inferPhase(g.formula, condition, false);
      return { formula: g.formula, coefficient: balance.reactantCoeffs[idx] ?? 1, phase: ph, graph: g };
    });
    const pSpecies: ReactionSpecies[] = balP.map((g, idx) => {
      const ph = inferPhase(g.formula, condition, true);
      const insol = getInsolubleInfo(g.formula);
      const isPrecip = ph === 's' && g.formula !== 'C';
      return {
        formula: g.formula,
        coefficient: balance.productCoeffs[idx] ?? 1,
        phase: ph,
        graph: g,
        isGas: ph === 'g' && !rSpecies.some((r) => r.phase === 'g') && g.formula !== 'H2O',
        isPrecipitate: isPrecip,
        precipitateColorHex: insol?.colorHex,
      };
    });

    const arrow = orgProposal.isReversible ? ' ⇌ ' : ' = ';
    const fmt = (sp: ReactionSpecies, isP: boolean) =>
      `${sp.coefficient > 1 ? sp.coefficient : ''}${sp.formula}${isP && sp.isGas ? '↑' : isP && sp.isPrecipitate ? '↓' : ''}`;
    const eqText = `${rSpecies.map((s) => fmt(s, false)).join(' + ')}${arrow}${pSpecies.map((s) => fmt(s, true)).join(' + ')}`;

    const diff =
      orgProposal.graphDiff.brokenBonds.length > 0 || orgProposal.graphDiff.formedBonds.length > 0
        ? orgProposal.graphDiff
        : buildGenericGraphDiff(rSpecies, pSpecies);

    const deltaH = estimateReactionEnthalpy(rSpecies, pSpecies, orgProposal.category);

    return {
      id: `rxn_${Date.now()}`,
      occurred: true,
      category: orgProposal.category,
      categoryZh: orgProposal.categoryZh,
      reactants: rSpecies,
      products: pSpecies,
      equationText: eqText,
      conditionSummaryZh: condStr,
      drivingForceZh: orgProposal.drivingForceZh,
      ruleExplanationZh: orgProposal.ruleExplanationZh,
      phenomenaZh: orgProposal.phenomenaZh,
      deltaHKjMol: deltaH,
      activationEnergyKjMol: orgProposal.activationEnergyKjMol ?? 45,
      isReversible: orgProposal.isReversible,
      matrixProof: balance,
      graphDiff: diff,
    };
  }

  // 2. Inorganic rule engine
  const inorg = deduceInorganicReaction(cleanInputs, condition);
  if (!inorg.occurred) {
    const rGraphs = inorg.reactantFormulas.map((f) => parseSubstance(f));
    return {
      id: `rxn_${Date.now()}`,
      occurred: false,
      category: inorg.category,
      categoryZh: inorg.categoryZh,
      reactants: rGraphs.map((g) => ({
        formula: g.formula,
        coefficient: 1,
        phase: inferPhase(g.formula, condition, false),
        graph: g,
      })),
      products: [],
      equationText: `${inorg.reactantFormulas.join(' + ')} ⇸ ${inorg.category === 'passivation' ? '钝化' : '不反应'}`,
      conditionSummaryZh: condStr,
      drivingForceZh: inorg.drivingForceZh,
      ruleExplanationZh: inorg.ruleExplanationZh,
      phenomenaZh: inorg.phenomenaZh,
      deltaHKjMol: 0,
      activationEnergyKjMol: 0,
      graphDiff: { brokenBonds: [], formedBonds: [], hybridizationChanges: [], oxidationChanges: [], atomIdMappingPreserved: false },
    };
  }

  const rawRGraphs = inorg.reactantFormulas.map((f) => parseSubstance(f));
  const rawPGraphs = inorg.productFormulas.map((f) => parseSubstance(f));
  const { rGraphs: balR, pGraphs: balP, balance } = balanceWithAutoWaterFlip(rawRGraphs, rawPGraphs);

  const rSpecies: ReactionSpecies[] = balR.map((g, idx) => ({
    formula: g.formula,
    coefficient: Math.max(1, balance.reactantCoeffs[idx] ?? 1),
    phase: inferPhase(g.formula, condition, false),
    graph: g,
  }));

  const hasReactantGas = rSpecies.some((r) => r.phase === 'g');
  const hasReactantSolid = rSpecies.some((r) => r.phase === 's');

  const pSpecies: ReactionSpecies[] = balP.map((g, idx) => {
    const ph = inferPhase(g.formula, condition, true);
    const insol = getInsolubleInfo(g.formula);
    const isGas = ph === 'g' && !hasReactantGas && g.formula !== 'H2O';
    const isPrecip = ph === 's' && !hasReactantSolid && (!!insol || g.formula === 'Ag' || g.formula === 'Cu');
    return {
      formula: g.formula,
      coefficient: Math.max(1, balance.productCoeffs[idx] ?? 1),
      phase: ph,
      graph: g,
      isGas,
      isPrecipitate: isPrecip,
      precipitateColorHex: insol?.colorHex,
    };
  });

  const arrow = inorg.isReversible ? ' ⇌ ' : ' = ';
  const fmt = (sp: ReactionSpecies, isP: boolean) =>
    `${sp.coefficient > 1 ? sp.coefficient : ''}${sp.formula}${isP && sp.isGas ? '↑' : isP && sp.isPrecipitate ? '↓' : ''}`;
  const eqText = `${rSpecies.map((s) => fmt(s, false)).join(' + ')}${arrow}${pSpecies.map((s) => fmt(s, true)).join(' + ')}`;

  const { ionicText, spectators } = deriveIonicEquation(rSpecies, pSpecies, inorg.preferIonic);
  const deltaH = estimateReactionEnthalpy(rSpecies, pSpecies, inorg.category, inorg.eCellVolt, inorg.electronsTransferred);
  const diff = buildGenericGraphDiff(rSpecies, pSpecies);

  return {
    id: `rxn_${Date.now()}`,
    occurred: true,
    category: inorg.category,
    categoryZh: inorg.categoryZh,
    reactants: rSpecies,
    products: pSpecies,
    equationText: eqText,
    ionicEquationText: ionicText,
    spectatorIons: spectators,
    conditionSummaryZh: condStr,
    drivingForceZh: inorg.drivingForceZh,
    ruleExplanationZh: inorg.ruleExplanationZh,
    phenomenaZh: inorg.phenomenaZh,
    deltaHKjMol: deltaH,
    activationEnergyKjMol: inorg.activationEnergyKjMol ?? 30,
    eCellVolt: inorg.eCellVolt,
    electronsTransferred: inorg.electronsTransferred,
    isReversible: inorg.isReversible,
    matrixProof: balance,
    graphDiff: diff,
    halfReactions: inorg.halfReactions,
  };
}
