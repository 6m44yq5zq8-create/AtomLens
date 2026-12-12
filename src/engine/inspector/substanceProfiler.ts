import type { MolecularGraph } from '../graph/types';
import { getElementData } from '../data/elements';
import { ION_COLORS, PKA_TABLE, STRONG_ACIDS, STRONG_BASES, checkSaltSolubility, getInsolubleInfo } from '../data/thermodynamics';
import { decomposeIonicFormula } from '../graph/inorganicBuilder';

export interface SubstanceProfile {
  // Section 1: Microscopic & Basic
  formula: string;
  nameZh: string;
  iupacName: string;
  molarMass: number;
  vseprNotation: string;
  geometryNameZh: string;
  centralHybridization: string;
  bondAngleSummary: string;
  polarityZh: string;
  crystalTypeZh: string;
  intermolecularForcesZh: string[];
  bondCountsSummary: string;

  // Section 2: Physicochemical & Lab Features
  roomStateAndColorZh: string;
  solubilityZh: string;
  acidBaseAndRedoxZh: string;
  labPhenomenaAndTestsZh: string[];

  // Section 3: High School Exam Points
  examTipsZh: string[];
}

const CRYSTAL_TYPE_ZH: Record<MolecularGraph['crystalType'], string> = {
  molecular: '分子晶体',
  ionic: '离子晶体',
  covalent_network: '共价晶体（原称原子晶体）',
  metallic: '金属晶体',
  ion_aqueous: '水合离子（溶液态微粒）',
};

