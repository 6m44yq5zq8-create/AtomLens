import type { ReactionCondition, ReactionCategory } from './types';
import { HALF_REACTION_COUPLES, ELECTRODE_CATHODE_ORDER, ELECTRODE_ANODE_ORDER } from '../data/electrochemistry';
import { PKA_TABLE, STRONG_BASES, checkSaltSolubility } from '../data/thermodynamics';
import { decomposeIonicFormula, extractChargeAndCore, parseFormulaComposition } from '../graph/inorganicBuilder';

export interface InorganicRuleProposal {
  occurred: boolean;
  category: ReactionCategory;
  categoryZh: string;
  reactantFormulas: string[];
  productFormulas: string[];
  drivingForceZh: string;
  ruleExplanationZh: string;
  phenomenaZh: string[];
  eCellVolt?: number;
  electronsTransferred?: number;
  isReversible?: boolean;
  halfReactions?: { oxidationZh: string; reductionZh: string };
  preferIonic?: boolean;
  activationEnergyKjMol?: number;
}

function cleanFormula(f: string): string {
  return f.trim().replace(/\s+/g, '').replace(/\((aq|s|l|g)\)$/i, '');
}

interface DissociatedSpecies {
  formula: string;
  isIon: boolean;
  cation?: string;
  cationCount?: number;
  anion?: string;
  anionCount?: number;
  charge: number;
  isStrongAcid?: boolean;
  isStrongBase?: boolean;
  isWeakAcid?: boolean;
}

function getIonCharge(ion: string): number {
  const { charge } = extractChargeAndCore(ion);
  return charge;
}

function combineCationAnion(cation: string, anion: string): string {
  const cCore = extractChargeAndCore(cation).core;
  const aCore = extractChargeAndCore(anion).core;
  const cMag = Math.abs(getIonCharge(cation)) || 1;
  const aMag = Math.abs(getIonCharge(anion)) || 1;
  const gcd = (x: number, y: number): number => (y === 0 ? x : gcd(y, x % y));
  const g = gcd(cMag, aMag);
  const cCount = aMag / g;
  const aCount = cMag / g;

  // Special common forms
  if (cCore === 'H' && aCore === 'OH') return 'H2O';
  if (cCore === 'H' && aCore === 'CH3COO') return 'CH3COOH';
  if (cCore === 'H' && aCore === 'HCOO') return 'HCOOH';
  if (cCore === 'H' && aCore === 'C6H5O') return 'C6H5OH';
  if (cCore === 'H') {
    if (aCore === 'Cl' || aCore === 'Br' || aCore === 'I' || aCore === 'F' || aCore === 'NO3' || aCore === 'ClO' || aCore === 'ClO4') {
      return `H${aCore}`;
    }
    return `H${cCount === 1 ? '' : cCount}${aCore}`;
  }
  if (cCore === 'Na' && aCore === 'Al(OH)4') return 'Na[Al(OH)4]';
  if (cCore === 'K' && aCore === 'Al(OH)4') return 'K[Al(OH)4]';
  if (cCore === 'Na' && aCore === 'AlO2') return 'NaAlO2';
  if (aCore === 'CH3COO' || aCore === 'HCOO' || aCore === 'C6H5O') {
    return `${aCore}${cCore}`;
  }

  const cNeedsParens = cCount > 1 && /[A-Z].*[A-Z]|[A-Z]\d/.test(cCore);
  const aNeedsParens = aCount > 1 && (/OH|CO3|SO4|SO3|NO3|PO4|Al\(OH\)4|SCN|ClO/.test(aCore) || aCore.length > 2);

  const cStr = cNeedsParens ? `(${cCore})${cCount}` : `${cCore}${cCount === 1 ? '' : cCount}`;
  const aStr = aNeedsParens ? `(${aCore})${aCount}` : `${aCore}${aCount === 1 ? '' : aCount}`;
  return `${cStr}${aStr}`;
}

function parseSpeciesStructure(raw: string): DissociatedSpecies {
  const formula = cleanFormula(raw);
  const { charge } = extractChargeAndCore(formula);
  if (charge !== 0) {
    return { formula, isIon: true, charge };
  }
  if (formula === 'HCl' || formula === 'HNO3' || formula === 'HBr' || formula === 'HI') {
    const an = formula.slice(1) + '-';
    return { formula, isIon: false, charge: 0, cation: 'H+', cationCount: 1, anion: an, anionCount: 1, isStrongAcid: true };
  }
  if (formula === 'H2SO4') {
    return { formula, isIon: false, charge: 0, cation: 'H+', cationCount: 2, anion: 'SO4^2-', anionCount: 1, isStrongAcid: true };
  }
  if (formula === 'H2CO3' || formula === 'H2SO3' || formula === 'H2S' || formula === 'H3PO4' || formula === 'HClO' || formula === 'HF' || formula === 'CH3COOH' || formula === 'H2SiO3') {
    const anMap: Record<string, { an: string; hc: number }> = {
      H2CO3: { an: 'CO3^2-', hc: 2 },
      H2SO3: { an: 'SO3^2-', hc: 2 },
      H2S: { an: 'S^2-', hc: 2 },
      H3PO4: { an: 'PO4^3-', hc: 3 },
      HClO: { an: 'ClO-', hc: 1 },
      HF: { an: 'F-', hc: 1 },
      CH3COOH: { an: 'CH3COO-', hc: 1 },
      H2SiO3: { an: 'SiO3^2-', hc: 2 },
    };
    const info = anMap[formula];
    return { formula, isIon: false, charge: 0, cation: 'H+', cationCount: info.hc, anion: info.an, anionCount: 1, isWeakAcid: true };
  }
  const ionic = decomposeIonicFormula(formula);
  if (ionic.isIonic && ionic.cation && ionic.anion) {
    return {
      formula,
      isIon: false,
      charge: 0,
      cation: ionic.cation.formula,
      cationCount: ionic.cation.count,
      anion: ionic.anion.formula,
      anionCount: ionic.anion.count,
      isStrongBase: STRONG_BASES.has(formula),
    };
  }
  return { formula, isIon: false, charge: 0 };
}

function getPkaOfAcid(acidFormula: string): number | undefined {
  return PKA_TABLE.find((p) => p.acidFormula === acidFormula)?.pka;
}

function getPkaEntryByConjBase(baseFormula: string) {
  return PKA_TABLE.find((p) => p.conjugateBaseFormula === baseFormula);
}

/**
 * Algorithmic Rule 1: Electrolysis Engine
 */
function tryElectrolysisRule(reactants: string[], condition: ReactionCondition): InorganicRuleProposal | null {
  if (!condition.electrolysis) return null;

  const clean = reactants.map(cleanFormula).filter((x) => x !== 'H2O');
  const hasWater = reactants.some((r) => cleanFormula(r) === 'H2O') || condition.medium !== 'neat';

  // Molten electrolysis (neat)
  if (!hasWater && clean.length === 1) {
    const sp = parseSpeciesStructure(clean[0]);
    if (clean[0] === 'Al2O3') {
      return {
        occurred: true,
        category: 'electrolysis',
        categoryZh: '熔融电解反应',
        reactantFormulas: ['Al2O3'],
        productFormulas: ['Al', 'O2'],
        drivingForceZh: '外加直流电场强制驱动（熔融 Al2O3 在冰晶石助熔下电解）',
        ruleExplanationZh: '阴极 Al3+ 得电子还原为 Al；阳极 O2- 失电子氧化为 O2。',
        phenomenaZh: ['阴极析出银白色液态金属铝', '阳极石墨电极产生气泡（高温下部分消耗碳阳极）'],
        electronsTransferred: 12,
        halfReactions: {
          reductionZh: '阴极: 4Al3+ + 12e- -> 4Al',
          oxidationZh: '阳极: 6O2- - 12e- -> 3O2↑',
        },
        activationEnergyKjMol: 80,
      };
    }
    if (sp.cation && sp.anion) {
      const catEl = extractChargeAndCore(sp.cation).core;
      const anEl = extractChargeAndCore(sp.anion).core;
      const prodAn = ['F', 'Cl', 'Br', 'I'].includes(anEl) ? `${anEl}2` : anEl === 'O' ? 'O2' : anEl;
      return {
        occurred: true,
        category: 'electrolysis',
        categoryZh: '熔融电解反应',
        reactantFormulas: [clean[0]],
        productFormulas: [catEl, prodAn],
        drivingForceZh: `外加直流电源强制驱动熔融态 ${clean[0]} 发生非自发氧化还原`,
        ruleExplanationZh: `阳离子 ${sp.cation} 移向阴极得电子生成 ${catEl}；阴离子 ${sp.anion} 移向阳极失电子生成 ${prodAn}。`,
        phenomenaZh: [`阴极析出金属 ${catEl}`, `阳极生成单质 ${prodAn}`],
        activationEnergyKjMol: 65,
      };
    }
  }

  // Aqueous electrolysis (inert electrodes): sort cations & anions by discharge order
  if (clean.length === 0 && hasWater) {
    return {
      occurred: true,
      category: 'electrolysis',
      categoryZh: '电解水反应',
      reactantFormulas: ['H2O'],
      productFormulas: ['H2', 'O2'],
      drivingForceZh: '外加直流电压超过水分解电压 (1.23 V + 过电位)',
      ruleExplanationZh: '阴极 H2O 得电子生成 H2 与 OH-；阳极 H2O 失电子生成 O2 与 H+。',
      phenomenaZh: ['两极均产生无色气泡，阴极与阳极气体体积比约为 2:1'],
      electronsTransferred: 4,
      halfReactions: {
        reductionZh: '阴极: 4H2O + 4e- -> 2H2↑ + 4OH-',
        oxidationZh: '阳极: 2H2O - 4e- -> O2↑ + 4H+',
      },
      activationEnergyKjMol: 55,
    };
  }

  if (clean.length === 1) {
    const sp = parseSpeciesStructure(clean[0]);
    if (sp.cation && sp.anion) {
      const cRank = ELECTRODE_CATHODE_ORDER.indexOf(sp.cation);
      const hRank = ELECTRODE_CATHODE_ORDER.indexOf('H+');
      const aRank = ELECTRODE_ANODE_ORDER.indexOf(sp.anion);
      const ohRank = ELECTRODE_ANODE_ORDER.indexOf('OH-');

      const cationDischarges = cRank >= 0 && cRank <= hRank;
      const anionDischarges = aRank >= 0 && aRank < ohRank;

      if (sp.cation === 'H+' && !anionDischarges) {
        // Acid like H2SO4 or HNO3 -> electrolysis of water
        return tryElectrolysisRule(['H2O'], condition);
      }
      if (sp.anion === 'OH-' && !cationDischarges) {
        // Base like NaOH -> electrolysis of water
        return tryElectrolysisRule(['H2O'], condition);
      }

      if (cationDischarges && anionDischarges) {
        // e.g. CuCl2 -> Cu + Cl2
        const catProd = sp.cation === 'H+' ? 'H2' : extractChargeAndCore(sp.cation).core;
        const anCore = extractChargeAndCore(sp.anion).core;
        const anProd = ['Cl', 'Br', 'I'].includes(anCore) ? `${anCore}2` : anCore;
        return {
          occurred: true,
          category: 'electrolysis',
          categoryZh: '水溶液电解 (放电解质型)',
          reactantFormulas: [clean[0]],
          productFormulas: [catProd, anProd],
          drivingForceZh: `放电顺序判定：阴极 ${sp.cation} > H+(水)；阳极 ${sp.anion} > OH-(水)`,
          ruleExplanationZh: `阴极 ${sp.cation} 优先得电子还原为 ${catProd}，阳极 ${sp.anion} 优先失电子氧化为 ${anProd}。`,
          phenomenaZh: [`阴极析出 ${catProd}`, `阳极产生 ${anProd}`, '溶液溶质浓度逐渐降低'],
          activationEnergyKjMol: 45,
        };
      }

      if (!cationDischarges && anionDischarges) {
        // e.g. NaCl(aq) -> H2 + Cl2 + NaOH
        const anCore = extractChargeAndCore(sp.anion).core;
        const anProd = ['Cl', 'Br', 'I'].includes(anCore) ? `${anCore}2` : anCore;
        const baseProd = combineCationAnion(sp.cation, 'OH-');
        return {
          occurred: true,
          category: 'electrolysis',
          categoryZh: '水溶液电解 (放氢生碱型)',
          reactantFormulas: [clean[0], 'H2O'],
          productFormulas: [baseProd, 'H2', anProd],
          drivingForceZh: `放电顺序判定：阴极 H+(水) > ${sp.cation}；阳极 ${sp.anion} > OH-(水)`,
          ruleExplanationZh: `水电离出的 H+ 在阴极得电子生成 H2 并留下 OH-，阳极 ${sp.anion} 失电子生成 ${anProd}。`,
          phenomenaZh: [`阴极产生无色气泡 H2（附近溶液变红若滴酚酞）`, `阳极产生 ${anProd}`],
          halfReactions: {
            reductionZh: '阴极: 2H2O + 2e- -> H2↑ + 2OH-',
            oxidationZh: `阳极: 2${sp.anion} - 2e- -> ${anProd}↑`,
          },
          activationEnergyKjMol: 45,
        };
      }

      if (cationDischarges && !anionDischarges) {
        // e.g. CuSO4(aq) -> Cu + O2 + H2SO4, or AgNO3(aq) -> Ag + O2 + HNO3
        const catProd = extractChargeAndCore(sp.cation).core;
        const acidProd = combineCationAnion('H+', sp.anion);
        return {
          occurred: true,
          category: 'electrolysis',
          categoryZh: '水溶液电解 (放氧生酸型)',
          reactantFormulas: [clean[0], 'H2O'],
          productFormulas: [catProd, 'O2', acidProd],
          drivingForceZh: `放电顺序判定：阴极 ${sp.cation} > H+(水)；阳极 OH-(水) > ${sp.anion}`,
          ruleExplanationZh: `阴极 ${sp.cation} 得电子析出 ${catProd}，阳极水失电子产生 O2 并留下 H+ 生成 ${acidProd}。`,
          phenomenaZh: [`阴极表面析出固体 ${catProd}`, '阳极产生无色无味气体 O2', '溶液 pH 显著下降'],
          halfReactions: {
            reductionZh: `阴极: ${sp.cation} + ne- -> ${catProd}`,
            oxidationZh: '阳极: 2H2O - 4e- -> O2↑ + 4H+',
          },
          activationEnergyKjMol: 50,
        };
      }

      // Neither discharges -> electrolysis of water
      return tryElectrolysisRule(['H2O'], condition);
    }
  }

  return null;
}

