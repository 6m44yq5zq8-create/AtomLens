import type { FunctionalGroupMatch, MolecularGraph } from './types';
import { getElementData } from '../data/elements';
import { getAdjacency } from './electronicStructure';

const ZH_NUMBERS = ['', '甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
const ZH_COUNT = ['', '一', '二', '三', '四', '五', '六'];
const HALOGEN_ZH: Record<string, string> = { F: '氟', Cl: '氯', Br: '溴', I: '碘' };

export function formatChargeSuffix(charge: number): string {
  if (charge === 0) return '';
  if (charge === 1) return '+';
  if (charge === -1) return '-';
  return charge > 0 ? `^${charge}+` : `^${Math.abs(charge)}-`;
}

export function formatMolecularFormula(composition: Record<string, number>, charge: number): string {
  const keys = Object.keys(composition).filter((k) => composition[k] > 0);
  if (keys.length === 0) return '';

  let ordered: string[];
  if (keys.includes('C')) {
    // Hill system for organics / carbon compounds
    ordered = ['C'];
    if (keys.includes('H')) ordered.push('H');
    ordered.push(...keys.filter((k) => k !== 'C' && k !== 'H').sort());
  } else {
    // Inorganic ordering: positive/less EN first, except H acids start with H
    ordered = [...keys].sort((a, b) => {
      if (a === 'H' && !keys.includes('O')) return -1;
      if (b === 'H' && !keys.includes('O')) return 1;
      return getElementData(a).electronegativity - getElementData(b).electronegativity;
    });
  }
  const base = ordered
    .map((el) => (composition[el] === 1 ? el : `${el}${composition[el]}`))
    .join('');
  return base + formatChargeSuffix(charge);
}

function findLongestCarbonChain(
  graph: MolecularGraph,
  priorityCarbonIds: Set<string>,
  requiredBondCarbons: Set<string>
): string[] {
  const adj = getAdjacency(graph);
  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]));
  const carbons = graph.atoms.filter((a) => a.element === 'C' && !a.isAromatic);
  if (carbons.length === 0) return [];

  let bestChain: string[] = [];
  let bestScore = -1;

  function dfs(curr: string, visited: Set<string>, chain: string[]) {
    let score = chain.length * 10;
    for (const id of chain) {
      if (priorityCarbonIds.has(id)) score += 100;
      if (requiredBondCarbons.has(id)) score += 40;
    }
    // Prefer endpoints near priority carbons having lower index
    const prioIdx = chain.findIndex((id) => priorityCarbonIds.has(id));
    if (prioIdx >= 0) score += (chain.length - prioIdx) * 0.5;

    if (score > bestScore) {
      bestScore = score;
      bestChain = [...chain];
    }

    for (const { neighborId } of adj.get(curr) ?? []) {
      const nbr = atomMap.get(neighborId);
      if (!nbr || nbr.element !== 'C' || nbr.isAromatic || visited.has(neighborId)) continue;
      visited.add(neighborId);
      chain.push(neighborId);
      dfs(neighborId, visited, chain);
      chain.pop();
      visited.delete(neighborId);
    }
  }

  for (const c of carbons) {
    const cNbrs = (adj.get(c.id) ?? []).filter((n) => atomMap.get(n.neighborId)?.element === 'C' && !atomMap.get(n.neighborId)?.isAromatic);
    if (cNbrs.length <= 1) {
      const visited = new Set([c.id]);
      dfs(c.id, visited, [c.id]);
    }
  }

  if (bestChain.length === 0 && carbons.length > 0) {
    // Cyclic non-aromatic fallback
    return carbons.map((c) => c.id);
  }
  return bestChain;
}

