import type { AtomNode, BondEdge, BondOrder, MolecularGraph } from '../graph/types';
import type { ReactionCategory, ReactionCondition, ReactionGraphDiff } from './types';
import { getElementData } from '../data/elements';
import { getAdjacency } from '../graph/electronicStructure';
import { countCarbonHydrogens } from '../graph/functionalGroups';
import { finalizeMolecularGraph, parseSubstance } from '../graph/parser';

export interface OrganicRuleProposal {
  occurred: boolean;
  category: ReactionCategory;
  categoryZh: string;
  reactants: MolecularGraph[];
  products: MolecularGraph[];
  productFormulasOverride?: string[];
  reactantFormulasOverride?: string[];
  drivingForceZh: string;
  ruleExplanationZh: string;
  phenomenaZh: string[];
  isReversible?: boolean;
  activationEnergyKjMol?: number;
  graphDiff: ReactionGraphDiff;
}

function cloneGraphWithPrefix(g: MolecularGraph, idPrefix = ''): MolecularGraph {
  const mapId = (id: string) => (idPrefix ? `${idPrefix}_${id}` : id);
  return {
    ...g,
    atoms: g.atoms.map((a) => ({
      ...a,
      id: mapId(a.id),
      position: { ...a.position },
      lonePairVectors: a.lonePairVectors.map((v) => ({ ...v })),
    })),
    bonds: g.bonds.map((b) => ({
      ...b,
      id: mapId(b.id),
      from: mapId(b.from),
      to: mapId(b.to),
    })),
    composition: { ...g.composition },
    dipoleMoment: { ...g.dipoleMoment },
    bondAngles: [],
    intermolecularForcesZh: [...g.intermolecularForcesZh],
    delocalizedSystems: [...g.delocalizedSystems],
    functionalGroups: g.functionalGroups.map((fg) => ({
      ...fg,
      atomIds: fg.atomIds.map(mapId),
      keyAtomId: mapId(fg.keyAtomId),
      reactiveSiteId: fg.reactiveSiteId ? mapId(fg.reactiveSiteId) : undefined,
      betaCarbonIds: fg.betaCarbonIds?.map(mapId),
    })),
  };
}

function makeNewAtom(id: string, element: string): AtomNode {
  return {
    id,
    element,
    formalCharge: 0,
    implicitHydrogens: 0,
    valenceElectrons: getElementData(element).valenceElectrons,
    sigmaBonds: 0,
    piBonds: 0,
    lonePairs: 0,
    stericNumber: 0,
    hybridization: 'none',
    oxidationState: 0,
    partialCharge: 0,
    position: { x: 0, y: 0, z: 0 },
    lonePairVectors: [],
  };
}

function makeNewBond(id: string, from: string, to: string, order: BondOrder = 1): BondEdge {
  return {
    id,
    from,
    to,
    order,
    isAromatic: false,
    lengthPm: 130,
    energyKjMol: 350,
    polarityDeltaEN: 0,
  };
}

function findBond(g: MolecularGraph, aId: string, bId: string): BondEdge | undefined {
  return g.bonds.find((b) => (b.from === aId && b.to === bId) || (b.from === bId && b.to === aId));
}

function removeBond(g: MolecularGraph, bondId: string) {
  g.bonds = g.bonds.filter((b) => b.id !== bondId);
}

/** Extract connected components of a transformed graph into separate MolecularGraph products. */
function splitConnectedComponents(combined: MolecularGraph): MolecularGraph[] {
  const adj = getAdjacency(combined);
  const visited = new Set<string>();
  const comps: MolecularGraph[] = [];

  for (const atom of combined.atoms) {
    if (visited.has(atom.id)) continue;
    const compAtomIds = new Set<string>();
    const q = [atom.id];
    visited.add(atom.id);
    while (q.length > 0) {
      const cur = q.shift()!;
      compAtomIds.add(cur);
      for (const n of adj.get(cur) ?? []) {
        if (!visited.has(n.neighborId)) {
          visited.add(n.neighborId);
          q.push(n.neighborId);
        }
      }
    }
    const subAtoms = combined.atoms.filter((a) => compAtomIds.has(a.id));
    const subBonds = combined.bonds.filter((b) => compAtomIds.has(b.from) && compAtomIds.has(b.to));
    const subGraph: MolecularGraph = {
      ...combined,
      id: `prod_${comps.length}_${Date.now()}`,
      rawInput: '',
      formula: '',
      displayFormula: '',
      atoms: subAtoms,
      bonds: subBonds,
      charge: subAtoms.reduce((s, a) => s + a.formalCharge, 0),
    };
    finalizeMolecularGraph(subGraph, false);
    comps.push(subGraph);
  }
  return comps;
}

function isOrganicGraph(g: MolecularGraph): boolean {
  if (!g.composition['C'] || g.composition['C'] === 0) return false;
  if (['CO2', 'CO', 'H2CO3', 'CS2', 'CaCO3', 'Na2CO3', 'NaHCO3'].includes(g.formula)) return false;
  if (g.isSaltOrIonic && !g.functionalGroups.some((f) => f.type === 'carboxylate')) return false;
  return true;
}

function buildDiffFromBeforeAfter(
  reactants: MolecularGraph[],
  products: MolecularGraph[]
): ReactionGraphDiff {
  const rBonds = new Map<string, { b: BondEdge; elA: string; elB: string }>();
  const pBonds = new Map<string, { b: BondEdge; elA: string; elB: string }>();
  const rAtomMap = new Map<string, AtomNode>();
  const pAtomMap = new Map<string, AtomNode>();

  for (const r of reactants) {
    for (const a of r.atoms) rAtomMap.set(a.id, a);
    for (const b of r.bonds) {
      rBonds.set(b.id, {
        b,
        elA: rAtomMap.get(b.from)?.element ?? '?',
        elB: rAtomMap.get(b.to)?.element ?? '?',
      });
    }
  }
  for (const p of products) {
    for (const a of p.atoms) pAtomMap.set(a.id, a);
    for (const b of p.bonds) {
      pBonds.set(b.id, {
        b,
        elA: pAtomMap.get(b.from)?.element ?? '?',
        elB: pAtomMap.get(b.to)?.element ?? '?',
      });
    }
  }

  const brokenBonds: ReactionGraphDiff['brokenBonds'] = [];
  const formedBonds: ReactionGraphDiff['formedBonds'] = [];

  for (const [id, rEntry] of rBonds.entries()) {
    const pEntry = pBonds.get(id);
    if (!pEntry) {
      brokenBonds.push({
        bondId: id,
        fromAtomId: rEntry.b.from,
        toAtomId: rEntry.b.to,
        fromElement: rEntry.elA,
        toElement: rEntry.elB,
        oldOrder: rEntry.b.order,
        bondEnergyKjMol: rEntry.b.energyKjMol,
      });
    } else if (pEntry.b.order < rEntry.b.order) {
      brokenBonds.push({
        bondId: id,
        fromAtomId: rEntry.b.from,
        toAtomId: rEntry.b.to,
        fromElement: rEntry.elA,
        toElement: rEntry.elB,
        oldOrder: rEntry.b.order,
        newOrder: pEntry.b.order,
        bondEnergyKjMol: Math.round(rEntry.b.energyKjMol - pEntry.b.energyKjMol),
      });
    } else if (pEntry.b.order > rEntry.b.order) {
      formedBonds.push({
        bondId: id,
        fromAtomId: pEntry.b.from,
        toAtomId: pEntry.b.to,
        fromElement: pEntry.elA,
        toElement: pEntry.elB,
        oldOrder: rEntry.b.order,
        newOrder: pEntry.b.order,
        bondEnergyKjMol: Math.round(pEntry.b.energyKjMol - rEntry.b.energyKjMol),
      });
    }
  }

  for (const [id, pEntry] of pBonds.entries()) {
    if (!rBonds.has(id)) {
      formedBonds.push({
        bondId: id,
        fromAtomId: pEntry.b.from,
        toAtomId: pEntry.b.to,
        fromElement: pEntry.elA,
        toElement: pEntry.elB,
        newOrder: pEntry.b.order,
        bondEnergyKjMol: pEntry.b.energyKjMol,
      });
    }
  }

  const hybridizationChanges: ReactionGraphDiff['hybridizationChanges'] = [];
  for (const [id, rA] of rAtomMap.entries()) {
    const pA = pAtomMap.get(id);
    if (pA && rA.hybridization !== pA.hybridization) {
      hybridizationChanges.push({
        atomId: id,
        element: rA.element,
        before: rA.hybridization,
        after: pA.hybridization,
      });
    }
  }

  return {
    brokenBonds,
    formedBonds,
    hybridizationChanges,
    oxidationChanges: [],
    atomIdMappingPreserved: true,
  };
}