/**
 * Algorithmic Rule 2: Combustion / Direct Elemental Oxidation with O2
 */
function tryCombustionRule(reactants: string[], condition: ReactionCondition): InorganicRuleProposal | null {
  if (reactants.length !== 2) return null;
  const clean = reactants.map(cleanFormula);
  const o2Idx = clean.indexOf('O2');
  if (o2Idx === -1) return null;
  const fuel = clean[1 - o2Idx];
  if (fuel === 'O2' || fuel === 'H2O' || fuel === 'CO2') return null;

  // Room temperature slow oxidation for alkali metals / NO
  if (fuel === 'NO') {
    return {
      occurred: true,
      category: 'redox',
      categoryZh: '常温氧化反应',
      reactantFormulas: ['NO', 'O2'],
      productFormulas: ['NO2'],
      drivingForceZh: 'ΔE° > 0（NO 常温下极易被 O2 氧化为红棕色 NO2）',
      ruleExplanationZh: 'NO 分子中的 +2 价 N 被 O2 氧化至 +4 价生成 NO2。',
      phenomenaZh: ['无色气体迅速变为红棕色气体'],
      activationEnergyKjMol: 10,
    };
  }

  const isHot = condition.temperature === 'ignite' || condition.temperature === 'heat' || condition.temperature === 'high_temp';
  if (fuel === 'Na') {
    if (condition.temperature === 'ignite' || condition.temperature === 'heat') {
      return {
        occurred: true,
        category: 'combustion',
        categoryZh: '金属燃烧氧化反应',
        reactantFormulas: ['Na', 'O2'],
        productFormulas: ['Na2O2'],
        drivingForceZh: '加热/点燃条件下 Na 在 O2 中剧烈燃烧生成过氧化物',
        ruleExplanationZh: 'Na 失去最外层 1 个电子，O2 得 2 个电子形成含过氧根 (O2^2-) 的淡黄色固体 Na2O2。',
        phenomenaZh: ['钠熔化为闪亮小球，剧烈燃烧发出黄色火焰，生成淡黄色固体 Na2O2'],
        activationEnergyKjMol: 30,
      };
    }
    return {
      occurred: true,
      category: 'redox',
      categoryZh: '常温金属氧化',
      reactantFormulas: ['Na', 'O2'],
      productFormulas: ['Na2O'],
      drivingForceZh: '碱金属强还原性与 O2 自发氧化还原',
      ruleExplanationZh: '常温下 Na 与 O2 缓慢氧化生成白色固体氧化钠 (Na2O)。',
      phenomenaZh: ['银白色金属切面迅速变暗，生成白色固体 Na2O'],
      activationEnergyKjMol: 15,
    };
  }

  if (!isHot && !['K', 'Ca', 'P', 'H2S'].includes(fuel)) return null;

  // Catalytic oxidation of NH3 vs pure O2 combustion of NH3
  if (fuel === 'NH3') {
    if (condition.catalyst === 'Pt' || condition.catalyst === 'Pt-Rh') {
      return {
        occurred: true,
        category: 'redox',
        categoryZh: '氨的催化氧化 (工业制硝酸关键步)',
        reactantFormulas: ['NH3', 'O2'],
        productFormulas: ['NO', 'H2O'],
        drivingForceZh: 'Pt/Rh 催化剂降低 N—H 活化能并选择性氧化至 +2 价 NO',
        ruleExplanationZh: 'NH3 中 -3 价 N 在催化剂表面被 O2 氧化为 +2 价 NO（-3 -> +2 升高 5 价）。',
        phenomenaZh: ['铂丝保持红热（放热反应），生成无色 NO 气体（遇空气立即变红棕）'],
        electronsTransferred: 20,
        activationEnergyKjMol: 45,
      };
    }
    return {
      occurred: true,
      category: 'combustion',
      categoryZh: '氨气在纯氧中燃烧',
      reactantFormulas: ['NH3', 'O2'],
      productFormulas: ['N2', 'H2O'],
      drivingForceZh: 'N≡N 键能极高 (945 kJ/mol)，无催化剂时生成热力学稳定的 N2',
      ruleExplanationZh: 'NH3 在纯 O2 中点燃被氧化为无毒的 N2 和 H2O。',
      phenomenaZh: ['产生黄绿色火焰，生成无色气体和液滴'],
      electronsTransferred: 12,
      activationEnergyKjMol: 75,
    };
  }

  // General combustion product derivation from elemental composition!
  const { composition, charge } = parseFormulaComposition(fuel);
  if (charge !== 0) return null;
  const elements = Object.keys(composition).filter((e) => composition[e] > 0 && e !== 'O');
  const oxideMap: Record<string, string> = {
    H: 'H2O',
    C: condition.excessReactantIndex === 0 ? 'CO' : 'CO2',
    S: 'SO2',
    P: 'P2O5',
    N: 'N2',
    Si: 'SiO2',
    Mg: 'MgO',
    Al: 'Al2O3',
    Zn: 'ZnO',
    Cu: 'CuO',
    Fe: fuel === 'Fe' ? 'Fe3O4' : 'Fe2O3',
    K: 'KO2',
    Ca: 'CaO',
  };

  const products: string[] = [];
  for (const el of elements) {
    const ox = oxideMap[el];
    if (!ox) return null;
    if (!products.includes(ox)) products.push(ox);
  }
  if (products.length === 0) return null;

  const phenomena: string[] = ['剧烈放热，反应物被 O2 氧化'];
  if (fuel === 'Fe') phenomena.push('铁丝在纯氧中剧烈燃烧，火星四射，生成黑色固体 Fe3O4');
  else if (fuel === 'Mg') phenomena.push('发出耀眼白光，放出大量热，生成白色固体 MgO');
  else if (fuel === 'S') phenomena.push('在纯氧中发出明亮蓝紫色火焰，生成有刺激性气味的 SO2 气体');
  else if (fuel === 'H2') phenomena.push('产生淡蓝色火焰，容器壁出现无色水珠');
  else if (fuel === 'FeS2') phenomena.push('黄铁矿高温煅烧生成红棕色 Fe2O3 固体与刺激性 SO2 气体');

  return {
    occurred: true,
    category: 'combustion',
    categoryZh: '燃烧 / 高温氧化反应',
    reactantFormulas: [fuel, 'O2'],
    productFormulas: products,
    drivingForceZh: 'O2 强氧化性与生成稳定氧化物释放大量晶格能/键能 (ΔH << 0)',
    ruleExplanationZh: `${fuel} 中各组成元素被 O2 氧化为对应稳定氧化物 (${products.join('、')})。`,
    phenomenaZh: phenomena,
    activationEnergyKjMol: 55,
  };
}

/**
 * Algorithmic Rule 3: Thermal Decomposition of Single Reactants
 */