function generateOrganicName(graph: MolecularGraph, groups: FunctionalGroupMatch[]): { nameZh: string; iupacName: string } {
  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]));
  const adj = getAdjacency(graph);
  const cCount = graph.composition['C'] ?? 0;

  // Check special benzene / aromatic compounds
  const benzene = groups.find((g) => g.type === 'benzene');
  if (benzene) {
    const ringSet = new Set(benzene.atomIds);
    const hasPhenol = groups.some((g) => g.type === 'phenol');
    const hasCarboxyl = groups.some((g) => g.type === 'carboxyl');
    const hasAldehyde = groups.some((g) => g.type === 'aldehyde');
    const hasNitro = groups.filter((g) => g.type === 'nitro');
    const halides = graph.atoms.filter((a) => ['F', 'Cl', 'Br', 'I'].includes(a.element));
    const exocyclicCarbons = graph.atoms.filter((a) => a.element === 'C' && !ringSet.has(a.id));

    if (hasCarboxyl && exocyclicCarbons.length === 1) return { nameZh: '苯甲酸', iupacName: 'Benzoic acid' };
    if (hasAldehyde && exocyclicCarbons.length === 1) return { nameZh: '苯甲醛', iupacName: 'Benzaldehyde' };
    if (hasPhenol) {
      if (halides.length === 3 && halides[0].element === 'Br') return { nameZh: '2,4,6-三溴苯酚', iupacName: '2,4,6-Tribromophenol' };
      if (hasNitro.length === 3) return { nameZh: '2,4,6-三硝基苯酚 (苦味酸)', iupacName: '2,4,6-Trinitrophenol' };
      return { nameZh: '苯酚', iupacName: 'Phenol' };
    }
    if (hasNitro.length === 1 && exocyclicCarbons.length === 0) return { nameZh: '硝基苯', iupacName: 'Nitrobenzene' };
    if (hasNitro.length === 3 && exocyclicCarbons.length === 1) return { nameZh: '2,4,6-三硝基甲苯 (TNT)', iupacName: '2,4,6-Trinitrotoluene' };
    if (halides.length === 1 && exocyclicCarbons.length === 0) {
      return { nameZh: `${HALOGEN_ZH[halides[0].element]}苯`, iupacName: `${halides[0].element}-Benzene` };
    }
    if (exocyclicCarbons.length === 1) return { nameZh: '甲苯', iupacName: 'Toluene' };
    if (exocyclicCarbons.length === 2) {
      const hasDouble = groups.some((g) => g.type === 'alkene');
      if (hasDouble) return { nameZh: '苯乙烯', iupacName: 'Styrene' };
      return { nameZh: '乙苯 / 二甲苯', iupacName: 'Ethylbenzene / Xylene' };
    }
    if (exocyclicCarbons.length === 0 && halides.length === 0 && hasNitro.length === 0) {
      return { nameZh: '苯', iupacName: 'Benzene' };
    }
  }

  // Ester naming: R1-COO-R2 => 某酸某酯
  const ester = groups.find((g) => g.type === 'ester');
  if (ester) {
    const acylC = ester.atomIds[0];
    const alkoxyC = ester.atomIds[3];
    // BFS on acyl side (excluding alkoxy O) and alkoxy side
    const esterBridgeO = ester.atomIds[2];
    const countSide = (startId: string): number => {
      const visited = new Set([startId, esterBridgeO]);
      const q = [startId];
      let cnt = 0;
      while (q.length > 0) {
        const cur = q.shift()!;
        if (atomMap.get(cur)?.element === 'C') cnt++;
        for (const n of adj.get(cur) ?? []) {
          if (!visited.has(n.neighborId) && atomMap.get(n.neighborId)?.element === 'C') {
            visited.add(n.neighborId);
            q.push(n.neighborId);
          }
        }
      }
      return cnt;
    };
    const acidLen = countSide(acylC);
    const alcLen = countSide(alkoxyC);
    const acidName = `${ZH_NUMBERS[acidLen] || `${acidLen}碳`}酸`;
    const alcName = `${ZH_NUMBERS[alcLen] || `${alcLen}碳`}酯`;
    return { nameZh: `${acidName}${alcName}`, iupacName: `Alkyl alkanoate (C${acidLen}-COO-C${alcLen})` };
  }

  // Priority carbons for main chain numbering
  const carboxyl = groups.filter((g) => g.type === 'carboxyl');
  const aldehyde = groups.filter((g) => g.type === 'aldehyde');
  const ketone = groups.filter((g) => g.type === 'ketone');
  const alcohol = groups.filter((g) => g.type === 'alcohol');
  const amine = groups.filter((g) => g.type === 'amine');
  const alkenes = groups.filter((g) => g.type === 'alkene');
  const alkynes = groups.filter((g) => g.type === 'alkyne');
  const halo = groups.filter((g) => g.type === 'haloalkane');

  const prioIds = new Set<string>();
  const bondCarbons = new Set<string>();
  for (const g of [...carboxyl, ...aldehyde, ...ketone, ...alcohol]) prioIds.add(g.keyAtomId);
  for (const g of [...alkenes, ...alkynes]) {
    g.atomIds.forEach((id) => bondCarbons.add(id));
  }

  let chain = findLongestCarbonChain(graph, prioIds, bondCarbons);
  if (chain.length === 0) return { nameZh: '有机物', iupacName: 'Organic compound' };

  // Orient chain so highest-priority functional group gets lowest locant
  const targetPrio = carboxyl[0] ?? aldehyde[0] ?? ketone[0] ?? alcohol[0] ?? alkenes[0] ?? alkynes[0] ?? halo[0];
  if (targetPrio) {
    const idxForward = chain.findIndex((id) => targetPrio.atomIds.includes(id));
    const idxReverse = [...chain].reverse().findIndex((id) => targetPrio.atomIds.includes(id));
    if (idxReverse >= 0 && (idxForward < 0 || idxReverse < idxForward)) {
      chain = [...chain].reverse();
    }
  }

  const chainSet = new Set(chain);
  const stem = ZH_NUMBERS[chain.length] ?? `${chain.length}碳`;

  // Collect substituent prefixes (methyl, ethyl, halo, amino)
  const prefixes: string[] = [];
  for (let i = 0; i < chain.length; i++) {
    const cid = chain[i];
    const loc = i + 1;
    for (const { neighborId } of adj.get(cid) ?? []) {
      const nbr = atomMap.get(neighborId)!;
      if (nbr.element === 'C' && !chainSet.has(neighborId)) {
        // Count substituent size
        const subVisited = new Set([cid, neighborId]);
        const q = [neighborId];
        let subLen = 0;
        while (q.length > 0) {
          const cur = q.shift()!;
          if (atomMap.get(cur)?.element === 'C') subLen++;
          for (const n of adj.get(cur) ?? []) {
            if (!subVisited.has(n.neighborId) && atomMap.get(n.neighborId)?.element === 'C') {
              subVisited.add(n.neighborId);
              q.push(n.neighborId);
            }
          }
        }
        prefixes.push(`${loc}-${ZH_NUMBERS[subLen] || `${subLen}碳`}基`);
      } else if (HALOGEN_ZH[nbr.element]) {
        prefixes.push(`${loc}-${HALOGEN_ZH[nbr.element]}`);
      } else if (nbr.element === 'N' && amine.some((am) => am.keyAtomId === nbr.id)) {
        prefixes.push(`${loc}-氨基`);
      }
    }
  }

  // Group identical substituent names when simple
  let prefixStr = prefixes.join('');
  if (prefixes.length > 1 && new Set(prefixes.map((p) => p.split('-')[1])).size === 1) {
    const typeName = prefixes[0].split('-')[1];
    const locs = prefixes.map((p) => p.split('-')[0]).join(',');
    const countZh = ZH_COUNT[prefixes.length] ?? `${prefixes.length}`;
    if (chain.length <= 2) {
      prefixStr = `${countZh}${typeName}`;
    } else {
      prefixStr = `${locs}-${countZh}${typeName}`;
    }
  } else if (chain.length <= 2 && prefixes.length === 1) {
    prefixStr = prefixes[0].split('-')[1];
  }

  // Determine main suffix
  let baseName = `${stem}烷`;
  if (alkenes.length === 1) {
    const idx = chain.findIndex((id) => alkenes[0].atomIds.includes(id)) + 1;
    if (alkenes.length === 1 && chain.length <= 3 && carboxyl.length === 0 && alcohol.length === 0) {
      baseName = `${stem}烯`;
    } else if (chain.length >= 4 && carboxyl.length === 0 && alcohol.length === 0) {
      baseName = `${idx}-${stem}烯`;
    } else {
      baseName = `${stem}烯`;
    }
  } else if (alkenes.length >= 2) {
    const locs: number[] = [];
    for (let i = 0; i < chain.length - 1; i++) {
      const hasDouble = (adj.get(chain[i]) ?? []).some(
        (n) => n.neighborId === chain[i + 1] && n.bond.order === 2
      );
      if (hasDouble) locs.push(i + 1);
    }
    baseName = `${locs.join(',')}-${stem}${ZH_COUNT[alkenes.length] || ''}烯`;
  } else if (alkynes.length === 1) {
    const idx = chain.findIndex((id) => alkynes[0].atomIds.includes(id)) + 1;
    baseName = chain.length <= 3 ? `${stem}炔` : `${idx}-${stem}炔`;
  }

  if (carboxyl.length === 1) {
    baseName = alkenes.length > 0 ? `${baseName}酸` : `${stem}酸`;
  } else if (carboxyl.length === 2) {
    baseName = `${stem}二酸`;
  } else if (aldehyde.length === 1) {
    baseName = `${stem}醛`;
  } else if (ketone.length === 1) {
    const idx = chain.indexOf(ketone[0].keyAtomId) + 1;
    baseName = chain.length <= 4 ? `${stem}酮` : `${idx}-${stem}酮`;
  } else if (alcohol.length === 1) {
    const idx = chain.indexOf(alcohol[0].keyAtomId) + 1;
    if (chain.length <= 2) baseName = `${stem}醇`;
    else baseName = `${idx}-${stem}醇`;
  } else if (alcohol.length > 1) {
    const locs = alcohol.map((a) => chain.indexOf(a.keyAtomId) + 1).sort((a, b) => a - b);
    baseName = `${locs.join(',')}-${stem}${ZH_COUNT[alcohol.length] || ''}醇`;
  } else if (halo.length >= 1 && alkenes.length === 0 && alkynes.length === 0 && prefixes.length > 0) {
    // For CH3CH2Br -> 溴乙烷
    baseName = `${stem}烷`;
  }

  const fullZh = `${prefixStr}${baseName}`;
  return {
    nameZh: fullZh || `${cCount}碳化合物`,
    iupacName: `${fullZh} (${graph.formula})`,
  };
}