/**
 * Main Rule-Based Organic Reaction Solver: performs Subgraph Matching & direct Molecular Graph edge mutations.
 */
export function deduceOrganicReaction(
  rawReactants: string[],
  condition: ReactionCondition
): OrganicRuleProposal | null {
  const clean = rawReactants.map((r) => r.trim().replace(/\((aq|s|l|g)\)$/i, '')).filter(Boolean);
  if (clean.length === 0) return null;

  const parsedGraphs = clean.map((f, idx) => cloneGraphWithPrefix(parseSubstance(f), `r${idx}`));
  const orgIdx = parsedGraphs.findIndex(isOrganicGraph);
  if (orgIdx === -1) return null;

  const org = parsedGraphs[orgIdx];
  const others = parsedGraphs.filter((_, i) => i !== orgIdx);
  const otherFormulas = clean.filter((_, i) => i !== orgIdx);

  // 1. Combustion with O2 (ignite / high_temp)
  if (otherFormulas.includes('O2') && (condition.temperature === 'ignite' || condition.temperature === 'high_temp')) {
    const prodFormulas = ['CO2', 'H2O'];
    if ((org.composition['N'] ?? 0) > 0) prodFormulas.push('N2');
    if ((org.composition['Cl'] ?? 0) > 0) prodFormulas.push('HCl');
    const prods = prodFormulas.map((f) => parseSubstance(f));
    return {
      occurred: true,
      category: 'combustion',
      categoryZh: '有机物完全燃烧氧化反应',
      reactants: parsedGraphs,
      products: prods,
      drivingForceZh: '有机物中的碳、氢元素被 O2 彻底氧化生成 CO2 与 H2O，释放大量燃烧热',
      ruleExplanationZh: `根据分子中 C/H/O 原子守恒，${org.nameZh} 完全燃烧生成 CO2 与 H2O。`,
      phenomenaZh: ['剧烈燃烧放热（含苯环/炔烃等含碳量高的物质燃烧产生浓烈黑烟）'],
      activationEnergyKjMol: 65,
      graphDiff: {
        brokenBonds: org.bonds.slice(0, 4).map((b) => ({
          bondId: b.id,
          fromAtomId: b.from,
          toAtomId: b.to,
          fromElement: org.atoms.find((a) => a.id === b.from)?.element ?? 'C',
          toElement: org.atoms.find((a) => a.id === b.to)?.element ?? 'H',
          oldOrder: b.order,
          bondEnergyKjMol: b.energyKjMol,
        })),
        formedBonds: [],
        hybridizationChanges: [],
        oxidationChanges: [],
        atomIdMappingPreserved: false,
      },
    };
  }

  // 2. Esterification: Carboxylic acid + Alcohol (2 organic reactants!)
  const orgCount = parsedGraphs.filter(isOrganicGraph).length;
  if (orgCount === 2) {
    const g0 = parsedGraphs[0];
    const g1 = parsedGraphs[1];
    const g0Carboxyl = g0.functionalGroups.find((f) => f.type === 'carboxyl');
    const g1Alcohol = g1.functionalGroups.find((f) => f.type === 'alcohol');
    const g1Carboxyl = g1.functionalGroups.find((f) => f.type === 'carboxyl');
    const g0Alcohol = g0.functionalGroups.find((f) => f.type === 'alcohol');

    const acidGraph = g0Carboxyl && g1Alcohol ? g0 : g1Carboxyl && g0Alcohol ? g1 : null;
    const alcGraph = acidGraph === g0 ? g1 : acidGraph === g1 ? g0 : null;

    if (acidGraph && alcGraph) {
      const carb = acidGraph.functionalGroups.find((f) => f.type === 'carboxyl')!;
      const alc = alcGraph.functionalGroups.find((f) => f.type === 'alcohol')!;
      // Acyl-oxygen cleavage: break C_acyl - O_oh on acid; break O_alc - H_oh on alcohol
      const acylCId = carb.atomIds[0];
      const acidOhOId = carb.atomIds[2];
      const alcOId = alc.atomIds[0];
      const alcHId = alc.atomIds[1];

      const bAcidCO = findBond(acidGraph, acylCId, acidOhOId)!;
      const bAlcOH = findBond(alcGraph, alcOId, alcHId)!;

      const combined: MolecularGraph = {
        ...cloneGraphWithPrefix(acidGraph),
        atoms: [...acidGraph.atoms.map((a) => ({ ...a })), ...alcGraph.atoms.map((a) => ({ ...a }))],
        bonds: [...acidGraph.bonds.map((b) => ({ ...b })), ...alcGraph.bonds.map((b) => ({ ...b }))],
      };

      removeBond(combined, bAcidCO.id);
      removeBond(combined, bAlcOH.id);
      combined.bonds.push(makeNewBond('b_ester_CO', acylCId, alcOId, 1));
      combined.bonds.push(makeNewBond('b_water_OH', acidOhOId, alcHId, 1));

      const products = splitConnectedComponents(combined);
      const diff = buildDiffFromBeforeAfter(parsedGraphs, products);

      return {
        occurred: true,
        category: 'esterification',
        categoryZh: '酯化反应 (酸脱羟基，醇脱氢)',
        reactants: parsedGraphs,
        products,
        drivingForceZh: '浓硫酸作催化剂与吸水剂吸收生成的 H2O，促使可逆酯化平衡向右移动',
        ruleExplanationZh: `羧酸 (${acidGraph.nameZh}) 脱去酰基上的 —OH，醇 (${alcGraph.nameZh}) 脱去羟基上的 —H，重新成键生成酯 (${products[0].nameZh}) 与 H2O（同位素示踪法已证实断键位点）。`,
        phenomenaZh: ['加热后在饱和碳酸钠溶液液面上层析出具有果香味的油状液体'],
        isReversible: true,
        activationEnergyKjMol: condition.catalyst === 'H2SO4_conc' ? 45 : 75,
        graphDiff: diff,
      };
    }
  }

  // 3. Ester Hydrolysis (ester + H2O or NaOH)
  const esterGroup = org.functionalGroups.find((f) => f.type === 'ester');
  if (esterGroup && (otherFormulas.includes('H2O') || otherFormulas.includes('NaOH') || otherFormulas.includes('KOH'))) {
    const isAlkaline = otherFormulas.includes('NaOH') || otherFormulas.includes('KOH');
    const waterOrBase = others[0];
    const acylCId = esterGroup.atomIds[0];
    const bridgeOId = esterGroup.atomIds[2];
    const esterBond = findBond(org, acylCId, bridgeOId)!;

    if (!isAlkaline) {
      // Acidic hydrolysis with H2O (adds H to bridgeOId, OH to acylCId)
      const h2oO = waterOrBase.atoms.find((a) => a.element === 'O')!;
      const h2oHs = waterOrBase.atoms.filter((a) => a.element === 'H');
      const hTransfer = h2oHs[0];
      const bWaterOH = findBond(waterOrBase, h2oO.id, hTransfer.id)!;

      const combined: MolecularGraph = {
        ...cloneGraphWithPrefix(org),
        atoms: [...org.atoms.map((a) => ({ ...a })), ...waterOrBase.atoms.map((a) => ({ ...a }))],
        bonds: [...org.bonds.map((b) => ({ ...b })), ...waterOrBase.bonds.map((b) => ({ ...b }))],
      };
      removeBond(combined, esterBond.id);
      removeBond(combined, bWaterOH.id);
      combined.bonds.push(makeNewBond('b_hydro_CO', acylCId, h2oO.id, 1));
      combined.bonds.push(makeNewBond('b_hydro_OH', bridgeOId, hTransfer.id, 1));

      const products = splitConnectedComponents(combined);
      return {
        occurred: true,
        category: 'hydrolysis',
        categoryZh: '酯的酸性可逆水解反应',
        reactants: parsedGraphs,
        products,
        drivingForceZh: '稀酸催化下发生酯化逆反应（可逆反应）',
        ruleExplanationZh: '水分子断裂一个 O—H 键，—OH 接回酰基碳生成羧酸，—H 接回烷氧基生成醇。',
        phenomenaZh: ['油状酯层逐渐减少'],
        isReversible: true,
        activationEnergyKjMol: 52,
        graphDiff: buildDiffFromBeforeAfter(parsedGraphs, products),
      };
    } else {
      // Alkaline saponification: ester + NaOH -> carboxylate salt + alcohol (irreversible!)
      const alkaliName = otherFormulas.find((f) => f === 'NaOH' || f === 'KOH')!;
      const metal = alkaliName.replace('OH', '');
      const ohO = { ...waterOrBase.atoms.find((a) => a.element === 'O')!, formalCharge: 0 };
      const ohH = { ...waterOrBase.atoms.find((a) => a.element === 'H')!, formalCharge: 0 };
      const extraAcidH = makeNewAtom('sap_acid_H', 'H');
      const combined: MolecularGraph = {
        ...cloneGraphWithPrefix(org),
        atoms: [...org.atoms.map((a) => ({ ...a })), ohO, ohH, extraAcidH],
        bonds: [...org.bonds.map((b) => ({ ...b }))],
      };
      removeBond(combined, esterBond.id);
      combined.bonds.push(
        makeNewBond('b_sap_CO', acylCId, ohO.id, 1),
        makeNewBond('b_sap_acidOH', ohO.id, extraAcidH.id, 1),
        makeNewBond('b_sap_alcOH', bridgeOId, ohH.id, 1)
      );
      const split = splitConnectedComponents(combined);
      const acidProd = split.find((p) => p.functionalGroups.some((g) => g.type === 'carboxyl')) ?? split[0];
      const alcProd = split.find((p) => p !== acidProd) ?? split[1];
      const saltFormula = acidProd.composition['C'] === 2
        ? `CH3COO${metal}`
        : acidProd.composition['C'] === 1
        ? `HCOO${metal}`
        : `RCOO${metal}`;
      const saltGraph = parseSubstance(saltFormula);

      return {
        occurred: true,
        category: 'hydrolysis',
        categoryZh: '酯的碱性水解 (皂化反应)',
        reactants: parsedGraphs,
        products: [saltGraph, alcProd],
        drivingForceZh: 'OH- 中和生成的羧酸生成稳定羧酸盐，使水解平衡彻底向右移动（不可逆）',
        ruleExplanationZh: `酯基酰氧键断裂，羧酸部分被 ${alkaliName} 中和为 ${saltFormula}，同时释放醇 ${alcProd.nameZh}。`,
        phenomenaZh: ['油状酯层逐渐消失，最终溶液澄清均一'],
        isReversible: false,
        activationEnergyKjMol: 42,
        graphDiff: buildDiffFromBeforeAfter(parsedGraphs, split),
      };
    }
  }

  // 4. Alkene Addition (C=C + Br2 / Cl2 / HBr / HCl / H2 / H2O) — Markovnikov Rule!
  const alkene = org.functionalGroups.find((f) => f.type === 'alkene');
  if (alkene && others.length === 1) {
    const reagent = others[0];
    const rFormula = otherFormulas[0];
    const [c1Id, c2Id] = alkene.atomIds;
    const piBond = findBond(org, c1Id, c2Id)!;

    if (['H2', 'Cl2', 'Br2', 'I2'].includes(rFormula)) {
      const a0 = reagent.atoms[0];
      const a1 = reagent.atoms[1];
      const rBond = reagent.bonds[0];
      const combined: MolecularGraph = {
        ...cloneGraphWithPrefix(org),
        atoms: [...org.atoms.map((a) => ({ ...a })), { ...a0 }, { ...a1 }],
        bonds: [...org.bonds.map((b) => ({ ...b })), { ...rBond }],
      };
      const targetBond = combined.bonds.find((b) => b.id === piBond.id)!;
      targetBond.order = 1; // Break pi bond
      removeBond(combined, rBond.id);
      combined.bonds.push(makeNewBond('b_add_1', c1Id, a0.id, 1));
      combined.bonds.push(makeNewBond('b_add_2', c2Id, a1.id, 1));
      const products = splitConnectedComponents(combined);

      return {
        occurred: true,
        category: 'addition',
        categoryZh: rFormula === 'H2' ? '烯烃催化加氢反应' : '烯烃亲电加成反应',
        reactants: parsedGraphs,
        products,
        drivingForceZh: '碳碳双键中键能较弱的 π 键断裂，转化为两个更稳定的 σ 单键 (ΔH < 0)',
        ruleExplanationZh: `双键两端的碳原子从 sp2 杂化转为 sp3 杂化，${rFormula} 断键分别加成至双键两端碳上生成 ${products[0].nameZh}。`,
        phenomenaZh: rFormula === 'Br2' ? ['溴水或溴的四氯化碳溶液橙红色褪去'] : ['发生加成反应'],
        activationEnergyKjMol: rFormula === 'H2' ? 45 : 20,
        graphDiff: buildDiffFromBeforeAfter(parsedGraphs, products),
      };
    }

    if (['HCl', 'HBr', 'HI', 'H2O'].includes(rFormula)) {
      // Markovnikov Rule: count H atoms on c1 vs c2
      const h1 = countCarbonHydrogens(org, c1Id);
      const h2 = countCarbonHydrogens(org, c2Id);
      const hTargetC = h1 >= h2 ? c1Id : c2Id; // "氢多加氢"
      const xTargetC = h1 >= h2 ? c2Id : c1Id; // "氢少加 X/OH"

      const rH = reagent.atoms.find((a) => a.element === 'H')!;
      const rX = reagent.atoms.find((a) => a.id !== rH.id && a.element !== 'H')!;
      const breakBond = findBond(reagent, rH.id, rX.id)!;

      const combined: MolecularGraph = {
        ...cloneGraphWithPrefix(org),
        atoms: [...org.atoms.map((a) => ({ ...a })), ...reagent.atoms.map((a) => ({ ...a }))],
        bonds: [...org.bonds.map((b) => ({ ...b })), ...reagent.bonds.map((b) => ({ ...b }))],
      };
      combined.bonds.find((b) => b.id === piBond.id)!.order = 1;
      removeBond(combined, breakBond.id);
      combined.bonds.push(makeNewBond('b_mark_H', hTargetC, rH.id, 1));
      combined.bonds.push(makeNewBond('b_mark_X', xTargetC, rX.id, 1));
      const products = splitConnectedComponents(combined);

      return {
        occurred: true,
        category: 'addition',
        categoryZh: '烯烃马氏规则不对称加成反应',
        reactants: parsedGraphs,
        products,
        drivingForceZh: '生成更稳定的碳正离子中间体（马氏规则：氢加在含氢较多的不饱和碳上）',
        ruleExplanationZh: `两个双键碳上原有氢数分别为 ${h1} 和 ${h2}，依据马氏规则，H 优先加到含氢较多的碳上，-${rX.element === 'O' ? 'OH' : rX.element} 加到含氢较少的碳上，主产物为 ${products[0].nameZh}。`,
        phenomenaZh: [`主产物为 ${products[0].nameZh}`],
        activationEnergyKjMol: rFormula === 'H2O' ? 50 : 28,
        graphDiff: buildDiffFromBeforeAfter(parsedGraphs, products),
      };
    }
  }

  // 5. Alkyne Addition (C≡C + H2 / Br2 / HCl)
  const alkyne = org.functionalGroups.find((f) => f.type === 'alkyne');
  if (alkyne && others.length === 1) {
    const rFormula = otherFormulas[0];
    const [c1Id, c2Id] = alkyne.atomIds;
    const tripleBond = findBond(org, c1Id, c2Id)!;

    if (rFormula === 'HCl' || rFormula === 'Br2' || rFormula === 'H2') {
      const reagent = others[0];
      const a0 = reagent.atoms[0];
      const a1 = reagent.atoms[1];
      const rBond = reagent.bonds[0];
      const combined: MolecularGraph = {
        ...cloneGraphWithPrefix(org),
        atoms: [...org.atoms.map((a) => ({ ...a })), { ...a0 }, { ...a1 }],
        bonds: [...org.bonds.map((b) => ({ ...b })), { ...rBond }],
      };
      // If excess H2 or Br2 and excessReactantIndex === others idx -> full saturation
      const fullSaturate =
        (rFormula === 'H2' || rFormula === 'Br2') &&
        condition.excessReactantIndex === clean.indexOf(rFormula);

      if (fullSaturate) {
        const extraA0 = makeNewAtom('ex_0', a0.element);
        const extraA1 = makeNewAtom('ex_1', a1.element);
        combined.atoms.push(extraA0, extraA1);
        combined.bonds.find((b) => b.id === tripleBond.id)!.order = 1;
        removeBond(combined, rBond.id);
        combined.bonds.push(
          makeNewBond('b_alk_1', c1Id, a0.id, 1),
          makeNewBond('b_alk_2', c2Id, a1.id, 1),
          makeNewBond('b_alk_3', c1Id, extraA0.id, 1),
          makeNewBond('b_alk_4', c2Id, extraA1.id, 1)
        );
      } else {
        combined.bonds.find((b) => b.id === tripleBond.id)!.order = 2;
        removeBond(combined, rBond.id);
        combined.bonds.push(
          makeNewBond('b_alk_1', c1Id, a0.id, 1),
          makeNewBond('b_alk_2', c2Id, a1.id, 1)
        );
      }
      const products = splitConnectedComponents(combined);
      return {
        occurred: true,
        category: 'addition',
        categoryZh: fullSaturate ? '炔烃完全加成反应 (1:2)' : '炔烃分步加成反应 (1:1)',
        reactants: parsedGraphs,
        products,
        drivingForceZh: '碳碳三键含两个 π 键，可分步或完全发生亲电/催化加成',
        ruleExplanationZh: `碳碳三键从 sp 杂化转变为 ${fullSaturate ? 'sp3' : 'sp2'} 杂化，生成 ${products[0].nameZh}。`,
        phenomenaZh: rFormula === 'Br2' ? ['溴水橙红色迅速褪去'] : ['发生炔烃加成'],
        activationEnergyKjMol: 35,
        graphDiff: buildDiffFromBeforeAfter(parsedGraphs, products),
      };
    }
  }

  // 6. Alcohol Dehydration / Elimination (Zaitsev Rule!)
  const alcohol = org.functionalGroups.find((f) => f.type === 'alcohol');
  if (
    alcohol &&
    (condition.catalyst === 'H2SO4_conc' || otherFormulas.includes('H2SO4')) &&
    (condition.temperature === 'heat' || condition.temperature === 'high_temp')
  ) {
    const alphaCId = alcohol.keyAtomId;
    const oId = alcohol.atomIds[0];
    const betaCarbons = alcohol.betaCarbonIds ?? [];
    const adj = getAdjacency(org);
    const atomMap = new Map(org.atoms.map((a) => [a.id, a]));

    // Find beta-carbons that have at least 1 H, pick fewest H (Zaitsev!)
    const eligibleBetas = betaCarbons
      .map((bcId) => {
        const hs = (adj.get(bcId) ?? [])
          .filter((n) => atomMap.get(n.neighborId)?.element === 'H')
          .map((n) => n.neighborId);
        return { bcId, hCount: hs.length, hIds: hs };
      })
      .filter((b) => b.hCount > 0)
      .sort((a, b) => a.hCount - b.hCount);

    if (eligibleBetas.length === 0) {
      return {
        occurred: false,
        category: 'no_reaction',
        categoryZh: '无法发生消去反应 (无 β-H)',
        reactants: parsedGraphs,
        products: [],
        drivingForceZh: '该醇羟基的 β-碳上不存在氢原子（或无 β-碳），不满足消去反应结构条件',
        ruleExplanationZh: `${org.nameZh} 中与羟基相邻的 α-碳旁没有可脱去的 β-H，因此无法通过浓硫酸消去生成烯烃（如甲醇或新戊醇均不可消去）。`,
        phenomenaZh: ['不能发生分子内脱水消去生成烯烃'],
        graphDiff: { brokenBonds: [], formedBonds: [], hybridizationChanges: [], oxidationChanges: [], atomIdMappingPreserved: true },
      };
    }

    const chosenBeta = eligibleBetas[0];
    const betaHId = chosenBeta.hIds[0];
    const bCO = findBond(org, alphaCId, oId)!;
    const bBetaCH = findBond(org, chosenBeta.bcId, betaHId)!;
    const bAlphaBeta = findBond(org, alphaCId, chosenBeta.bcId)!;

    const mut = cloneGraphWithPrefix(org);
    removeBond(mut, bCO.id);
    removeBond(mut, bBetaCH.id);
    mut.bonds.find((b) => b.id === bAlphaBeta.id)!.order = 2;
    mut.bonds.push(makeNewBond('b_elim_OH', oId, betaHId, 1));

    const products = splitConnectedComponents(mut);
    return {
      occurred: true,
      category: 'elimination',
      categoryZh: '醇分子内消去脱水 (扎伊采夫规则)',
      reactants: [org],
      products,
      drivingForceZh: '扎伊采夫规则：优先脱去含氢较少的 β-碳上的氢，生成取代基更多、更稳定的内烯烃 + H2O',
      ruleExplanationZh: `浓硫酸共热使 α-C—O 键与 β-C—H 键断裂，碳原子由 sp3 转为 sp2 杂化形成 C=C 双键，主产物为 ${products.find((p) => p.formula !== 'H2O')?.nameZh}。`,
      phenomenaZh: ['加热产生烯烃气体或油状产物（可使溴水/酸性高锰酸钾褪色）'],
      activationEnergyKjMol: 68,
      graphDiff: buildDiffFromBeforeAfter([org], products),
    };
  }

  // 7. Haloalkane Elimination (NaOH_alc + heat) vs Hydrolysis (NaOH_aq + heat)
  const halo = org.functionalGroups.find((f) => f.type === 'haloalkane');
  if (halo && (otherFormulas.includes('NaOH') || otherFormulas.includes('KOH'))) {
    const alkaliName = otherFormulas.find((f) => f === 'NaOH' || f === 'KOH')!;
    const metal = alkaliName.replace('OH', '');
    const alphaCId = halo.keyAtomId;
    const halId = halo.reactiveSiteId!;
    const halEl = org.atoms.find((a) => a.id === halId)!.element;

    if (condition.medium === 'alcohol' || condition.catalyst === 'ethanol') {
      const betaCarbons = halo.betaCarbonIds ?? [];
      const adj = getAdjacency(org);
      const atomMap = new Map(org.atoms.map((a) => [a.id, a]));
      const eligibleBetas = betaCarbons
        .map((bcId) => {
          const hs = (adj.get(bcId) ?? [])
            .filter((n) => atomMap.get(n.neighborId)?.element === 'H')
            .map((n) => n.neighborId);
          return { bcId, hCount: hs.length, hIds: hs };
        })
        .filter((b) => b.hCount > 0)
        .sort((a, b) => a.hCount - b.hCount);

      if (eligibleBetas.length === 0) {
        return {
          occurred: false,
          category: 'no_reaction',
          categoryZh: '卤代烃无法发生消去反应 (无 β-H)',
          reactants: parsedGraphs,
          products: [],
          drivingForceZh: '与卤原子相邻的 β-碳上没有氢原子，不满足卤代烃消去条件',
          ruleExplanationZh: `${org.nameZh} 缺乏 β-H，在强碱醇溶液共热下不能脱去 H${halEl} 生成不饱和键。`,
          phenomenaZh: ['无烯烃产生'],
          graphDiff: { brokenBonds: [], formedBonds: [], hybridizationChanges: [], oxidationChanges: [], atomIdMappingPreserved: true },
        };
      }
      const chosenBeta = eligibleBetas[0];
      const betaHId = chosenBeta.hIds[0];
      const bCX = findBond(org, alphaCId, halId)!;
      const bBetaCH = findBond(org, chosenBeta.bcId, betaHId)!;
      const bAlphaBeta = findBond(org, alphaCId, chosenBeta.bcId)!;

      const mut = cloneGraphWithPrefix(org);
      removeBond(mut, bCX.id);
      removeBond(mut, bBetaCH.id);
      mut.bonds.find((b) => b.id === bAlphaBeta.id)!.order = 2;
      const h2oO = makeNewAtom('h2o_O', 'O');
      const h2oH = makeNewAtom('h2o_H', 'H');
      mut.atoms.push(h2oO, h2oH);
      mut.bonds.push(makeNewBond('b_oh1', h2oO.id, betaHId, 1), makeNewBond('b_oh2', h2oO.id, h2oH.id, 1));
      const parts = splitConnectedComponents(mut);
      const alkeneProd = parts.find((p) => p.composition['C'] > 0)!;
      const saltF = `${metal}${halEl}`;
      const prods = [alkeneProd, parseSubstance(saltF), parseSubstance('H2O')];

      return {
        occurred: true,
        category: 'elimination',
        categoryZh: '卤代烃醇碱消去反应 (扎伊采夫规则)',
        reactants: parsedGraphs,
        products: prods,
        drivingForceZh: '醇溶液中强碱夺取 β-H 并脱去卤素离子，依据扎伊采夫规则生成主产物烯烃',
        ruleExplanationZh: `${org.nameZh} 在 ${alkaliName} 乙醇溶液加热条件下消去 H${halEl} 生成 ${alkeneProd.nameZh}。`,
        phenomenaZh: [`生成不饱和烯烃 ${alkeneProd.nameZh} 及 ${saltF}`],
        activationEnergyKjMol: 55,
        graphDiff: buildDiffFromBeforeAfter(parsedGraphs, parts),
      };
    }

    // Aqueous NaOH Hydrolysis (SN substitution: C-X -> C-OH)
    const bCX = findBond(org, alphaCId, halId)!;
    const mut = cloneGraphWithPrefix(org);
    removeBond(mut, bCX.id);
    const newO = makeNewAtom('hyd_O', 'O');
    const newH = makeNewAtom('hyd_H', 'H');
    mut.atoms.push(newO, newH);
    mut.bonds.push(makeNewBond('b_hyd_CO', alphaCId, newO.id, 1));
    mut.bonds.push(makeNewBond('b_hyd_OH', newO.id, newH.id, 1));
    const parts = splitConnectedComponents(mut);
    const alcProd = parts.find((p) => p.composition['C'] > 0)!;
    const saltF = `${metal}${halEl}`;

    return {
      occurred: true,
      category: 'hydrolysis',
      categoryZh: '卤代烃水碱水解 (取代反应)',
      reactants: parsedGraphs,
      products: [alcProd, parseSubstance(saltF)],
      drivingForceZh: 'OH- 作为亲核试剂取代卤原子生成醇，反应不可逆进行到底',
      ruleExplanationZh: `在水溶液中加热时，C—${halEl} 键断裂被 —OH 取代生成 ${alcProd.nameZh} 与 ${saltF}（记忆口诀：无醇成醇，有醇成烯）。`,
      phenomenaZh: [`油状卤代烃逐渐溶解，生成 ${alcProd.nameZh}（酸化后滴加 AgNO3 可检验 ${halEl}-）`],
      activationEnergyKjMol: 48,
      graphDiff: buildDiffFromBeforeAfter(parsedGraphs, parts),
    };
  }

  // 8. Alcohol Catalytic Oxidation (O2 + Cu/Ag, heat OR CuO, heat) & Strong Oxidation (KMnO4)
  if (
    alcohol &&
    (otherFormulas.includes('O2') || otherFormulas.includes('CuO') || otherFormulas.includes('KMnO4'))
  ) {
    const alphaH = alcohol.alphaHydrogens ?? 0;
    if (alphaH === 0) {
      return {
        occurred: false,
        category: 'no_reaction',
        categoryZh: '叔醇不能发生催化氧化 (无 α-H)',
        reactants: parsedGraphs,
        products: [],
        drivingForceZh: '羟基相连的 α-碳原子上没有氢原子，无法脱去两个氢形成碳氧双键',
        ruleExplanationZh: `${org.nameZh} 为叔醇（α-H = 0），既不能发生 Cu/Ag 催化氧化，也不易被酸性高锰酸钾氧化。`,
        phenomenaZh: ['紫色高锰酸钾溶液不褪色，Cu 丝表面无变化'],
        graphDiff: { brokenBonds: [], formedBonds: [], hybridizationChanges: [], oxidationChanges: [], atomIdMappingPreserved: true },
      };
    }

    const alphaCId = alcohol.keyAtomId;
    const oId = alcohol.atomIds[0];
    const ohHId = alcohol.atomIds[1];
    const adj = getAdjacency(org);
    const alphaHId = (adj.get(alphaCId) ?? []).find((n) => org.atoms.find((a) => a.id === n.neighborId)?.element === 'H')!.neighborId;

    if (otherFormulas.includes('KMnO4') && (alcohol.degree ?? 1) === 1) {
      // Primary alcohol -> Carboxylic acid
      const mut = cloneGraphWithPrefix(org);
      const bCH = findBond(mut, alphaCId, alphaHId)!;
      const bOH = findBond(mut, oId, ohHId)!;
      removeBond(mut, bCH.id);
      removeBond(mut, bOH.id);
      mut.bonds.find((b) => (b.from === alphaCId && b.to === oId) || (b.to === alphaCId && b.from === oId))!.order = 2;
      const oxO = makeNewAtom('ox_O', 'O');
      const oxH = makeNewAtom('ox_H', 'H');
      mut.atoms.push(oxO, oxH);
      mut.bonds.push(makeNewBond('b_ox_CO', alphaCId, oxO.id, 1), makeNewBond('b_ox_OH', oxO.id, oxH.id, 1));
      const parts = splitConnectedComponents(mut);
      const acidProd = parts.find((p) => p.composition['C'] > 0)!;

      return {
        occurred: true,
        category: 'organic_oxidation',
        categoryZh: '伯醇强氧化至羧酸',
        reactants: parsedGraphs,
        products: [acidProd],
        drivingForceZh: '强氧化剂 KMnO4(H+) 将含 α-H 的伯醇彻底氧化为羧酸',
        ruleExplanationZh: `伯醇 (${org.nameZh}) 先氧化为醛并立即进一步氧化为 ${acidProd.nameZh}。`,
        phenomenaZh: ['酸性高锰酸钾紫红色褪去'],
        activationEnergyKjMol: 32,
        graphDiff: buildDiffFromBeforeAfter([org], parts),
      };
    }

    // Catalytic O2 / CuO oxidation -> Aldehyde (1°) or Ketone (2°)
    const mut = cloneGraphWithPrefix(org);
    const bCH = findBond(mut, alphaCId, alphaHId)!;
    const bOH = findBond(mut, oId, ohHId)!;
    removeBond(mut, bCH.id);
    removeBond(mut, bOH.id);
    mut.bonds.find((b) => (b.from === alphaCId && b.to === oId) || (b.to === alphaCId && b.from === oId))!.order = 2;
    const parts = splitConnectedComponents(mut);
    const carbonylProd = parts.find((p) => p.composition['C'] > 0)!;
    const prods = otherFormulas.includes('CuO')
      ? [carbonylProd, parseSubstance('Cu'), parseSubstance('H2O')]
      : [carbonylProd, parseSubstance('H2O')];

    return {
      occurred: true,
      category: 'organic_oxidation',
      categoryZh: alcohol.degree === 1 ? '伯醇催化氧化为醛' : '仲醇催化氧化为酮',
      reactants: parsedGraphs,
      products: prods,
      drivingForceZh: '脱去羟基氢和 α-碳氢形成稳定的 C=O 羰基双键与 H2O',
      ruleExplanationZh: `α-碳与氧原子均从 sp3 转为 sp2 杂化，脱氢生成 ${carbonylProd.nameZh}（与 Cu/Ag 催化剂先变黑后变红循环一致）。`,
      phenomenaZh: ['灼热铜丝反复由红变黑再变红，生成有刺激性气味的羰基化合物'],
      activationEnergyKjMol: 45,
      graphDiff: buildDiffFromBeforeAfter([org], parts),
    };
  }

  // 9. Aldehyde Oxidation (Silver Mirror / Fresh Cu(OH)2 / O2) & Carbonyl Reduction (H2)
  const aldehyde = org.functionalGroups.find((f) => f.type === 'aldehyde');
  const ketone = org.functionalGroups.find((f) => f.type === 'ketone');

  if (aldehyde && (otherFormulas.includes('O2') || otherFormulas.includes('Cu(OH)2') || otherFormulas.includes('[Ag(NH3)2]+') || otherFormulas.includes('Ag(NH3)2OH'))) {
    const cId = aldehyde.atomIds[0];
    const hId = aldehyde.atomIds[2];
    const mut = cloneGraphWithPrefix(org);
    const bCH = findBond(mut, cId, hId)!;
    removeBond(mut, bCH.id);
    const newO = makeNewAtom('ald_O', 'O');
    mut.atoms.push(newO);
    mut.bonds.push(makeNewBond('b_ald_CO', cId, newO.id, 1), makeNewBond('b_ald_OH', newO.id, hId, 1));
    const parts = splitConnectedComponents(mut);
    const acidProd = parts.find((p) => p.composition['C'] > 0)!;

    if (otherFormulas.includes('Cu(OH)2')) {
      return {
        occurred: true,
        category: 'organic_oxidation',
        categoryZh: '醛基与新制 Cu(OH)2 氧化反应 (菲林试剂)',
        reactants: parsedGraphs,
        products: [acidProd, parseSubstance('Cu2O'), parseSubstance('H2O')],
        productFormulasOverride: [acidProd.formula, 'Cu2O', 'H2O'],
        drivingForceZh: '醛基强还原性在加热碱性条件下将 +2 价 Cu 还原为砖红色 +1 价 Cu2O 沉淀',
        ruleExplanationZh: `—CHO 中的 C—H 键氧化转化为羧基（碱性条件下生成羧酸钠），生成标志性砖红色 Cu2O 沉淀。`,
        phenomenaZh: ['蓝色絮状沉淀加热后逐渐变为砖红色沉淀 Cu2O'],
        activationEnergyKjMol: 40,
        graphDiff: buildDiffFromBeforeAfter([org], parts),
      };
    }
    if (otherFormulas.some((f) => f.includes('Ag(NH3)2'))) {
      return {
        occurred: true,
        category: 'organic_oxidation',
        categoryZh: '银镜反应 (吐伦试剂检验醛基)',
        reactants: parsedGraphs,
        products: [acidProd, parseSubstance('Ag'), parseSubstance('NH3'), parseSubstance('H2O')],
        productFormulasOverride: [acidProd.formula, 'Ag', 'NH3', 'H2O'],
        drivingForceZh: '醛基将银氨配离子还原为光亮银单质附着于洁净玻璃器壁',
        ruleExplanationZh: '水浴加热下，1 mol —CHO 可还原出 2 mol Ag（甲醛含 2 个相当于醛基的结构，可出 4 mol Ag）。',
        phenomenaZh: ['试管内壁生成光亮如镜的银白色金属银镀层'],
        activationEnergyKjMol: 35,
        graphDiff: buildDiffFromBeforeAfter([org], parts),
      };
    }
    return {
      occurred: true,
      category: 'organic_oxidation',
      categoryZh: '醛催化氧化为羧酸',
      reactants: parsedGraphs,
      products: [acidProd],
      productFormulasOverride: [acidProd.formula],
      drivingForceZh: '醛基 C—H 键被 O2 插入氧化为稳定羧基',
      ruleExplanationZh: `${org.nameZh} 被 O2 氧化生成 ${acidProd.nameZh}。`,
      phenomenaZh: ['生成具有酸味的羧酸'],
      activationEnergyKjMol: 42,
      graphDiff: buildDiffFromBeforeAfter([org], parts),
    };
  }

  if ((aldehyde || ketone) && otherFormulas.includes('H2')) {
    const grp = aldehyde ?? ketone!;
    const cId = grp.atomIds[0];
    const oId = grp.atomIds[1];
    const h2 = others[0];
    const hBond = h2.bonds[0];
    const combined: MolecularGraph = {
      ...cloneGraphWithPrefix(org),
      atoms: [...org.atoms.map((a) => ({ ...a })), ...h2.atoms.map((a) => ({ ...a }))],
      bonds: [...org.bonds.map((b) => ({ ...b })), ...h2.bonds.map((b) => ({ ...b }))],
    };
    combined.bonds.find((b) => (b.from === cId && b.to === oId) || (b.to === cId && b.from === oId))!.order = 1;
    removeBond(combined, hBond.id);
    combined.bonds.push(
      makeNewBond('b_red_CH', cId, h2.atoms[0].id, 1),
      makeNewBond('b_red_OH', oId, h2.atoms[1].id, 1)
    );
    const products = splitConnectedComponents(combined);
    return {
      occurred: true,
      category: 'organic_reduction',
      categoryZh: '羰基催化加氢还原为醇',
      reactants: parsedGraphs,
      products,
      drivingForceZh: 'C=O 双键中 π 键打开与 H2 加成生成羟基（有机还原反应）',
      ruleExplanationZh: `碳氧双键加成 H2，羰基碳由 sp2 恢复为 sp3 杂化，生成 ${products[0].nameZh}。`,
      phenomenaZh: ['在 Ni 催化剂加热下加氢生成醇'],
      activationEnergyKjMol: 48,
      graphDiff: buildDiffFromBeforeAfter(parsedGraphs, products),
    };
  }

  // 10. Organic Acid-Base pKa Ladder (Carboxyl > H2CO3 > Phenol > HCO3- > Alcohol)
  const carboxyl = org.functionalGroups.find((f) => f.type === 'carboxyl');
  const phenol = org.functionalGroups.find((f) => f.type === 'phenol');
  if (carboxyl || phenol || alcohol) {
    const reagentF = otherFormulas[0];
    if (['Na', 'NaOH', 'Na2CO3', 'NaHCO3'].includes(reagentF)) {
      if (carboxyl) {
        const saltF = org.formula.replace(/COOH$/, 'COONa');
        if (reagentF === 'Na') {
          return {
            occurred: true,
            category: 'redox',
            categoryZh: '羧酸与活泼金属置换反应',
            reactants: parsedGraphs,
            products: [parseSubstance(saltF), parseSubstance('H2')],
            productFormulasOverride: [saltF, 'H2'],
            drivingForceZh: '羧基羟基氢被金属钠置换放出 H2 气体',
            ruleExplanationZh: `${org.nameZh} 中 —COOH 与 Na 反应剧烈放出 H2。`,
            phenomenaZh: ['金属钠剧烈反应放出大量气泡 H2'],
            activationEnergyKjMol: 15,
            graphDiff: buildDiffFromBeforeAfter(parsedGraphs, [parseSubstance(saltF)]),
          };
        }
        const prods =
          reagentF === 'NaOH'
            ? [saltF, 'H2O']
            : [saltF, 'CO2', 'H2O'];
        return {
          occurred: true,
          category: 'acid_base',
          categoryZh: '羧酸酸性中和 / 强酸制弱酸反应',
          reactants: parsedGraphs,
          products: prods.map((f) => parseSubstance(f)),
          productFormulasOverride: prods,
          drivingForceZh: `pKa(${org.formula}) ≈ 4.76 < pKa1(H2CO3) = 6.35`,
          ruleExplanationZh: `羧酸酸性强于碳酸，与 ${reagentF} 反应生成 ${saltF}${reagentF !== 'NaOH' ? ' 并放出 CO2 气体' : ''}。`,
          phenomenaZh: [reagentF === 'NaOH' ? '酸碱中和放热' : '产生大量无色气体 CO2'],
          activationEnergyKjMol: 12,
          graphDiff: { brokenBonds: [], formedBonds: [], hybridizationChanges: [], oxidationChanges: [], atomIdMappingPreserved: false },
        };
      }
      if (phenol) {
        if (reagentF === 'NaHCO3') {
          return {
            occurred: false,
            category: 'no_reaction',
            categoryZh: '苯酚不与 NaHCO3 反应 (pKa 判据)',
            reactants: parsedGraphs,
            products: [],
            drivingForceZh: 'pKa(苯酚) = 9.99 > pKa1(H2CO3) = 6.35，酸性不足以制取 CO2',
            ruleExplanationZh: '苯酚酸性介于 H2CO3 一级电离与二级电离之间，因此可与 Na2CO3 反应生成 NaHCO3，但不能与 NaHCO3 反应！',
            phenomenaZh: ['无气泡产生（常用于鉴别苯酚与羧酸）'],
            graphDiff: { brokenBonds: [], formedBonds: [], hybridizationChanges: [], oxidationChanges: [], atomIdMappingPreserved: true },
          };
        }
        const saltF = 'C6H5ONa';
        const prods =
          reagentF === 'Na'
            ? [saltF, 'H2']
            : reagentF === 'NaOH'
            ? [saltF, 'H2O']
            : [saltF, 'NaHCO3'];
        return {
          occurred: true,
          category: 'acid_base',
          categoryZh: '苯酚弱酸性特征反应',
          reactants: parsedGraphs,
          products: prods.map((f) => parseSubstance(f)),
          productFormulasOverride: prods,
          drivingForceZh:
            reagentF === 'Na2CO3'
              ? 'pKa(苯酚) = 9.99 < pKa2(HCO3-) = 10.33（注意产物为 NaHCO3，无 CO2 逸出！）'
              : '酚羟基受苯环共轭吸电子影响显弱酸性',
          ruleExplanationZh: `苯酚与 ${reagentF} 反应生成可溶性苯酚钠 ${saltF}${reagentF === 'Na2CO3' ? ' 与碳酸氢钠 (无气泡)' : ''}。`,
          phenomenaZh: [
            reagentF === 'NaOH'
              ? '原本浑浊的苯酚乳浊液变为澄清透明溶液'
              : reagentF === 'Na2CO3'
              ? '苯酚溶解，无气体放出'
              : '产生气泡 H2',
          ],
          activationEnergyKjMol: 15,
          graphDiff: { brokenBonds: [], formedBonds: [], hybridizationChanges: [], oxidationChanges: [], atomIdMappingPreserved: false },
        };
      }
      if (alcohol) {
        if (reagentF !== 'Na') {
          return {
            occurred: false,
            category: 'no_reaction',
            categoryZh: '醇羟基不显酸性，不与碱反应',
            reactants: parsedGraphs,
            products: [],
            drivingForceZh: 'pKa(醇) ≈ 16 > pKa(H2O) = 15.7，醇羟基呈中性',
            ruleExplanationZh: `${org.nameZh} 不能与 ${reagentF} 反应（仅能与金属钠发生较缓和的置换反应）。`,
            phenomenaZh: ['无明显反应'],
            graphDiff: { brokenBonds: [], formedBonds: [], hybridizationChanges: [], oxidationChanges: [], atomIdMappingPreserved: true },
          };
        }
        const saltF = org.formula === 'CH3CH2OH' || org.formula === 'C2H5OH' ? 'CH3CH2ONa' : 'CH3ONa';
        return {
          occurred: true,
          category: 'redox',
          categoryZh: '醇与金属钠置换反应',
          reactants: parsedGraphs,
          products: [parseSubstance(saltF), parseSubstance('H2')],
          productFormulasOverride: [saltF, 'H2'],
          drivingForceZh: '活泼金属 Na 置换醇羟基上的活性氢',
          ruleExplanationZh: '醇羟基断 O—H 键放出 H2（反应速率明显慢于 Na 与水的反应）。',
          phenomenaZh: ['钠沉于乙醇底部并缓缓放出气泡 H2，钠不熔化且无爆鸣'],
          activationEnergyKjMol: 22,
          graphDiff: { brokenBonds: [], formedBonds: [], hybridizationChanges: [], oxidationChanges: [], atomIdMappingPreserved: false },
        };
      }
    }
  }

  // 11. Aromatic & Alkane Substitution
  const benzene = org.functionalGroups.find((f) => f.type === 'benzene');
  if (benzene) {
    if (phenol && otherFormulas.includes('Br2')) {
      return {
        occurred: true,
        category: 'substitution',
        categoryZh: '苯酚邻对位三溴取代反应',
        reactants: parsedGraphs,
        products: [parseSubstance('C6H2(Br)3OH'), parseSubstance('HBr')],
        productFormulasOverride: ['C6H2(Br)3OH', 'HBr'],
        drivingForceZh: '酚羟基强供电子共轭效应极大活化苯环邻、对位（无需催化剂即可在浓溴水中三取代）',
        ruleExplanationZh: 'Br2 在苯酚羟基的 2,4,6 位同时发生亲电取代生成难溶白色沉淀 2,4,6-三溴苯酚。',
        phenomenaZh: ['立即生成白色沉淀 2,4,6-三溴苯酚（常用于苯酚的定性检验）'],
        activationEnergyKjMol: 18,
        graphDiff: { brokenBonds: [], formedBonds: [], hybridizationChanges: [], oxidationChanges: [], atomIdMappingPreserved: false },
      };
    }
    if (!phenol && otherFormulas.includes('Br2')) {
      if (condition.catalyst === 'FeBr3' || condition.catalyst === 'Fe') {
        const prodF = org.formula === 'C6H6' ? 'C6H5Br' : 'C6H4(CH3)Br';
        return {
          occurred: true,
          category: 'substitution',
          categoryZh: '苯环催化亲电溴代反应',
          reactants: parsedGraphs,
          products: [parseSubstance(prodF), parseSubstance('HBr')],
          productFormulasOverride: [prodF, 'HBr'],
          drivingForceZh: 'FeBr3 路易斯酸极化液溴产生 Br+ 亲电试剂，维持芳香大 π 键稳定（取代而非加成）',
          ruleExplanationZh: `苯环上的 1 个 H 被 Br 取代生成 ${prodF} 与 HBr 气体（注意：必须使用液溴 + FeBr3，苯与溴水仅发生萃取而不反应）。`,
          phenomenaZh: ['导管口出现白雾 (HBr 遇水蒸气)，烧瓶底部出现褐色油状液体溴苯'],
          activationEnergyKjMol: 42,
          graphDiff: { brokenBonds: [], formedBonds: [], hybridizationChanges: [], oxidationChanges: [], atomIdMappingPreserved: false },
        };
      }
      return {
        occurred: false,
        category: 'no_reaction',
        categoryZh: '未加催化剂，苯与溴仅物理萃取',
        reactants: parsedGraphs,
        products: [],
        drivingForceZh: '苯环芳香大 π 键高度稳定，无 FeBr3 等路易斯酸催化时不发生亲电取代',
        ruleExplanationZh: '若将苯加入溴水中，苯将 Br2 萃取至上层，上层呈橙红色、下层无色，不发生化学反应。',
        phenomenaZh: ['分层萃取（上层呈橙红色，下层水层褪色），无 HBr 生成'],
        graphDiff: { brokenBonds: [], formedBonds: [], hybridizationChanges: [], oxidationChanges: [], atomIdMappingPreserved: true },
      };
    }
    if (otherFormulas.includes('HNO3')) {
      const isToluene = org.formula === 'C6H5CH3';
      const prodF = isToluene ? 'C6H2(NO2)3CH3' : 'C6H5NO2';
      return {
        occurred: true,
        category: 'substitution',
        categoryZh: isToluene ? '甲苯硝化反应 (生成 TNT)' : '苯的硝化反应',
        reactants: parsedGraphs,
        products: [parseSubstance(prodF), parseSubstance('H2O')],
        productFormulasOverride: [prodF, 'H2O'],
        drivingForceZh: '浓硫酸作催化剂与脱水剂产生硝基正离子 NO2+ 进行芳环亲电取代',
        ruleExplanationZh: `50~60℃ 水浴加热下，硝基取代苯环氢原子生成 ${isToluene ? '2,4,6-三硝基甲苯 (TNT)' : '硝基苯'} 与水。`,
        phenomenaZh: ['反应后将混合物倒入水中，底部出现淡黄色/苦杏仁味油状液体（硝基苯）'],
        activationEnergyKjMol: 45,
        graphDiff: { brokenBonds: [], formedBonds: [], hybridizationChanges: [], oxidationChanges: [], atomIdMappingPreserved: false },
      };
    }
  }

  // Alkane Radical Halogenation (UV light)
  if (
    org.functionalGroups.length === 0 &&
    (otherFormulas.includes('Cl2') || otherFormulas.includes('Br2')) &&
    (condition.catalyst === 'UV' || condition.temperature === 'heat')
  ) {
    const hal = otherFormulas[0];
    const halEl = hal.slice(0, -1); // Cl or Br
    // Prefer carbon with fewest hydrogens (highest degree: 3° > 2° > 1°)
    const carbons = org.atoms
      .filter((a) => a.element === 'C')
      .map((c) => ({ c, hCount: countCarbonHydrogens(org, c.id) }))
      .filter((x) => x.hCount > 0)
      .sort((a, b) => a.hCount - b.hCount);

    if (carbons.length > 0) {
      const targetC = carbons[0].c;
      const adj = getAdjacency(org);
      const hToReplace = (adj.get(targetC.id) ?? []).find((n) => org.atoms.find((a) => a.id === n.neighborId)?.element === 'H')!.neighborId;
      const reagent = others[0];
      const hal0 = reagent.atoms[0];
      const hal1 = reagent.atoms[1];
      const bCH = findBond(org, targetC.id, hToReplace)!;
      const bXX = reagent.bonds[0];

      const combined: MolecularGraph = {
        ...cloneGraphWithPrefix(org),
        atoms: [...org.atoms.map((a) => ({ ...a })), { ...hal0 }, { ...hal1 }],
        bonds: [...org.bonds.map((b) => ({ ...b })), { ...bXX }],
      };
      removeBond(combined, bCH.id);
      removeBond(combined, bXX.id);
      combined.bonds.push(
        makeNewBond('b_sub_CX', targetC.id, hal0.id, 1),
        makeNewBond('b_sub_HX', hToReplace, hal1.id, 1)
      );
      const products = splitConnectedComponents(combined);
      return {
        occurred: true,
        category: 'substitution',
        categoryZh: '烷烃自由基卤代反应 (光照)',
        reactants: parsedGraphs,
        products,
        drivingForceZh: '光照均裂卤素分子引发自由基链式取代反应',
        ruleExplanationZh: `优先取代氢原子数最少（自由基更稳定）的碳上氢原子，生成 ${products[0].nameZh} 与 H${halEl}。`,
        phenomenaZh: ['黄绿色气体逐渐变浅，瓶壁出现油状液滴并产生白雾 (HCl)'],
        activationEnergyKjMol: 38,
        graphDiff: buildDiffFromBeforeAfter(parsedGraphs, products),
      };
    }
  }

  return null;
}