function tryDecompositionRule(reactants: string[], condition: ReactionCondition): InorganicRuleProposal | null {
  if (reactants.length !== 1) return null;
  const f = cleanFormula(reactants[0]);

  if (f === 'H2O2' && (condition.catalyst === 'MnO2' || condition.catalyst === 'FeCl3' || condition.temperature === 'heat')) {
    return {
      occurred: true,
      category: 'decomposition',
      categoryZh: '催化 / 受热歧化分解反应',
      reactantFormulas: ['H2O2'],
      productFormulas: ['H2O', 'O2'],
      drivingForceZh: 'O-O 过氧键键能较弱 (146 kJ/mol)，催化剂降低活化能促使自身氧化还原歧化',
      ruleExplanationZh: 'H2O2 中 -1 价氧发生歧化，一半升高至 0 价 (O2)，一半降低至 -2 价 (H2O)。',
      phenomenaZh: ['溶液中迅速产生大量无色气泡，带火星木条复燃'],
      electronsTransferred: 2,
      activationEnergyKjMol: condition.catalyst ? 25 : 75,
    };
  }

  if (f === 'HClO' && (condition.catalyst === 'UV' || condition.temperature === 'heat')) {
    return {
      occurred: true,
      category: 'decomposition',
      categoryZh: '光照分解反应',
      reactantFormulas: ['HClO'],
      productFormulas: ['HCl', 'O2'],
      drivingForceZh: '次氯酸不稳定，光照下发生自身氧化还原分解',
      ruleExplanationZh: '+1 价 Cl 得电子降为 -1 价 (HCl)，-2 价 O 失电子升为 0 价 (O2)。',
      phenomenaZh: ['氯水黄绿色逐渐褪去，产生无色气体 O2，溶液酸性增强'],
      electronsTransferred: 4,
      activationEnergyKjMol: 35,
    };
  }

  if (condition.temperature !== 'heat' && condition.temperature !== 'high_temp' && condition.catalyst !== 'UV') {
    return null;
  }

  if (f === 'KMnO4' && (condition.temperature === 'heat' || condition.temperature === 'high_temp')) {
    return {
      occurred: true,
      category: 'decomposition',
      categoryZh: '固体受热分解反应',
      reactantFormulas: ['KMnO4'],
      productFormulas: ['K2MnO4', 'MnO2', 'O2'],
      drivingForceZh: '+7 价高锰酸根强氧化性在加热下氧化晶格氧放出 O2 气体（熵增 ΔS > 0）',
      ruleExplanationZh: 'Mn 从 +7 价部分降至 +6 价 (K2MnO4) 与 +4 价 (MnO2)，部分 -2 价 O 氧化为 0 价 O2。',
      phenomenaZh: ['暗紫色固体分解产生无色气体 O2，剩余固体呈墨绿/黑色'],
      electronsTransferred: 4,
      activationEnergyKjMol: 85,
    };
  }

  if (f === 'KClO3' && (condition.temperature === 'heat' || condition.temperature === 'high_temp')) {
    return {
      occurred: true,
      category: 'decomposition',
      categoryZh: '催化热分解反应',
      reactantFormulas: ['KClO3'],
      productFormulas: ['KCl', 'O2'],
      drivingForceZh: `${condition.catalyst ? `${condition.catalyst} 催化降低分解活化能，` : ''}放出 O2 气体显著熵增`,
      ruleExplanationZh: '+5 价 Cl 还原为 -1 价 (KCl)，-2 价 O 氧化为 0 价 O2。',
      phenomenaZh: ['产生无色助燃气体 O2'],
      electronsTransferred: 12,
      activationEnergyKjMol: condition.catalyst === 'MnO2' ? 50 : 95,
    };
  }

  if (f === 'HNO3' && (condition.temperature === 'heat' || condition.catalyst === 'UV')) {
    return {
      occurred: true,
      category: 'decomposition',
      categoryZh: '热/光分解反应',
      reactantFormulas: ['HNO3'],
      productFormulas: ['NO2', 'O2', 'H2O'],
      drivingForceZh: '浓硝酸见光或受热易分解，释放气体产物',
      ruleExplanationZh: '+5 价 N 降至 +4 价 (NO2)，-2 价 O 升至 0 价 (O2)。',
      phenomenaZh: ['无色浓硝酸变为黄色（因溶解了红棕色 NO2），有红棕色气体逸出'],
      electronsTransferred: 4,
      activationEnergyKjMol: 55,
    };
  }

  // Bicarbonates: MHCO3 -> M2CO3 + H2O + CO2 (or Ca(HCO3)2 -> CaCO3 + H2O + CO2)
  const sp = parseSpeciesStructure(f);
  if (sp.anion === 'HCO3-' && sp.cation) {
    if (sp.cation === 'NH4+') {
      return {
        occurred: true,
        category: 'decomposition',
        categoryZh: '铵盐热分解反应',
        reactantFormulas: ['NH4HCO3'],
        productFormulas: ['NH3', 'H2O', 'CO2'],
        drivingForceZh: '生成三种挥发性小分子气体，熵增驱动彻底分解',
        ruleExplanationZh: '碳酸氢铵受热同时发生酸碱质子转移与碳酸分解，生成 NH3、H2O 与 CO2。',
        phenomenaZh: ['白色固体迅速消失，产生强烈刺激性氨味气体与使澄清石灰水变浑浊的 CO2'],
        activationEnergyKjMol: 45,
      };
    }
    const carb = combineCationAnion(sp.cation, 'CO3^2-');
    return {
      occurred: true,
      category: 'decomposition',
      categoryZh: '碳酸氢盐热分解',
      reactantFormulas: [f],
      productFormulas: [carb, 'H2O', 'CO2'],
      drivingForceZh: '酸式碳酸盐热稳定性差，受热分解放出 H2O 与 CO2 气体',
      ruleExplanationZh: '2HCO3- 受热脱水脱羧转化为更稳定的 CO3^2-、H2O 与 CO2。',
      phenomenaZh: ['产生能使澄清石灰水变浑浊的无色无味气体 CO2，管壁有水珠'],
      activationEnergyKjMol: 60,
    };
  }

  // Ammonium chloride
  if (f === 'NH4Cl' && (condition.temperature === 'heat' || condition.temperature === 'high_temp')) {
    return {
      occurred: true,
      category: 'decomposition',
      categoryZh: '铵盐可逆热分解',
      reactantFormulas: ['NH4Cl'],
      productFormulas: ['NH3', 'HCl'],
      drivingForceZh: '质子逆转移并伴随气体逸出（遇冷后又重新化合为 NH4Cl 白烟）',
      ruleExplanationZh: 'NH4+ 将质子还给 Cl- 分解为 NH3 与 HCl 气体。',
      phenomenaZh: ['白色固体受热升华状分解，在试管口遇冷重新凝华为白烟'],
      activationEnergyKjMol: 65,
    };
  }

  // Insoluble hydroxides: M(OH)n -> oxide + H2O
  if (sp.anion === 'OH-' && sp.cation && !STRONG_BASES.has(f)) {
    const ox = combineCationAnion(sp.cation, 'O^2-');
    return {
      occurred: true,
      category: 'decomposition',
      categoryZh: '难溶性碱受热分解',
      reactantFormulas: [f],
      productFormulas: [ox, 'H2O'],
      drivingForceZh: '难溶性氢氧化物受热脱水生成更稳定的金属氧化物与水蒸气',
      ruleExplanationZh: `${f} 受热脱去羟基水分子转化为 ${ox} 与 H2O。`,
      phenomenaZh: [
        f === 'Cu(OH)2'
          ? '蓝色絮状沉淀受热逐渐变为黑色固体 CuO'
          : f === 'Fe(OH)3'
          ? '红褐色沉淀受热分解为红棕色固体 Fe2O3'
          : `白色沉淀受热分解生成 ${ox}`,
      ],
      activationEnergyKjMol: 65,
    };
  }

  // Insoluble carbonates at high_temp: CaCO3 / BaCO3 / MgCO3 -> MO + CO2
  if (sp.anion === 'CO3^2-' && sp.cation && !['Na+', 'K+'].includes(sp.cation) && condition.temperature === 'high_temp') {
    const ox = combineCationAnion(sp.cation, 'O^2-');
    return {
      occurred: true,
      category: 'decomposition',
      categoryZh: '碳酸盐高温煅烧分解',
      reactantFormulas: [f],
      productFormulas: [ox, 'CO2'],
      drivingForceZh: '高温下 ΔG = ΔH - TΔS < 0，释放 CO2 气体驱动分解',
      ruleExplanationZh: `${f} 高温煅烧生成金属氧化物 ${ox} 并释放 CO2。`,
      phenomenaZh: ['固体高温分解放出无色气体 CO2'],
      activationEnergyKjMol: 110,
    };
  }

  return null;
}

/**
 * Algorithmic Rule 4: Standard Potential (E°) Redox & Disproportionation Engine
 */