export function generateSubstanceProfile(graph: MolecularGraph): SubstanceProfile {
  const central = graph.atoms.find((a) => a.id === graph.centralAtomId);
  const centralHybridization =
    central && central.hybridization !== 'none'
      ? `${central.element}: ${central.hybridization} 杂化（孤对电子 ${central.lonePairs} 对）`
      : graph.crystalSpec
      ? graph.crystalSpec.crystalKey === 'diamond' || graph.crystalSpec.crystalKey === 'SiO2'
        ? 'sp3 杂化（正四面体网状）'
        : graph.crystalSpec.crystalKey === 'graphite'
        ? 'sp2 杂化 + 离域大 π 键'
        : '金属/离子无方向性配位'
      : '无中心杂化（单原子/双原子）';

  const bondAngleSummary =
    graph.bondAngles.length > 0
      ? Array.from(new Set(graph.bondAngles.slice(0, 4).map((a) => `${a.label} ≈ ${a.angleDeg}°`))).join('；')
      : graph.crystalSpec
      ? graph.crystalSpec.coordinationDescZh
      : '无键角（单原子或线性双原子）';

  const polarityZh =
    graph.crystalSpec
      ? '周期性晶格（整体电中性）'
      : graph.charge !== 0
      ? `带电微粒 (电荷 ${graph.charge > 0 ? `+${graph.charge}` : graph.charge})`
      : graph.isPolar
      ? `极性分子（偶极矩向量模长 |μ| = ${graph.dipoleMagnitude.toFixed(2)}）`
      : '非极性分子（空间对称，分子偶极矩矢量和为零）';

  const bondCountsSummary = graph.crystalSpec
    ? `晶胞参数 a=${graph.crystalSpec.aAngstrom} Å，Z=${graph.crystalSpec.formulaUnitsZ}`
    : `σ 键 ${graph.sigmaBondCount} 条 · π 键 ${graph.piBondCount} 条${
        graph.delocalizedSystems.length > 0 ? ` · ${graph.delocalizedSystems.join(', ')}` : ''
      }`;

  // Section 2: Physicochemical & Lab Features derived dynamically from composition, crystal, ions, and functional groups
  const f = graph.formula;
  const cCount = graph.composition['C'] ?? 0;
  const hCount = graph.composition['H'] ?? 0;

  let roomStateAndColorZh = '常温常压下为无色物质';
  if (graph.crystalSpec) {
    if (f === 'NaCl' || f === 'CsCl' || f === 'CaF2' || f === 'SiO2') roomStateAndColorZh = '常温下为白色/无色透明晶体，熔沸点高';
    else if (graph.crystalSpec.crystalKey === 'diamond') roomStateAndColorZh = '无色透明正八面体晶体，自然界硬度最大，熔点极高 (>3500 °C)';
    else if (graph.crystalSpec.crystalKey === 'graphite') roomStateAndColorZh = '深灰色有金属光泽的鳞片状固体，质软滑腻、能导电、熔点极高';
    else if (graph.crystalSpec.crystalKey === 'Cu') roomStateAndColorZh = '紫红色固体金属，具有优良导电性、导热性与延展性';
    else if (graph.crystalSpec.crystalKey === 'Fe') roomStateAndColorZh = '银白色固体金属，具有铁磁性与良好导电导热性';
    else if (graph.crystalSpec.crystalKey === 'CO2') roomStateAndColorZh = '白色雪花状分子晶体（干冰），常温常压下直接升华';
    else if (graph.crystalSpec.crystalKey === 'ice') roomStateAndColorZh = '无色透明氢键分子晶体，密度小于液态水 (0.917 g/cm³)';
  } else if (ION_COLORS[f]) {
    roomStateAndColorZh = `水溶液中呈${ION_COLORS[f].nameZh}`;
  } else if (getInsolubleInfo(f)) {
    const info = getInsolubleInfo(f)!;
    roomStateAndColorZh = `常温下为${info.colorZh}固体 / ${info.appearanceZh}`;
  } else if (graph.charge !== 0) {
    roomStateAndColorZh = '水合离子状态（常见为无色透明水溶液）';
  } else if (f === 'Cl2') roomStateAndColorZh = '黄绿色有刺激性气味的有毒气体，密度大于空气';
  else if (f === 'NO2') roomStateAndColorZh = '红棕色有刺激性气味的有毒气体（易二聚为无色 N2O4）';
  else if (f === 'Br2') roomStateAndColorZh = '深红棕色易挥发液体（唯一常温液态非金属单质）';
  else if (f === 'I2') roomStateAndColorZh = '紫黑色固体，易升华，蒸汽呈紫红色';
  else if (f === 'SO2' || f === 'NH3' || f === 'HCl' || f === 'CO2' || f === 'O2' || f === 'H2' || f === 'N2' || f === 'CH4' || f === 'CH2=CH2' || f === 'CH≡CH') {
    roomStateAndColorZh =
      f === 'SO2' || f === 'NH3' || f === 'HCl'
        ? '常温常压下为无色有刺激性气味气体'
        : '常温常压下为无色无味气体';
  } else if (f === 'SO3') roomStateAndColorZh = '标况下为无色晶体/易挥发液体（非气体！高频考点）';
  else if (f === 'Na2O2') roomStateAndColorZh = '淡黄色粉末状离子固体';
  else if (f === 'KMnO4') roomStateAndColorZh = '暗紫色针状固体，水溶液呈深紫红色';
  else if (f === 'K2Cr2O7') roomStateAndColorZh = '橙红色三斜晶体，水溶液呈橙红色';
  else if (graph.molarMass > 45 && graph.crystalType === 'molecular') {
    roomStateAndColorZh = cCount >= 5 || graph.functionalGroups.some((g) => g.type === 'alcohol' || g.type === 'carboxyl' || g.type === 'ester')
      ? '常温下多为无色透明液体（苯酚常温为无色晶体，暴露空气呈粉红）'
      : '常温下为无色气体或易挥发液体';
  }

  // Solubility
  let solubilityZh = '需结合分子极性与氢键分析溶解性';
  const dec = decomposeIonicFormula(f);
  if (dec.isIonic && dec.cation && dec.anion) {
    const sol = checkSaltSolubility(dec.cation.formula, dec.anion.formula, f);
    solubilityZh = `${sol.appearanceZh}（${sol.status === 'soluble' ? '强电解质，在水中完全电离' : '难溶/微溶电解质'}）`;
  } else if (graph.crystalType === 'covalent_network' || graph.crystalType === 'metallic') {
    solubilityZh = '不溶于水及常见有机溶剂（活泼碱金属直接与水反应）';
  } else if (graph.intermolecularForcesZh.some((s) => s.includes('氢键')) && cCount <= 3) {
    solubilityZh = '因可与水分子形成分子间氢键，极易溶于水或与水任意比例互溶';
  } else if (!graph.isPolar && graph.charge === 0) {
    solubilityZh = '非极性分子，难溶于水，易溶于四氯化碳/苯等非极性有机溶剂（相似相溶原理）';
  } else if (graph.functionalGroups.some((g) => g.type === 'ester' || g.type === 'haloalkane' || g.type === 'benzene')) {
    solubilityZh = '难溶于水（密度区分：烃、酯密度小于水；溴苯、四氯化碳、硝基苯密度大于水）';
  }

  // Acid-base & Redox character computed from oxidation states & pKa
  const acidRedoxParts: string[] = [];
  if (STRONG_ACIDS.has(f)) acidRedoxParts.push('强酸（完全电离）');
  else if (STRONG_BASES.has(f)) acidRedoxParts.push('强碱（完全电离）');
  else {
    const pka = PKA_TABLE.find((p) => p.acidFormula === f);
    if (pka) acidRedoxParts.push(`Brønsted 酸 (pKa = ${pka.pka})`);
  }

  // Oxidation state extremum diagnostic
  const nonHAtoms = graph.atoms.filter((a) => a.element !== 'H' && a.element !== 'O');
  const checkAtoms = nonHAtoms.length > 0 ? nonHAtoms : graph.atoms;
  for (const a of checkAtoms.slice(0, 2)) {
    const el = getElementData(a.element);
    if (el.commonOxidationStates.length >= 2) {
      const minOx = Math.min(...el.commonOxidationStates);
      const maxOx = Math.max(...el.commonOxidationStates);
      if (a.oxidationState >= maxOx) {
        acidRedoxParts.push(`${el.symbol} 处于最高价 (${a.oxidationState >= 0 ? `+${a.oxidationState}` : a.oxidationState})：只具有氧化性`);
      } else if (a.oxidationState <= minOx) {
        acidRedoxParts.push(`${el.symbol} 处于最低价 (${a.oxidationState})：只具有还原性`);
      } else {
        acidRedoxParts.push(`${el.symbol} 处于中间价态 (${a.oxidationState >= 0 ? `+${a.oxidationState}` : a.oxidationState})：既有氧化性又有还原性（可发生歧化或归中）`);
      }
      break;
    }
  }
  if (acidRedoxParts.length === 0) acidRedoxParts.push('常温下化学性质较稳定 / 中性分子');

  // Lab phenomena & tests
  const tests: string[] = [];
  for (const elSym of Object.keys(graph.composition)) {
    const el = getElementData(elSym);
    if (el.flameColor) {
      tests.push(`焰色试验：含 ${el.symbol} 元素在火焰中呈${el.flameColor.nameZh}`);
    }
  }
  if (graph.functionalGroups.some((g) => g.type === 'alkene' || g.type === 'alkyne')) {
    tests.push('特征检验：能使溴的四氯化碳溶液及酸性 KMnO4 溶液褪色（不饱和键加成/氧化）');
  }
  if (graph.functionalGroups.some((g) => g.type === 'aldehyde')) {
    tests.push('特征检验：水浴加热与银氨溶液生成银镜；与新制 Cu(OH)2 加热产生砖红色 Cu2O 沉淀');
  }
  if (graph.functionalGroups.some((g) => g.type === 'phenol')) {
    tests.push('特征显色：遇 FeCl3 溶液立即显紫色；与浓溴水立即产生白色 2,4,6-三溴苯酚沉淀');
  }
  if (graph.functionalGroups.some((g) => g.type === 'carboxyl')) {
    tests.push('特征检验：能使紫色石蕊变红，且与 NaHCO3 反应立即放出 CO2 气泡');
  }
  if (graph.functionalGroups.some((g) => g.type === 'alcohol')) {
    tests.push('特征反应：能与活泼金属 Na 缓慢反应放出 H2，但不与 NaOH/Na2CO3 反应');
  }
  if (f === 'SO2') tests.push('特征检验：能使品红溶液褪色，且加热后恢复原红色（区分于 Cl2 的永久漂白）');
  if (f === 'NH3') tests.push('特征检验：使湿润的红色石蕊试纸变蓝，遇浓盐酸蘸玻璃棒产生大量白烟');
  if (f === 'CO2') tests.push('特征检验：通入澄清石灰水变浑浊，继续通入过量后又变澄清');
  if (f === 'Fe3+' || f === 'FeCl3') tests.push('特征检验：滴加 KSCN 溶液立即变为血红色 ([Fe(SCN)]2+)');
  if (f === 'Cu2+' || f === 'CuSO4') tests.push('特征检验：加 NaOH 生成蓝色絮状 Cu(OH)2 沉淀；加过量氨水变为深蓝色铜氨溶液');
  if (tests.length === 0) tests.push('可通过电导率、pH 试纸或特征沉淀/气体反应进行定性定量鉴别');

  // Section 3: High School Gaokao Core Exam Traps & Tips
  const examTips: string[] = [];
  if (f === 'SO3' || f === 'H2O' || f === 'CCl4' || f === 'C6H6' || f === 'HF' || f === 'CH3CH2OH') {
    examTips.push(`阿伏加德罗常数状态陷阱：${f} 在标准状况 (0 °C, 101 kPa) 下不是气体，不可直接用 22.4 L/mol 计算物质的量！`);
  }
  if (graph.delocalizedSystems.length > 0) {
    examTips.push(`大 π 键考点：分子内存在离域大 π 键 (${graph.delocalizedSystems.join(', ')})，键长完全均等，介于单键与双键之间。`);
  }
  if (f === 'Na2O2') {
    examTips.push('电子转移陷阱：1 mol Na2O2 与 H2O 或 CO2 反应时转移电子数为 1 mol（而非 2 mol），阴离子 O2^2- 与阳离子 Na+ 个数比为 1:2！');
  }
  if (f === 'Cl2') {
    examTips.push('平衡移动与电子转移陷阱：Cl2 与 H2O 反应为可逆反应，不可按完全转化计算 HClO 分子数；除杂 HCl 用饱和食盐水，不能用 NaOH！');
  }
  if (graph.functionalGroups.some((g) => g.type === 'benzene')) {
    examTips.push('共面共线考点：苯环 12 个原子（6 C + 6 苯环直接相连原子）一定共平面，但单键可以旋转（如甲苯中最多 13 个原子共面）。');
  }
  if (graph.functionalGroups.some((g) => g.type === 'alkene')) {
    examTips.push('共面与顺反异构考点：C=C 双键不可自由旋转，与双键直接相连的 6 个原子共平面；若每个双键碳上连接两个不同基团则存在顺反异构。');
  }
  if (graph.functionalGroups.some((g) => g.type === 'alcohol')) {
    const alc = graph.functionalGroups.find((g) => g.type === 'alcohol')!;
    examTips.push(`结构与活性位点：该醇为 ${alc.degree}° 醇（α-H = ${alc.alphaHydrogens}，β-H = ${alc.betaHydrogens}），${
      (alc.alphaHydrogens ?? 0) === 0 ? '不能发生催化氧化' : '可被 Cu/O2 氧化为羰基'
    }，${(alc.betaHydrogens ?? 0) === 0 ? '不能发生消去反应！' : '满足 β-H 消去条件。'}`);
  }
  if (graph.crystalSpec) {
    examTips.push(`晶胞均摊法计算：顶点×1/8、面心×1/2、棱心×1/4、体心×1；晶胞密度计算公式 ρ = (Z·M) / (N_A · V_cell)。`);
  }
  if (cCount > 0 && hCount > 0 && graph.sigmaBondCount > 0) {
    examTips.push(`共价键计数考点：1 mol 该物质含 ${graph.sigmaBondCount} mol σ 键与 ${graph.piBondCount} mol π 键（所有单键均为 σ 键，双键含 1σ+1π，三键含 1σ+2π）。`);
  }
  if (examTips.length === 0) {
    examTips.push(`杂化与构型判定：中心原子价层电子对数 = σ 键数 + 孤对电子数，决定 VSEPR 构型 (${graph.vseprNotation}) 与分子极性。`);
  }

  return {
    formula: graph.displayFormula || graph.formula,
    nameZh: graph.nameZh,
    iupacName: graph.iupacName,
    molarMass: graph.molarMass,
    vseprNotation: graph.vseprNotation,
    geometryNameZh: graph.geometryNameZh,
    centralHybridization,
    bondAngleSummary,
    polarityZh,
    crystalTypeZh: CRYSTAL_TYPE_ZH[graph.crystalType],
    intermolecularForcesZh: graph.intermolecularForcesZh,
    bondCountsSummary,
    roomStateAndColorZh,
    solubilityZh,
    acidBaseAndRedoxZh: acidRedoxParts.join('；'),
    labPhenomenaAndTestsZh: tests,
    examTipsZh: examTips,
  };
}