const INORGANIC_COMMON_NAMES: Record<string, string> = {
  H2O: '水',
  CO2: '二氧化碳',
  CO: '一氧化碳',
  NH3: '氨气',
  SO2: '二氧化硫',
  SO3: '三氧化硫',
  NO: '一氧化氮',
  NO2: '二氧化氮',
  N2O4: '四氧化二氮',
  O2: '氧气',
  O3: '臭氧',
  H2: '氢气',
  N2: '氮气',
  Cl2: '氯气',
  Br2: '液溴',
  I2: '碘单质',
  F2: '氟气',
  H2O2: '过氧化氢',
  HCl: '氯化氢 / 盐酸',
  HBr: '溴化氢',
  HI: '碘化氢',
  HF: '氟化氢',
  H2S: '硫化氢',
  HClO: '次氯酸',
  H2SO4: '硫酸',
  H2SO3: '亚硫酸',
  HNO3: '硝酸',
  H2CO3: '碳酸',
  H3PO4: '磷酸',
  H2SiO3: '硅酸',
  NaOH: '氢氧化钠',
  KOH: '氢氧化钾',
  'Ca(OH)2': '氢氧化钙',
  'Ba(OH)2': '氢氧化钡',
  'Cu(OH)2': '氢氧化铜',
  'Fe(OH)2': '氢氧化亚铁',
  'Fe(OH)3': '氢氧化铁',
  'Al(OH)3': '氢氧化铝',
  'Mg(OH)2': '氢氧化镁',
  'Zn(OH)2': '氢氧化锌',
  'NH3·H2O': '一水合氨',
  Na2O: '氧化钠',
  Na2O2: '过氧化钠',
  CaO: '氧化钙',
  CuO: '氧化铜',
  Cu2O: '氧化亚铜',
  FeO: '氧化亚铁',
  Fe2O3: '氧化铁',
  Fe3O4: '四氧化三铁',
  Al2O3: '氧化铝',
  SiO2: '二氧化硅',
  MnO2: '二氧化锰',
  NaCl: '氯化钠',
  KCl: '氯化钾',
  NH4Cl: '氯化铵',
  CaCl2: '氯化钙',
  BaCl2: '氯化钡',
  MgCl2: '氯化镁',
  AlCl3: '氯化铝',
  FeCl2: '氯化亚铁',
  FeCl3: '氯化铁',
  CuCl2: '氯化铜',
  ZnCl2: '氯化锌',
  AgCl: '氯化银',
  AgBr: '溴化银',
  AgI: '碘化银',
  NaBr: '溴化钠',
  KI: '碘化钾',
  Na2SO4: '硫酸钠',
  K2SO4: '硫酸钾',
  CuSO4: '硫酸铜',
  FeSO4: '硫酸亚铁',
  'Fe2(SO4)3': '硫酸铁',
  'Al2(SO4)3': '硫酸铝',
  BaSO4: '硫酸钡',
  CaSO4: '硫酸钙',
  '(NH4)2SO4': '硫酸铵',
  Na2CO3: '碳酸钠',
  NaHCO3: '碳酸氢钠',
  CaCO3: '碳酸钙',
  BaCO3: '碳酸钡',
  K2CO3: '碳酸钾',
  NH4HCO3: '碳酸氢铵',
  Na2SO3: '亚硫酸钠',
  NaHSO3: '亚硫酸氢钠',
  KNO3: '硝酸钾',
  NaNO3: '硝酸钠',
  AgNO3: '硝酸银',
  'Cu(NO3)2': '硝酸铜',
  'Fe(NO3)3': '硝酸铁',
  KMnO4: '高锰酸钾',
  K2MnO4: '锰酸钾',
  K2Cr2O7: '重铬酸钾',
  K2CrO4: '铬酸钾',
  KClO3: '氯酸钾',
  NaClO: '次氯酸钠',
  'Ca(ClO)2': '次氯酸钙',
  Na2SiO3: '硅酸钠',
  NaAlO2: '偏铝酸钠',
  'Na[Al(OH)4]': '四羟基合铝酸钠',
  'NH4+': '铵根离子',
  'H3O+': '水合氢离子',
  'OH-': '氢氧根离子',
  'CO3^2-': '碳酸根离子',
  'HCO3-': '碳酸氢根离子',
  'SO4^2-': '硫酸根离子',
  'SO3^2-': '亚硫酸根离子',
  'NO3-': '硝酸根离子',
  'MnO4-': '高锰酸根离子',
  'Cr2O7^2-': '重铬酸根离子',
  'CrO4^2-': '铬酸根离子',
  'ClO-': '次氯酸根离子',
  'ClO3-': '氯酸根离子',
  'ClO4-': '高氯酸根离子',
  'PO4^3-': '磷酸根离子',
  'Al(OH)4-': '四羟基合铝酸根离子',
  '[Cu(NH3)4]2+': '四氨合铜配离子',
  '[Ag(NH3)2]+': '二氨合银配离子',
  '[Fe(SCN)]2+': '硫氰合铁配离子',
  KSCN: '硫氰化钾',
  'SCN-': '硫氰酸根离子',
  BF3: '三氟化硼',
  BeCl2: '氯化铍',
  PCl3: '三氯化磷',
  PCl5: '五氯化磷',
  SF6: '六氟化硫',
  SiF4: '四氟化硅',
  FeS: '硫化亚铁',
  FeS2: '二硫化亚铁 (黄铁矿)',
  CuS: '硫化铜',
};