function tryRedoxRule(reactants: string[], condition: ReactionCondition): InorganicRuleProposal | null {
  const clean = reactants.map(cleanFormula);
  const parsed = clean.map(parseSpeciesStructure);

  // 4A. Passivation Check (冷浓硝酸/浓硫酸 + Fe/Al)
  const hasFeOrAl = clean.some((f) => f === 'Fe' || f === 'Al');
  const hasConcOxidizingAcid =
    condition.concentration === 'concentrated' &&
    clean.some((f) => f === 'HNO3' || f === 'H2SO4');
  if (hasFeOrAl && hasConcOxidizingAcid && (condition.temperature === 'room' || condition.temperature === 'cold')) {
    const metal = clean.find((f) => f === 'Fe' || f === 'Al')!;
    const acid = clean.find((f) => f === 'HNO3' || f === 'H2SO4')!;
    return {
      occurred: false,
      category: 'passivation',
      categoryZh: '金属表面钝化 (Passivation)',
      reactantFormulas: clean,
      productFormulas: [],
      drivingForceZh: '冷浓强氧化性酸在金属表面瞬间生成致密氧化膜，阻断进一步反应',
      ruleExplanationZh: `常温下 ${metal} 遇到浓 ${acid} 时发生钝化，表面生成一层致密的氧化物保护膜阻止内部金属继续反应（加热后保护膜破坏可剧烈反应）。`,
      phenomenaZh: [`${metal} 表面无明显持续气泡产生，反应迅速停止（可使用铁/铝制容器盛装冷浓酸）`],
    };
  }

  // 4B. Special High-School Disproportionation & Peroxide Rules
  if (clean.length === 2) {
    const set = new Set(clean);
    if (set.has('Cl2') && set.has('H2O')) {
      return {
        occurred: true,
        category: 'redox',
        categoryZh: '卤素与水可逆歧化反应',
        reactantFormulas: ['Cl2', 'H2O'],
        productFormulas: ['HCl', 'HClO'],
        drivingForceZh: 'Cl2 在水中发生可逆歧化生成强酸 HCl 与弱酸 HClO',
        ruleExplanationZh: '0 价 Cl 同时升高为 +1 价 (HClO) 并降低为 -1 价 (HCl)，该反应可逆。',
        phenomenaZh: ['形成浅黄绿色氯水，具有漂白性与酸性（新制氯水含 Cl2、HClO、H+、Cl- 等）'],
        isReversible: true,
        electronsTransferred: 1,
        activationEnergyKjMol: 30,
      };
    }
    if (set.has('Cl2') && (set.has('NaOH') || set.has('KOH') || set.has('Ca(OH)2'))) {
      const alkali = clean.find((x) => x !== 'Cl2')!;
      const spAlk = parseSpeciesStructure(alkali);
      const chloride = combineCationAnion(spAlk.cation!, 'Cl-');
      const isHot = condition.temperature === 'heat' || condition.temperature === 'high_temp';
      const oxySalt = combineCationAnion(spAlk.cation!, isHot ? 'ClO3-' : 'ClO-');
      return {
        occurred: true,
        category: 'redox',
        categoryZh: isHot ? '热碱溶液氯气歧化反应' : '冷碱溶液氯气歧化反应',
        reactantFormulas: ['Cl2', alkali],
        productFormulas: [chloride, oxySalt, 'H2O'],
        drivingForceZh: 'OH- 消耗 H+ 使歧化平衡完全正向移动（制备漂白液/漂白粉原理）',
        ruleExplanationZh: isHot
          ? '加热条件下 Cl2 在强碱中歧化为 Cl- (-1) 与 ClO3- (+5)。'
          : '常温下 Cl2 在强碱中歧化为 Cl- (-1) 与 ClO- (+1)。',
        phenomenaZh: ['黄绿色氯气被迅速吸收，生成无色溶液'],
        electronsTransferred: isHot ? 5 : 1,
        activationEnergyKjMol: 25,
      };
    }
    if (set.has('NO2') && set.has('H2O')) {
      return {
        occurred: true,
        category: 'redox',
        categoryZh: '氮氧化物歧化反应',
        reactantFormulas: ['NO2', 'H2O'],
        productFormulas: ['HNO3', 'NO'],
        drivingForceZh: '+4 价 N 在水中自身歧化为更稳定的 +5 价 HNO3 与 +2 价 NO',
        ruleExplanationZh: '2 个 NO2 中的 N 升至 +5 价 (HNO3)，1 个 NO2 中的 N 降至 +2 价 (NO)。',
        phenomenaZh: ['红棕色 NO2 气体通入水中逐渐变为无色 NO，液面顶部残留气体遇空气可能再显红棕'],
        electronsTransferred: 2,
        activationEnergyKjMol: 20,
      };
    }
    if (set.has('Na2O2') && set.has('H2O')) {
      return {
        occurred: true,
        category: 'redox',
        categoryZh: '过氧化物歧化反应',
        reactantFormulas: ['Na2O2', 'H2O'],
        productFormulas: ['NaOH', 'O2'],
        drivingForceZh: '过氧根 (O2^2-) 中 -1 价氧发生强烈歧化放出 O2 并生成强碱',
        ruleExplanationZh: 'Na2O2 中 -1 价氧一半升至 0 价 (O2)，一半降至 -2 价 (NaOH)。',
        phenomenaZh: ['淡黄色固体剧烈反应放热，产生大量能使带火星木条复燃的 O2，溶液显强碱性'],
        electronsTransferred: 2,
        activationEnergyKjMol: 15,
      };
    }
    if (set.has('Na2O2') && set.has('CO2')) {
      return {
        occurred: true,
        category: 'redox',
        categoryZh: '过氧化钠供氧反应',
        reactantFormulas: ['Na2O2', 'CO2'],
        productFormulas: ['Na2CO3', 'O2'],
        drivingForceZh: '-1 价过氧根在 CO2 作用下发生歧化放出 O2（潜艇/呼吸面具供氧剂）',
        ruleExplanationZh: '每消耗 2 mol Na2O2 转移 2 mol 电子，生成 1 mol O2 与 2 mol Na2CO3。',
        phenomenaZh: ['淡黄色粉末逐渐变为白色粉末 Na2CO3，并放出 O2 气体'],
        electronsTransferred: 2,
        activationEnergyKjMol: 20,
      };
    }
    if (set.has('Fe') && set.has('H2O') && (condition.temperature === 'high_temp' || condition.temperature === 'heat')) {
      return {
        occurred: true,
        category: 'redox',
        categoryZh: '高温金属-水蒸气置换反应',
        reactantFormulas: ['Fe', 'H2O'],
        productFormulas: ['Fe3O4', 'H2'],
        drivingForceZh: '高温水蒸气与还原性铁粉反应生成致密 Fe3O4 与 H2',
        ruleExplanationZh: 'Fe 被水蒸气氧化为混合价态氧化物 Fe3O4 (+2, +3 价)，水中的 +1 价 H 还原为 H2。',
        phenomenaZh: ['灼热铁粉与水蒸气反应生成黑色固体 Fe3O4 并放出可燃性气体 H2'],
        electronsTransferred: 8,
        activationEnergyKjMol: 85,
      };
    }
    if (set.has('C') && set.has('H2O') && condition.temperature === 'high_temp') {
      return {
        occurred: true,
        category: 'redox',
        categoryZh: '高温碳-水蒸气反应 (水煤气)',
        reactantFormulas: ['C', 'H2O'],
        productFormulas: ['CO', 'H2'],
        drivingForceZh: '高温下熵增驱动碳将水蒸气还原为合成气/水煤气 (CO + H2)',
        ruleExplanationZh: '0 价 C 升至 +2 价 (CO)，+1 价 H 降至 0 价 (H2)。',
        phenomenaZh: ['产生可燃性混合气体（水煤气）'],
        electronsTransferred: 2,
        activationEnergyKjMol: 110,
      };
    }
    if (set.has('C') && set.has('SiO2') && condition.temperature === 'high_temp') {
      return {
        occurred: true,
        category: 'redox',
        categoryZh: '高温焦炭还原二氧化硅 (工业制粗硅)',
        reactantFormulas: ['C', 'SiO2'],
        productFormulas: ['Si', 'CO'],
        drivingForceZh: '高温下 CO 气体不断逸出促使平衡向右进行（注意产物为 CO 而非 CO2）',
        ruleExplanationZh: '+4 价 Si 被还原为 0 价粗硅，0 价 C 被氧化为 +2 价 CO。',
        phenomenaZh: ['高温电炉内生成灰黑色粗硅并放出 CO 气体'],
        electronsTransferred: 4,
        activationEnergyKjMol: 120,
      };
    }
  }

  // 4C. General E° Half-Cell Matching Engine!
  // Determine effective medium
  const hasStrongAcid = parsed.some((p) => p.isStrongAcid || p.formula === 'H+');
  const hasStrongBase = parsed.some((p) => p.isStrongBase || p.formula === 'OH-');
  const effectiveMedium: 'acidic' | 'alkaline' | 'neutral' =
    hasStrongAcid || condition.medium === 'acidic'
      ? 'acidic'
      : hasStrongBase || condition.medium === 'alkaline'
      ? 'alkaline'
      : 'neutral';

  // Extract all candidate active oxidized/reduced keys present in reactants
  const activeTokens = new Set<string>();
  for (const p of parsed) {
    activeTokens.add(p.formula);
    if (p.cation) activeTokens.add(p.cation);
    if (p.anion) activeTokens.add(p.anion);
  }
  if (condition.medium === 'acidic') activeTokens.add('H+');
  if (condition.medium === 'alkaline') activeTokens.add('OH-');

  // Special case: Al / Zn + strong base (NaOH/KOH)
  if ((activeTokens.has('Al') || activeTokens.has('Zn')) && (hasStrongBase || activeTokens.has('OH-'))) {
    const metal = activeTokens.has('Al') ? 'Al' : 'Zn';
    const alkali = parsed.find((p) => p.isStrongBase)?.formula ?? 'OH-';
    if (alkali === 'OH-') {
      return {
        occurred: true,
        category: 'redox',
        categoryZh: '两性金属与强碱氧化还原反应',
        reactantFormulas: [metal, 'OH-', 'H2O'],
        productFormulas: [metal === 'Al' ? 'Al(OH)4-' : 'Zn(OH)4^2-', 'H2'],
        drivingForceZh: 'ΔE° = E°(H2O/H2) - E°([Al(OH)4]-/Al) = -0.83 - (-2.33) = +1.50 V > 0',
        ruleExplanationZh: `${metal} 在强碱中失电子转化为四羟基合${metal === 'Al' ? '铝' : '锌'}酸根，水电离的 H+ 得电子生成 H2。`,
        phenomenaZh: [`${metal} 溶解，产生大量无色气泡 H2`],
        eCellVolt: 1.50,
        electronsTransferred: metal === 'Al' ? 6 : 2,
        preferIonic: true,
        activationEnergyKjMol: 35,
      };
    }
    const cat = parseSpeciesStructure(alkali).cation!;
    const prodSalt = combineCationAnion(cat, 'Al(OH)4-');
    return {
      occurred: true,
      category: 'redox',
      categoryZh: '两性金属与强碱氧化还原反应',
      reactantFormulas: [metal, alkali, 'H2O'],
      productFormulas: [prodSalt, 'H2'],
      drivingForceZh: 'ΔE° = E°(H2O/H2) - E°([Al(OH)4]-/Al) = +1.50 V > 0',
      ruleExplanationZh: `${metal} 与 ${alkali} 水溶液反应生成 ${prodSalt} 并放出氢气（注意 H2O 作为氧化剂参与反应）。`,
      phenomenaZh: [`金属 ${metal} 逐渐溶解，放出大量无色气体 H2`],
      eCellVolt: 1.50,
      electronsTransferred: 6,
      activationEnergyKjMol: 35,
    };
  }

  // Active Alkali/Alkaline-earth metals (K, Na, Ca) + H2O
  const ultraActiveMetal = clean.find((f) => ['K', 'Na', 'Ca'].includes(f));
  if (ultraActiveMetal && (clean.includes('H2O') || parsed.some((p) => p.cation || p.anion))) {
    const mCharge = ultraActiveMetal === 'Ca' ? '2+' : '+';
    const baseProd = combineCationAnion(`${ultraActiveMetal}${mCharge}`, 'OH-');
    return {
      occurred: true,
      category: 'redox',
      categoryZh: '活泼金属与水置换反应',
      reactantFormulas: [ultraActiveMetal, 'H2O'],
      productFormulas: [baseProd, 'H2'],
      drivingForceZh: `ΔE° = E°(H2O/H2) - E°(${ultraActiveMetal}+/${ultraActiveMetal}) > +1.85 V`,
      ruleExplanationZh: `${ultraActiveMetal} 金属活动性极强，直接从水中置换出 H2 并生成强碱 ${baseProd}。`,
      phenomenaZh: [
        ultraActiveMetal === 'Na'
          ? '钠浮在水面、熔成银白小球、四处游动、发出嘶嘶声、溶液滴酚酞变红'
          : `${ultraActiveMetal} 与水剧烈反应产生大量 H2 气泡`,
      ],
      eCellVolt: 1.88,
      electronsTransferred: 2,
      activationEnergyKjMol: 12,
    };
  }

  // Filter eligible Oxidizing Half-Cells & Reducing Half-Cells from HALF_REACTION_COUPLES
  const oxCandidates = HALF_REACTION_COUPLES.filter((c) => {
    if (!activeTokens.has(c.oxidizedFormula)) return false;
    if (c.medium !== 'any' && c.medium !== effectiveMedium) {
      // Allow neutral MnO4- if neutral, allow H2O/H2 only if metal active enough
      if (!(c.id === 'H2O/H2' && effectiveMedium === 'neutral')) return false;
    }
    if (c.concentration && c.concentration !== condition.concentration) return false;
    if (c.requiresHeat && condition.temperature === 'room' && c.id === 'MnO2/Mn2+') return false;
    if (c.requiresHeat && condition.temperature === 'room' && c.id === 'SO4^2-/SO2') return false;
    // Prevent H2SO4(dilute) from acting via SO4^2-/SO2 when not concentrated+heat
    if (c.id === 'SO4^2-/SO2' && condition.concentration !== 'concentrated') return false;
    return true;
  });

  // Also allow Mg/Al/Zn/Fe + H+ -> H2, and Fe -> Fe3+ when strong oxidants (Cl2, HNO3, conc H2SO4, MnO4-) are present
  const redCandidates = HALF_REACTION_COUPLES.filter((c) => {
    if (!activeTokens.has(c.reducedFormula)) return false;
    if (c.id === 'H2O/H2' || c.id === 'O2/H2O') {
      // H2O only acts as reductant vs F2
      if (!activeTokens.has('F2')) return false;
    }
    if (c.medium !== 'any' && c.medium !== effectiveMedium && !(c.id === 'Fe2+/Fe' || c.id === 'Cu2+/Cu' || c.id === 'Ag+/Ag' || c.id === 'Zn2+/Zn' || c.id === 'Mg2+/Mg' || c.id === 'Al3+/Al' || c.id === 'Fe3+/Fe2+')) {
      return false;
    }
    return true;
  });

  let bestPair: { ox: (typeof HALF_REACTION_COUPLES)[0]; red: (typeof HALF_REACTION_COUPLES)[0]; deltaE: number } | null = null;
  for (const ox of oxCandidates) {
    for (const red of redCandidates) {
      if (ox.id === red.id) continue;
      if (ox.activeElement === red.activeElement && ox.oxidizedFormula === red.reducedFormula) continue;
      // Nernst equation shift: high [H+] in concentrated acid with heating boosts E(ox) significantly (e.g. MnO2 + conc HCl)
      let nernstShift = 0;
      if (condition.concentration === 'concentrated' && ox.hPlusCoeff >= 4) {
        nernstShift += 0.18 + (condition.temperature === 'heat' || condition.temperature === 'high_temp' ? 0.08 : 0);
      }
      const deltaE = ox.e0Volt + nernstShift - red.e0Volt;
      if (deltaE > 0.03) {
        if (!bestPair || deltaE > bestPair.deltaE) {
          bestPair = { ox, red, deltaE };
        }
      }
    }
  }

  // Handle H2O2 + KMnO4/H+: H2O2 has O2/H2O2 (E0 = 0.695) < MnO4-/Mn2+ (1.507) -> H2O2 acts as reductant!
  if (!bestPair) {
    // Check if non-oxidizing acid + Cu/Ag failed due to negative deltaE
    const nobleMetal = clean.find((f) => f === 'Cu' || f === 'Ag');
    const nonOxAcid = clean.find((f) => f === 'HCl' || (f === 'H2SO4' && condition.concentration === 'dilute'));
    if (nobleMetal && nonOxAcid) {
      return {
        occurred: false,
        category: 'no_reaction',
        categoryZh: '电势差为负，不反应',
        reactantFormulas: clean,
        productFormulas: [],
        drivingForceZh: `ΔE° = E°(H+/H2) - E°(${nobleMetal}^n+/${nobleMetal}) < 0，热力学非自发`,
        ruleExplanationZh: `${nobleMetal} 位于金属活动性顺序氢后，标准电极电势高于 H+/H2 (0.00 V)，不能与非氧化性酸 (${nonOxAcid}) 发生置换反应。`,
        phenomenaZh: ['无气泡产生，金属不溶解'],
      };
    }
    return null;
  }

  const { ox, red, deltaE } = bestPair;

  // Special check: Fe + strong oxidizing acid (HNO3, conc H2SO4) or Cl2 -> oxidizes to Fe3+ (unless Fe is excess!)
  let redFinalFormula = red.oxidizedFormula;
  if (red.reducedFormula === 'Fe' && (ox.oxidizedFormula === 'NO3-' || ox.oxidizedFormula === 'Cl2' || (ox.oxidizedFormula === 'SO4^2-' && condition.concentration === 'concentrated'))) {
    if (condition.excessReactantIndex !== clean.indexOf('Fe')) {
      redFinalFormula = 'Fe3+';
    }
  }

  // Check if reactants were expressed primarily as pure ions (e.g., MnO4- + Fe2+ + H+)
  const anyExplicitIon = parsed.some((p) => p.isIon);
  if (anyExplicitIon) {
    const rList = [...clean];
    const pList = [ox.reducedFormula, redFinalFormula];
    const netH = ox.hPlusCoeff - red.hPlusCoeff;
    const netH2O = ox.h2oCoeff - red.h2oCoeff;
    if (netH > 0 && !rList.includes('H+')) rList.push('H+');
    if (netH < 0 && !pList.includes('H+')) pList.push('H+');
    if (netH2O > 0 && !pList.includes('H2O')) pList.push('H2O');
    if (netH2O < 0 && !rList.includes('H2O')) rList.push('H2O');

    return {
      occurred: true,
      category: 'redox',
      categoryZh: '氧化还原离子反应 (E° 驱动)',
      reactantFormulas: Array.from(new Set(rList)),
      productFormulas: Array.from(new Set(pList)),
      drivingForceZh: `ΔE° = ${ox.e0Volt.toFixed(2)} V - (${red.e0Volt.toFixed(2)} V) = +${deltaE.toFixed(2)} V > 0`,
      ruleExplanationZh: `氧化剂 ${ox.oxidizedFormula} (${ox.oxidizedState}→${ox.reducedState}) 与还原剂 ${red.reducedFormula} (${red.reducedState}→${red.oxidizedState}) 按得失电子守恒发生自发氧化还原。`,
      phenomenaZh: buildRedoxPhenomena(ox.oxidizedFormula, ox.reducedFormula, red.reducedFormula, redFinalFormula),
      eCellVolt: Number(deltaE.toFixed(3)),
      electronsTransferred: ox.electrons * red.electrons,
      halfReactions: {
        reductionZh: ox.descriptionZh,
        oxidationZh: red.descriptionZh,
      },
      preferIonic: true,
      activationEnergyKjMol: 30,
    };
  }

  // Molecular / salt reaction assembly: recombine cations and anions cleanly!
  const rFormulas = [...clean];
  const pFormulas: string[] = [];

  // Identify spectator cations and anions from molecular reactants
  const spectatorCations: string[] = [];
  const spectatorAnions: string[] = [];
  for (const sp of parsed) {
    if (sp.cation && sp.cation !== ox.oxidizedFormula && sp.cation !== red.reducedFormula && sp.cation !== 'H+') {
      spectatorCations.push(sp.cation);
    }
    if (sp.anion && sp.anion !== ox.oxidizedFormula && sp.anion !== red.reducedFormula && sp.anion !== 'OH-') {
      if (!(ox.oxidizedFormula === 'NO3-' && sp.anion === 'NO3-') && !(ox.oxidizedFormula === 'SO4^2-' && sp.anion === 'SO4^2-')) {
        spectatorAnions.push(sp.anion);
      } else if (sp.formula !== 'HNO3' && sp.formula !== 'H2SO4') {
        spectatorAnions.push(sp.anion);
      }
    }
  }
  const acidSp = parsed.find((p) => p.isStrongAcid);
  if (acidSp?.anion && !spectatorAnions.includes(acidSp.anion)) {
    spectatorAnions.push(acidSp.anion);
  }
  if (['Cl-', 'Br-', 'I-'].includes(ox.reducedFormula) && !spectatorAnions.includes(ox.reducedFormula)) {
    spectatorAnions.push(ox.reducedFormula);
  }
  if (getIonCharge(redFinalFormula) < 0 && !spectatorAnions.includes(redFinalFormula)) {
    spectatorAnions.push(redFinalFormula);
  }

  const prodCations: string[] = [];
  if (getIonCharge(ox.reducedFormula) > 0) prodCations.push(ox.reducedFormula);
  if (getIonCharge(redFinalFormula) > 0) prodCations.push(redFinalFormula);

  const neutralProds: string[] = [];
  if (getIonCharge(ox.reducedFormula) === 0 && ox.reducedFormula !== 'H2O') neutralProds.push(ox.reducedFormula);
  if (getIonCharge(redFinalFormula) === 0 && redFinalFormula !== 'H2O') neutralProds.push(redFinalFormula);

  const mainAnion = spectatorAnions[0];
  if (mainAnion) {
    for (const sc of spectatorCations) {
      for (const an of spectatorAnions) {
        const salt = combineCationAnion(sc, an);
        if (!pFormulas.includes(salt)) pFormulas.push(salt);
      }
    }
    for (const pc of prodCations) {
      const salt = combineCationAnion(pc, mainAnion);
      if (!pFormulas.includes(salt)) pFormulas.push(salt);
    }
    // If no cations at all (e.g. SO2 + Cl2 + H2O -> H2SO4 + HCl)
    if (spectatorCations.length === 0 && prodCations.length === 0) {
      for (const an of spectatorAnions) {
        const acid = combineCationAnion('H+', an);
        if (!pFormulas.includes(acid)) pFormulas.push(acid);
      }
    }
  } else if (spectatorCations.length > 0 && getIonCharge(ox.reducedFormula) < 0) {
    for (const sc of spectatorCations) {
      pFormulas.push(combineCationAnion(sc, ox.reducedFormula));
    }
  }

  for (const np of neutralProds) {
    if (!pFormulas.includes(np)) pFormulas.push(np);
  }

  // Check if H2O is produced or consumed (e.g. MnO4- / NO3- / MnO2 / H2O2 / SO2)
  const netH2O = ox.h2oCoeff - red.h2oCoeff;
  if (netH2O < 0 && !rFormulas.includes('H2O')) {
    rFormulas.push('H2O');
  } else if ((ox.h2oCoeff !== 0 || red.h2oCoeff !== 0 || ox.hPlusCoeff !== 0 || red.hPlusCoeff !== 0) && !pFormulas.includes('H2O') && !rFormulas.includes('H2O')) {
    pFormulas.push('H2O');
  }
  if (ox.hPlusCoeff > 0 && !acidSp && !rFormulas.includes('H2SO4') && !rFormulas.includes('HCl') && red.reducedFormula !== 'SO2') {
    rFormulas.push('H2SO4');
    if (!pFormulas.some((p) => p.includes('SO4'))) {
      for (const sc of spectatorCations) pFormulas.push(combineCationAnion(sc, 'SO4^2-'));
      for (const pc of prodCations) pFormulas.push(combineCationAnion(pc, 'SO4^2-'));
    }
  }

  // Handle FeCl3 + Cu -> FeCl2 + CuCl2: note Fe3+ reduced to Fe2+, Cu oxidized to Cu2+
  if (ox.reducedFormula === 'Fe2+' && redFinalFormula === 'Cu2+' && mainAnion === 'Cl-') {
    pFormulas.length = 0;
    pFormulas.push('FeCl2', 'CuCl2');
  }
  // Handle K2Cr2O7 + FeSO4 + H2SO4 -> K2SO4 + Cr2(SO4)3 + Fe2(SO4)3 + H2O
  if (clean.includes('K2Cr2O7') && clean.includes('FeSO4')) {
    pFormulas.length = 0;
    pFormulas.push('K2SO4', 'Cr2(SO4)3', 'Fe2(SO4)3', 'H2O');
  }

  return {
    occurred: true,
    category: 'redox',
    categoryZh: '氧化还原反应 (E° 电动势判据)',
    reactantFormulas: Array.from(new Set(rFormulas)),
    productFormulas: Array.from(new Set(pFormulas)),
    drivingForceZh: `ΔE° = ${ox.e0Volt.toFixed(2)} V - (${red.e0Volt.toFixed(2)} V) = +${deltaE.toFixed(2)} V > 0`,
    ruleExplanationZh: `${ox.oxidizedFormula} 作氧化剂（E° = ${ox.e0Volt.toFixed(2)} V），${red.reducedFormula} 作还原剂（E° = ${red.e0Volt.toFixed(2)} V），正反应电势差为正且满足电子守恒。`,
    phenomenaZh: buildRedoxPhenomena(ox.oxidizedFormula, ox.reducedFormula, red.reducedFormula, redFinalFormula),
    eCellVolt: Number(deltaE.toFixed(3)),
    electronsTransferred: Math.max(ox.electrons, red.electrons),
    halfReactions: {
      reductionZh: ox.descriptionZh,
      oxidationZh: red.descriptionZh,
    },
    activationEnergyKjMol: condition.temperature === 'heat' ? 40 : 28,
  };
}

function buildRedoxPhenomena(oxIn: string, oxOut: string, redIn: string, redOut: string): string[] {
  const list: string[] = [];
  if (oxIn === 'MnO4-' && oxOut === 'Mn2+') list.push('高锰酸钾紫红色溶液逐渐褪去变为无色/极浅粉红');
  if (oxIn === 'Cr2O7^2-' && oxOut === 'Cr3+') list.push('橙红色重铬酸钾溶液变为蓝绿色/绿色 Cr3+ 溶液');
  if (oxIn === 'NO3-' && oxOut === 'NO') list.push('金属表面产生无色气体 NO，在试管口遇空气立即变为红棕色 NO2');
  if (oxIn === 'NO3-' && oxOut === 'NO2') list.push('剧烈反应，产生大量红棕色刺激性气体 NO2');
  if (oxOut === 'Cl2') list.push('产生黄绿色刺激性气体 Cl2');
  if (oxOut === 'SO2') list.push('产生有刺激性气味的无色气体 SO2（可使品红褪色）');
  if (redOut === 'I2') list.push('溶液变为棕黄色/深褐色，滴加淀粉变蓝');
  if (redOut === 'Br2') list.push('溶液变为橙黄色/橙红色');
  if (redIn === 'Fe2+' && redOut === 'Fe3+') list.push('浅绿色溶液变为棕黄色');
  if (redIn === 'Cu' && redOut === 'Cu2+') list.push('铜固体溶解，溶液变为天蓝色');
  if (oxIn === 'Fe3+' && oxOut === 'Fe2+') list.push('棕黄色 Fe3+ 溶液颜色变浅');
  if (redOut === 'H2') list.push('有大量无色无味可燃性气体 H2 逸出');
  if (list.length === 0) list.push(`发生电子转移：${oxIn} -> ${oxOut}，${redIn} -> ${redOut}`);
  return list;
}