export function generateSubstanceName(
  graph: MolecularGraph,
  groups: FunctionalGroupMatch[]
): { nameZh: string; iupacName: string } {
  if (graph.crystalSpec) {
    const base = graph.crystalSpec.crystalKey;
    return {
      nameZh: `${base} 晶体 (${graph.crystalSpec.latticeSystemZh})`,
      iupacName: `${base} (${graph.crystalSpec.crystalType})`,
    };
  }
  const rawClean = graph.rawInput.trim();
  if (INORGANIC_COMMON_NAMES[rawClean]) {
    return { nameZh: INORGANIC_COMMON_NAMES[rawClean], iupacName: rawClean };
  }
  if (INORGANIC_COMMON_NAMES[graph.formula]) {
    return { nameZh: INORGANIC_COMMON_NAMES[graph.formula], iupacName: graph.formula };
  }

  // Organic naming via chain & functional group algorithm
  if (graph.composition['C'] && graph.composition['C'] > 0 && !graph.isSaltOrIonic && graph.charge === 0 && !['CO2', 'CO', 'H2CO3', 'CS2', 'CCl4', 'CHCl3', 'SiC'].includes(graph.formula)) {
    if (graph.formula === 'CH4') return { nameZh: '甲烷', iupacName: 'Methane' };
    return generateOrganicName(graph, groups);
  }

  // Monoatomic species
  if (graph.atoms.length === 1) {
    const el = getElementData(graph.atoms[0].element);
    if (graph.charge === 0) return { nameZh: `${el.nameZh}单质`, iupacName: el.nameEn };
    if (graph.charge > 0) {
      const valenceTag = el.commonOxidationStates.length > 2 && graph.charge === 2 && el.symbol === 'Fe'
        ? '亚铁离子'
        : el.symbol === 'Cu' && graph.charge === 1
        ? '亚铜离子'
        : `${el.nameZh}离子`;
      return { nameZh: valenceTag, iupacName: `${el.nameEn}(${graph.charge}+)` };
    }
    return { nameZh: `${el.nameZh}阴离子`, iupacName: `${el.nameEn}(${graph.charge})` };
  }

  // Fallback synthesis from composition
  if (graph.ionicCation && graph.ionicAnion) {
    const catName = INORGANIC_COMMON_NAMES[graph.ionicCation.formula] ?? graph.ionicCation.formula;
    const anName = INORGANIC_COMMON_NAMES[graph.ionicAnion.formula] ?? graph.ionicAnion.formula;
    return { nameZh: `${catName}·${anName}`, iupacName: graph.formula };
  }

  return { nameZh: graph.displayFormula || graph.formula, iupacName: graph.formula };
}