/**
 * Algorithmic Rule 5: Brønsted-Lowry Acid-Base (pKa), Oxides, and Amphoteric Stepwise Engine
 */
function tryAcidBaseAndAmphotericRule(reactants: string[], condition: ReactionCondition): InorganicRuleProposal | null {
  if (reactants.length < 2) return null;
  const clean = reactants.map(cleanFormula);
  const parsed = clean.map(parseSpeciesStructure);

  // 5A. Amphoteric Stepwise: AlCl3 + NaOH / NaAlO2 + HCl / Al(OH)3 + HCl or NaOH / Al2O3 + HCl or NaOH
  if (clean.length === 2) {
    const set = new Set(clean);
    // AlCl3 or Al2(SO4)3 + NaOH / KOH / NH3·H2O
    const alSalt = parsed.find((p) => p.cation === 'Al3+' && p.anion !== 'OH-');
    const baseSp = parsed.find((p) => p.isStrongBase || p.formula === 'NH3·H2O' || p.formula === 'NH3');
    if (alSalt && baseSp) {
      const isWeakBase = baseSp.formula === 'NH3·H2O' || baseSp.formula === 'NH3';
      const excessBase = !isWeakBase && condition.excessReactantIndex === clean.indexOf(baseSp.formula);
      if (isWeakBase) {
        const saltProd = combineCationAnion('NH4+', alSalt.anion!);
        return {
          occurred: true,
          category: 'precipitation',
          categoryZh: '弱碱沉淀 Al3+ (不溶)',
          reactantFormulas: baseSp.formula === 'NH3' ? [alSalt.formula, 'NH3', 'H2O'] : [alSalt.formula, 'NH3·H2O'],
          productFormulas: ['Al(OH)3', saltProd],
          drivingForceZh: 'Al(OH)3 不溶于过量氨水等弱碱，完全沉淀',
          ruleExplanationZh: '氨水碱性强弱不足以将两性氢氧化物 Al(OH)3 进一步转化为 [Al(OH)4]-，因此无论氨水是否过量均只生成白色胶状沉淀 Al(OH)3。',
          phenomenaZh: ['生成白色胶状沉淀 Al(OH)3，继续滴加氨水沉淀不溶解'],
          activationEnergyKjMol: 15,
        };
      }
      if (excessBase) {
        const aluminate = combineCationAnion(baseSp.cation!, 'Al(OH)4-');
        const saltProd = combineCationAnion(baseSp.cation!, alSalt.anion!);
        return {
          occurred: true,
          category: 'amphoteric',
          categoryZh: '两性金属盐与过量强碱反应',
          reactantFormulas: [alSalt.formula, baseSp.formula],
          productFormulas: [aluminate, saltProd],
          drivingForceZh: 'Al(OH)3 两性氢氧化物溶于过量强碱形成稳定四羟基合铝酸根配离子',
          ruleExplanationZh: '先生成 Al(OH)3 白色沉淀，强碱过量后继续配位溶解为 [Al(OH)4]-。',
          phenomenaZh: ['先产生白色胶状沉淀，随后沉淀完全溶解为无色透明溶液'],
          activationEnergyKjMol: 18,
        };
      }
      const saltProd = combineCationAnion(baseSp.cation!, alSalt.anion!);
      return {
        occurred: true,
        category: 'amphoteric',
        categoryZh: '两性氢氧化物生成反应 (碱少量)',
        reactantFormulas: [alSalt.formula, baseSp.formula],
        productFormulas: ['Al(OH)3', saltProd],
        drivingForceZh: '生成难溶白色胶状沉淀 Al(OH)3',
        ruleExplanationZh: '强碱少量时，Al3+ 与 3OH- 结合生成 Al(OH)3 白色胶状沉淀。',
        phenomenaZh: ['产生大量白色胶状沉淀 Al(OH)3'],
        activationEnergyKjMol: 15,
      };
    }

    // Na[Al(OH)4] / NaAlO2 + HCl / H2SO4
    const alAnionSp = parsed.find((p) => p.anion === 'Al(OH)4-' || p.anion === 'AlO2-' || p.formula === 'Al(OH)4-');
    const strongAcidSp = parsed.find((p) => p.isStrongAcid);
    if (alAnionSp && strongAcidSp) {
      const excessAcid = condition.excessReactantIndex === clean.indexOf(strongAcidSp.formula);
      const isAlO2 = alAnionSp.anion === 'AlO2-';
      const cat = alAnionSp.cation ?? 'Na+';
      if (excessAcid) {
        const alProd = combineCationAnion('Al3+', strongAcidSp.anion!);
        const saltProd = combineCationAnion(cat, strongAcidSp.anion!);
        return {
          occurred: true,
          category: 'amphoteric',
          categoryZh: '偏铝酸/四羟基合铝酸盐与过量强酸反应',
          reactantFormulas: [alAnionSp.formula, strongAcidSp.formula],
          productFormulas: [alProd, saltProd, 'H2O'],
          drivingForceZh: '强酸过量将两性中间沉淀 Al(OH)3 彻底中和为 Al3+',
          ruleExplanationZh: '过量 H+ 将 [Al(OH)4]- 逐步质子化并溶解生成 Al3+ 盐与 H2O。',
          phenomenaZh: ['先生成白色沉淀，随后在过量酸中迅速溶解为澄清溶液'],
          activationEnergyKjMol: 18,
        };
      }
      const saltProd = combineCationAnion(cat, strongAcidSp.anion!);
      return {
        occurred: true,
        category: 'amphoteric',
        categoryZh: '四羟基合铝酸盐与适量强酸沉淀反应',
        reactantFormulas: isAlO2 ? [alAnionSp.formula, strongAcidSp.formula, 'H2O'] : [alAnionSp.formula, strongAcidSp.formula],
        productFormulas: ['Al(OH)3', saltProd],
        drivingForceZh: '强酸质子化 [Al(OH)4]- 生成难溶两性沉淀 Al(OH)3',
        ruleExplanationZh: '酸适量时，[Al(OH)4]- + H+ = Al(OH)3↓ + H2O。',
        phenomenaZh: ['生成白色胶状沉淀 Al(OH)3'],
        activationEnergyKjMol: 15,
      };
    }

    // Al(OH)3 or Al2O3 + acid/base
    if (set.has('Al(OH)3') || set.has('Al2O3')) {
      const amph = set.has('Al(OH)3') ? 'Al(OH)3' : 'Al2O3';
      const other = clean.find((x) => x !== amph)!;
      const otherSp = parseSpeciesStructure(other);
      if (otherSp.isStrongAcid) {
        const alSaltProd = combineCationAnion('Al3+', otherSp.anion!);
        return {
          occurred: true,
          category: 'amphoteric',
          categoryZh: '两性化合物溶于强酸',
          reactantFormulas: [amph, other],
          productFormulas: [alSaltProd, 'H2O'],
          drivingForceZh: '强酸与两性化合物生成可溶性铝盐和水',
          ruleExplanationZh: `${amph} 显碱性与强酸 ${other} 发生中和生成 ${alSaltProd} 与水。`,
          phenomenaZh: ['白色固体逐渐溶解为无色透明溶液'],
          activationEnergyKjMol: 20,
        };
      }
      if (otherSp.isStrongBase) {
        const aluminate = combineCationAnion(otherSp.cation!, 'Al(OH)4-');
        return {
          occurred: true,
          category: 'amphoteric',
          categoryZh: '两性化合物溶于强碱',
          reactantFormulas: amph === 'Al2O3' ? ['Al2O3', other, 'H2O'] : ['Al(OH)3', other],
          productFormulas: [aluminate],
          drivingForceZh: '两性化合物与强碱配位生成稳定四羟基合铝酸盐',
          ruleExplanationZh: `${amph} 体现酸性，与强碱 ${other} 反应生成可溶性 ${aluminate}。`,
          phenomenaZh: ['白色固体完全溶解为无色透明溶液'],
          activationEnergyKjMol: 22,
        };
      }
    }

    // 5B. Acidic Oxides (CO2, SO2, SiO2) + Alkalis
    if ((set.has('CO2') || set.has('SO2')) && parsed.some((p) => p.isStrongBase)) {
      const gas = set.has('CO2') ? 'CO2' : 'SO2';
      const base = parsed.find((p) => p.isStrongBase)!;
      const excessGas = condition.excessReactantIndex === clean.indexOf(gas);
      const normalAnion = gas === 'CO2' ? 'CO3^2-' : 'SO3^2-';
      const acidAnion = gas === 'CO2' ? 'HCO3-' : 'HSO3-';

      if (excessGas) {
        const acidSalt = combineCationAnion(base.cation!, acidAnion);
        return {
          occurred: true,
          category: 'acid_base',
          categoryZh: '过量酸性氧化物与强碱生成酸式盐',
          reactantFormulas: [gas, base.formula],
          productFormulas: [acidSalt],
          drivingForceZh: `${gas} 过量时继续将正盐转化为酸式盐 (${acidSalt})`,
          ruleExplanationZh: `先生成正盐，随后 ${gas} + H2O 与正盐继续反应生成可溶性酸式盐 ${acidSalt}。`,
          phenomenaZh: [
            base.formula === 'Ca(OH)2'
              ? '澄清石灰水先变浑浊，气体过量后浑浊重新变澄清'
              : '气体被碱液完全吸收生成酸式盐溶液',
          ],
          activationEnergyKjMol: 15,
        };
      }
      const normSalt = combineCationAnion(base.cation!, normalAnion);
      const sol = checkSaltSolubility(base.cation!, normalAnion, normSalt);
      return {
        occurred: true,
        category: sol.status === 'insoluble' ? 'precipitation' : 'acid_base',
        categoryZh: '酸性氧化物与强碱中和反应',
        reactantFormulas: [gas, base.formula],
        productFormulas: [normSalt, 'H2O'],
        drivingForceZh: sol.status === 'insoluble' ? `生成难溶沉淀 ${normSalt} 与弱电解质 H2O` : '生成弱酸根正盐与水',
        ruleExplanationZh: `碱足量时 ${gas} 被彻底中和为正盐 ${normSalt} 与 H2O。`,
        phenomenaZh: [sol.status === 'insoluble' ? `产生白色沉淀 ${normSalt}（溶液变浑浊）` : '气体被迅速吸收'],
        activationEnergyKjMol: 14,
      };
    }

    // Basic oxides (CuO, Fe2O3, CaO, Na2O) + Acid or Water
    const basicOxideMap: Record<string, { cation: string; appearance: string }> = {
      CuO: { cation: 'Cu2+', appearance: '黑色固体溶解，溶液变为天蓝色' },
      Fe2O3: { cation: 'Fe3+', appearance: '红棕色固体溶解，溶液变为棕黄色' },
      FeO: { cation: 'Fe2+', appearance: '黑色固体溶解，溶液变为浅绿色' },
      MgO: { cation: 'Mg2+', appearance: '白色固体溶解' },
      CaO: { cation: 'Ca2+', appearance: '白色固体反应放热并溶解' },
      Na2O: { cation: 'Na+', appearance: '白色固体迅速反应溶解' },
    };
    const oxideEntry = clean.find((f) => basicOxideMap[f]);
    if (oxideEntry) {
      const other = clean.find((f) => f !== oxideEntry)!;
      const otherSp = parseSpeciesStructure(other);
      if (other === 'H2O' && (oxideEntry === 'CaO' || oxideEntry === 'Na2O')) {
        const baseProd = combineCationAnion(basicOxideMap[oxideEntry].cation, 'OH-');
        return {
          occurred: true,
          category: 'acid_base',
          categoryZh: '碱性氧化物与水化合反应',
          reactantFormulas: [oxideEntry, 'H2O'],
          productFormulas: [baseProd],
          drivingForceZh: '活泼金属氧化物与水剧烈放热生成对应可溶性/微溶性强碱',
          ruleExplanationZh: `${oxideEntry} 中的 O2- 从水分子夺取质子生成 2OH-。`,
          phenomenaZh: ['剧烈放热，产生强碱性溶液'],
          activationEnergyKjMol: 18,
        };
      }
      if (otherSp.isStrongAcid && otherSp.anion) {
        const saltProd = combineCationAnion(basicOxideMap[oxideEntry].cation, otherSp.anion);
        return {
          occurred: true,
          category: 'acid_base',
          categoryZh: '碱性氧化物与酸反应',
          reactantFormulas: [oxideEntry, other],
          productFormulas: [saltProd, 'H2O'],
          drivingForceZh: '质子转移生成盐与弱电解质水',
          ruleExplanationZh: `${oxideEntry} 中的 O2- 与强酸提供的 H+ 结合为 H2O，金属离子与酸根结合为 ${saltProd}。`,
          phenomenaZh: [basicOxideMap[oxideEntry].appearance],
          activationEnergyKjMol: 22,
        };
      }
    }
  }

  // 5C. Brønsted-Lowry pKa Strong-Acid-Displaces-Weak-Acid & Neutralization!
  // Also handle CO2 + H2O acting as H2CO3
  const hasCO2andH2O = clean.includes('CO2') && clean.includes('H2O');
  const effectiveList = hasCO2andH2O
    ? [...clean.filter((x) => x !== 'CO2' && x !== 'H2O'), 'H2CO3']
    : clean;

  if (effectiveList.length === 2) {
    const [fA, fB] = effectiveList;
    const spA = parseSpeciesStructure(fA);
    const spB = parseSpeciesStructure(fB);

    // Direct acid + base neutralization
    const acidSp = spA.isStrongAcid || spA.isWeakAcid ? spA : spB.isStrongAcid || spB.isWeakAcid ? spB : null;
    const baseSp = spA.isStrongBase || fA === 'NH3·H2O' || fA === 'NH3' ? spA : spB.isStrongBase || fB === 'NH3·H2O' || fB === 'NH3' ? spB : null;

    if (acidSp && baseSp && acidSp.formula !== baseSp.formula && acidSp.anion) {
      if (baseSp.formula === 'NH3' || baseSp.formula === 'NH3·H2O') {
        const salt = combineCationAnion('NH4+', acidSp.anion);
        return {
          occurred: true,
          category: 'acid_base',
          categoryZh: '酸碱中和反应',
          reactantFormulas: [acidSp.formula, baseSp.formula],
          productFormulas: baseSp.formula === 'NH3·H2O' ? [salt, 'H2O'] : [salt],
          drivingForceZh: `ΔpKa = pKa(NH4+) - pKa(${acidSp.formula}) > 0`,
          ruleExplanationZh: `${acidSp.formula} 提供质子给 NH3 生成铵盐 ${salt}。`,
          phenomenaZh: [baseSp.formula === 'NH3' && acidSp.formula === 'HCl' ? '产生大量白烟 (NH4Cl 微晶)' : '酸碱中和放热'],
          activationEnergyKjMol: 8,
        };
      }
      if (baseSp.cation) {
        const salt = combineCationAnion(baseSp.cation, acidSp.anion);
        const sol = checkSaltSolubility(baseSp.cation, acidSp.anion, salt);
        return {
          occurred: true,
          category: sol.status === 'insoluble' ? 'precipitation' : 'acid_base',
          categoryZh: sol.status === 'insoluble' ? '酸碱中和伴随沉淀生成' : '酸碱中和反应',
          reactantFormulas: [acidSp.formula, baseSp.formula],
          productFormulas: [salt, 'H2O'],
          drivingForceZh:
            sol.status === 'insoluble'
              ? `同时生成难溶沉淀 ${salt} 与弱电解质 H2O（双驱动）`
              : '强酸/弱酸质子转移生成极弱电解质 H2O (pKa = 15.7)',
          ruleExplanationZh: `酸 (${acidSp.formula}) 与碱 (${baseSp.formula}) 中和生成盐 ${salt} 与 H2O。`,
          phenomenaZh: [
            sol.status === 'insoluble'
              ? `放热并生成${sol.appearanceZh} (${salt})`
              : '酸碱中和放热（溶液温度升高，pH 趋于中性）',
          ],
          activationEnergyKjMol: 8,
        };
      }
    }

    // Acid + Weak-acid Salt (Stronger acid displaces weaker acid via PKA_TABLE!)
    const acidSide = spA.isStrongAcid || spA.isWeakAcid ? spA : spB.isStrongAcid || spB.isWeakAcid ? spB : null;
    const saltSide = acidSide === spA ? spB : spA;
    if (acidSide && saltSide && saltSide.cation && saltSide.anion && acidSide.anion) {
      const pkaAcid = getPkaOfAcid(acidSide.formula);
      const conjEntry = getPkaEntryByConjBase(saltSide.anion);
      if (pkaAcid !== undefined && conjEntry && pkaAcid < conjEntry.pka) {
        // Acid is stronger than the conjugate acid of salt's anion!
        // Special stepwise carbonate / sulfite check: Na2CO3 + HCl (limited vs excess)
        if ((saltSide.anion === 'CO3^2-' || saltSide.anion === 'SO3^2-') && condition.excessReactantIndex !== clean.indexOf(acidSide.formula) && acidSide.formula === 'HCl' && condition.excessReactantIndex === clean.indexOf(saltSide.formula)) {
          const acidAnion = saltSide.anion === 'CO3^2-' ? 'HCO3-' : 'HSO3-';
          const p1 = combineCationAnion(saltSide.cation, acidAnion);
          const p2 = combineCationAnion(saltSide.cation, acidSide.anion);
          return {
            occurred: true,
            category: 'acid_base',
            categoryZh: '多元弱酸盐分步酸化 (强酸适量)',
            reactantFormulas: [saltSide.formula, acidSide.formula],
            productFormulas: [p1, p2],
            drivingForceZh: `pKa(${acidSide.formula})=${pkaAcid} < pKa2=${conjEntry.pka}`,
            ruleExplanationZh: `酸少量时，${saltSide.anion} 先结合 1 个 H+ 转化为 ${acidAnion}，暂不放出气体。`,
            phenomenaZh: ['无明显气泡产生，溶液 pH 下降'],
            activationEnergyKjMol: 10,
          };
        }

        // Standard displacement
        const newSalt = combineCationAnion(saltSide.cation, acidSide.anion);
        const rawWeakAcid = conjEntry.acidFormula;

        // If H2CO3 + NaClO -> HClO + NaHCO3 (because pKa(HClO)=7.53 < pKa2(H2CO3)=10.33, stops at HCO3-!)
        if (hasCO2andH2O && saltSide.anion === 'ClO-') {
          const bicarb = combineCationAnion(saltSide.cation, 'HCO3-');
          return {
            occurred: true,
            category: 'acid_base',
            categoryZh: '酸性阶梯强制弱酸反应 (pKa 判据)',
            reactantFormulas: [saltSide.formula, 'CO2', 'H2O'],
            productFormulas: ['HClO', bicarb],
            drivingForceZh: 'pKa1(H2CO3)=6.35 < pKa(HClO)=7.53 < pKa2(H2CO3)=10.33',
            ruleExplanationZh: '碳酸一级电离强于 HClO 但二级弱于 HClO，故 CO2 与次氯酸盐反应只生成 HCO3-（漂白粉生效原理）。',
            phenomenaZh: ['生成具有强氧化漂白性的弱酸 HClO'],
            activationEnergyKjMol: 12,
          };
        }

        const prods: string[] = [newSalt];
        if (conjEntry.volatileProduct) {
          prods.push(conjEntry.volatileProduct);
          if (rawWeakAcid === 'H2CO3' || rawWeakAcid === 'H2SO3') prods.push('H2O');
        } else if (rawWeakAcid === 'HCO3-' && pkaAcid < 6.35) {
          // If acid stronger than H2CO3 pKa1 too, decomposes all the way to CO2 + H2O!
          prods.push('CO2', 'H2O');
        } else {
          prods.push(rawWeakAcid);
        }

        // Handle Na2SiO3 + CO2 + H2O -> H2SiO3↓ + Na2CO3 (or NaHCO3)
        if (saltSide.anion === 'SiO3^2-' && hasCO2andH2O) {
          return {
            occurred: true,
            category: 'precipitation',
            categoryZh: '强酸制弱酸沉淀反应',
            reactantFormulas: [saltSide.formula, 'CO2', 'H2O'],
            productFormulas: ['H2SiO3', combineCationAnion(saltSide.cation, 'CO3^2-')],
            drivingForceZh: '碳酸强于硅酸且生成白色硅酸胶状沉淀 H2SiO3',
            ruleExplanationZh: 'pKa1(H2CO3) < pKa(H2SiO3)，H2CO3 夺取 SiO3^2- 质子化沉淀出难溶硅酸。',
            phenomenaZh: ['产生白色透明硅酸凝胶沉淀 H2SiO3'],
            activationEnergyKjMol: 15,
          };
        }

        return {
          occurred: true,
          category: 'acid_base',
          categoryZh: conjEntry.volatileProduct ? '强酸制弱酸 (气体逸出)' : '强酸制弱酸反应 (pKa 判据)',
          reactantFormulas: hasCO2andH2O ? [saltSide.formula, 'CO2', 'H2O'] : [acidSide.formula, saltSide.formula],
          productFormulas: prods,
          drivingForceZh: `ΔpKa = ${conjEntry.pka.toFixed(2)} - (${pkaAcid.toFixed(2)}) > 0${conjEntry.volatileProduct ? `，且 ${conjEntry.volatileProduct} 气体逸出` : ''}`,
          ruleExplanationZh: `${acidSide.formula} 酸性强于 ${rawWeakAcid}，质子转移生成 ${rawWeakAcid}${conjEntry.volatileProduct ? ` 并分解放出 ${conjEntry.volatileProduct} 气体` : ''}。`,
          phenomenaZh: [
            conjEntry.volatileProduct
              ? `产生大量气泡 (${conjEntry.volatileProduct})`
              : rawWeakAcid === 'H2SiO3'
              ? '生成白色胶状沉淀 H2SiO3'
              : `生成弱酸 ${rawWeakAcid}`,
          ],
          activationEnergyKjMol: 12,
        };
      }
    }
  }

  return null;
}

/**
 * Algorithmic Rule 6: Ionic Metathesis (Precipitation / Gas / Weak Electrolyte) & Complexation
 */
function tryMetathesisAndComplexRule(reactants: string[], condition: ReactionCondition): InorganicRuleProposal | null {
  if (reactants.length !== 2) return null;
  const clean = reactants.map(cleanFormula);
  const [spA, spB] = clean.map(parseSpeciesStructure);

  // Special complexation: Fe3+ / FeCl3 + KSCN / SCN- -> [Fe(SCN)]2+
  const set = new Set(clean);
  if (
    (spA.cation === 'Fe3+' || spB.cation === 'Fe3+') &&
    (spA.anion === 'SCN-' || spB.anion === 'SCN-' || set.has('KSCN') || set.has('SCN-'))
  ) {
    return {
      occurred: true,
      category: 'precipitation',
      categoryZh: '特征配位显色反应 (Fe3+ 检验)',
      reactantFormulas: ['Fe3+', 'SCN-'],
      productFormulas: ['[Fe(SCN)]2+'],
      drivingForceZh: 'SCN- 与 Fe3+ 形成稳定血红色配离子 [Fe(SCN)]2+',
      ruleExplanationZh: 'Fe3+ 提供空轨道接受 SCN- 孤对电子形成血红色配合物，可用于极高灵敏度检验 Fe3+。',
      phenomenaZh: ['溶液立即变为血红色'],
      preferIonic: true,
      activationEnergyKjMol: 10,
    };
  }

  // CuSO4 / Cu(OH)2 + excess NH3·H2O -> [Cu(NH3)4]2+
  if ((spA.cation === 'Cu2+' || set.has('Cu(OH)2')) && (set.has('NH3·H2O') || set.has('NH3')) && condition.excessReactantIndex === clean.indexOf(set.has('NH3') ? 'NH3' : 'NH3·H2O')) {
    return {
      occurred: true,
      category: 'precipitation',
      categoryZh: '配位溶解反应 (深蓝色铜氨配离子)',
      reactantFormulas: ['Cu2+', 'NH3'],
      productFormulas: ['[Cu(NH3)4]2+'],
      drivingForceZh: 'NH3 强配位能力与 Cu2+ 形成稳定正方形四氨合铜配离子',
      ruleExplanationZh: '过量氨分子取代水分子作为配体与 Cu2+ 形成深蓝色 [Cu(NH3)4]2+。',
      phenomenaZh: ['先产生的蓝色沉淀在过量氨水中溶解，形成深蓝色透明溶液'],
      preferIonic: true,
      activationEnergyKjMol: 15,
    };
  }

  // General ionic metathesis between two ionic salts/bases/acids
  if (!spA.cation || !spA.anion || !spB.cation || !spB.anion) return null;
  if (spA.cation === spB.cation || spA.anion === spB.anion) return null;

  const prod1 = combineCationAnion(spA.cation, spB.anion);
  const prod2 = combineCationAnion(spB.cation, spA.anion);

  // Double hydrolysis check: Al3+/Fe3+ + CO3^2- / HCO3- / S^2- / Al(OH)4-
  const isAlOrFe3 = (c: string) => c === 'Al3+' || c === 'Fe3+';
  const isHydrolysisAnion = (a: string) => a === 'CO3^2-' || a === 'HCO3-' || a === 'S^2-' || a === 'Al(OH)4-';
  if ((isAlOrFe3(spA.cation) && isHydrolysisAnion(spB.anion)) || (isAlOrFe3(spB.cation) && isHydrolysisAnion(spA.anion))) {
    const triCat = isAlOrFe3(spA.cation) ? spA.cation : spB.cation;
    const hydAn = triCat === spA.cation ? spB.anion : spA.anion;
    const specCat = triCat === spA.cation ? spB.cation : spA.cation;
    const specAn = triCat === spA.cation ? spA.anion : spB.anion;
    const hydBase = combineCationAnion(triCat, 'OH-');
    const specSalt = combineCationAnion(specCat, specAn);

    if (hydAn === 'Al(OH)4-' && triCat === 'Al3+') {
      return {
        occurred: true,
        category: 'precipitation',
        categoryZh: '双水解彻底沉淀反应',
        reactantFormulas: [spA.formula, spB.formula],
        productFormulas: ['Al(OH)3', specSalt],
        drivingForceZh: 'Al3+ 水解显酸性与 [Al(OH)4]- 水解显碱性相互促进彻底沉淀',
        ruleExplanationZh: 'Al3+ + 3[Al(OH)4]- = 4Al(OH)3↓，泡沫灭火器相关核心离子互补反应。',
        phenomenaZh: ['迅速生成大量白色胶状沉淀 Al(OH)3'],
        activationEnergyKjMol: 12,
      };
    }
    const gas = hydAn === 'S^2-' ? 'H2S' : 'CO2';
    return {
      occurred: true,
      category: 'precipitation',
      categoryZh: '互促双水解反应',
      reactantFormulas: [spA.formula, spB.formula, 'H2O'],
      productFormulas: [hydBase, gas, specSalt],
      drivingForceZh: `生成难溶氢氧化物 ${hydBase} 与逸出气体 ${gas}，双水解进行到底`,
      ruleExplanationZh: `${triCat} 水解产生的 H+ 结合 ${hydAn} 生成 ${gas} 逸出，同时促进氢氧化物 ${hydBase} 沉淀完全。`,
      phenomenaZh: [`产生${hydBase === 'Fe(OH)3' ? '红褐色' : '白色胶状'}沉淀 ${hydBase}，同时冒出大量气体 ${gas}`],
      activationEnergyKjMol: 14,
    };
  }

  // NH4+ + OH- (alkali) -> NH3·H2O or NH3↑ + H2O
  if ((spA.cation === 'NH4+' && spB.anion === 'OH-') || (spB.cation === 'NH4+' && spA.anion === 'OH-')) {
    const isHeat = condition.temperature === 'heat' || condition.temperature === 'high_temp';
    const otherCat = spA.cation === 'NH4+' ? spB.cation : spA.cation;
    const otherAn = spA.cation === 'NH4+' ? spA.anion : spB.anion;
    const salt = combineCationAnion(otherCat, otherAn);
    return {
      occurred: true,
      category: 'acid_base',
      categoryZh: isHeat ? '铵盐与碱共热制氨' : '弱碱生成反应',
      reactantFormulas: [spA.formula, spB.formula],
      productFormulas: isHeat ? [salt, 'NH3', 'H2O'] : [salt, 'NH3·H2O'],
      drivingForceZh: isHeat ? '加热使一水合氨彻底分解并释放 NH3 气体' : 'NH4+ 将质子转移给 OH- 生成弱电解质一水合氨',
      ruleExplanationZh: `NH4+ + OH- ${isHeat ? '—Δ→ NH3↑ + H2O' : '= NH3·H2O'}。`,
      phenomenaZh: [isHeat ? '产生有强烈刺激性气味的 NH3 气体（使湿润红色石蕊试纸变蓝）' : '产生氨气气味，生成弱碱性溶液'],
      activationEnergyKjMol: isHeat ? 25 : 10,
    };
  }

  // Check precipitation via SOLUBILITY_MATRIX
  const sol1 = checkSaltSolubility(spA.cation, spB.anion, prod1);
  const sol2 = checkSaltSolubility(spB.cation, spA.anion, prod2);

  const p1Precip = sol1.status === 'insoluble' || sol1.status === 'decomposes';
  const p2Precip = sol2.status === 'insoluble' || sol2.status === 'decomposes';
  const p1GasOrWeak = prod1 === 'H2O' || prod1 === 'H2CO3' || prod1 === 'H2SO3' || prod1 === 'CH3COOH' || prod1 === 'HClO';
  const p2GasOrWeak = prod2 === 'H2O' || prod2 === 'H2CO3' || prod2 === 'H2SO3' || prod2 === 'CH3COOH' || prod2 === 'HClO';

  if (!p1Precip && !p2Precip && !p1GasOrWeak && !p2GasOrWeak) {
    return {
      occurred: false,
      category: 'no_reaction',
      categoryZh: '离子共存，无复分解驱动力',
      reactantFormulas: clean,
      productFormulas: [],
      drivingForceZh: '交叉组合产物均易溶于水且均为强电解质，无沉淀、气体或弱电解质生成',
      ruleExplanationZh: `${clean[0]} 与 ${clean[1]} 在溶液中所有离子均能大量共存，不发生复分解反应。`,
      phenomenaZh: ['混合后无明显现象（无沉淀、无气泡、无变色）'],
    };
  }

  const finalProds: string[] = [];
  const phenomena: string[] = [];
  if (prod1 === 'AgOH') {
    finalProds.push('Ag2O', 'H2O');
    phenomena.push('生成棕褐色 Ag2O 沉淀');
  } else if (prod1 === 'H2CO3') {
    finalProds.push('H2O', 'CO2');
    phenomena.push('产生无色无味气泡 CO2');
  } else {
    finalProds.push(prod1);
    if (p1Precip) phenomena.push(`生成${sol1.appearanceZh} (${prod1})`);
  }

  if (prod2 === 'AgOH') {
    finalProds.push('Ag2O', 'H2O');
    phenomena.push('生成棕褐色 Ag2O 沉淀');
  } else if (prod2 === 'H2CO3') {
    finalProds.push('H2O', 'CO2');
    phenomena.push('产生无色无味气泡 CO2');
  } else {
    finalProds.push(prod2);
    if (p2Precip) phenomena.push(`生成${sol2.appearanceZh} (${prod2})`);
  }

  return {
    occurred: true,
    category: p1Precip || p2Precip ? 'precipitation' : 'acid_base',
    categoryZh: p1Precip || p2Precip ? '复分解沉淀反应' : '复分解生成弱电解质/气体',
    reactantFormulas: clean,
    productFormulas: Array.from(new Set(finalProds)),
    drivingForceZh: phenomena.join('；'),
    ruleExplanationZh: `溶液中阳离子与阴离子交叉配对后生成难溶/挥发性/弱电解质产物，促使离子浓度显著降低。`,
    phenomenaZh: phenomena,
    activationEnergyKjMol: 10,
  };
}

/**
 * Main Inorganic Rule-Based Deduction Entry Point
 */
export function deduceInorganicReaction(
  reactants: string[],
  condition: ReactionCondition
): InorganicRuleProposal {
  const clean = reactants.map(cleanFormula).filter(Boolean);

  // 1. Electrolysis
  const elec = tryElectrolysisRule(clean, condition);
  if (elec) return elec;

  // 2. Combustion / O2 Oxidation
  const comb = tryCombustionRule(clean, condition);
  if (comb) return comb;

  // 3. Single-reactant thermal/photolytic decomposition
  const decomp = tryDecompositionRule(clean, condition);
  if (decomp) return decomp;

  // 4. Redox E° & Passivation & Disproportionation
  const redox = tryRedoxRule(clean, condition);
  if (redox && (redox.occurred || redox.category === 'passivation' || redox.category === 'no_reaction')) {
    return redox;
  }

  // 5. Brønsted-Lowry Acid-Base pKa & Amphoteric
  const ab = tryAcidBaseAndAmphotericRule(clean, condition);
  if (ab) return ab;

  // 6. Ionic Metathesis & Complexation
  const meta = tryMetathesisAndComplexRule(clean, condition);
  if (meta) return meta;

  return {
    occurred: false,
    category: 'no_reaction',
    categoryZh: '未检测到自发反应驱动力',
    reactantFormulas: clean,
    productFormulas: [],
    drivingForceZh: '当前试剂与条件组合不满足沉淀、气体、弱电解质、酸碱质子转移或 ΔE° > 0 氧化还原驱动条件',
    ruleExplanationZh: '请尝试调整反应条件（如加热、通电、酸化/碱化或更换反应物组合）。',
    phenomenaZh: ['无明显化学变化'],
  };
}
