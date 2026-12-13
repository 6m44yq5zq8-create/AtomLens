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
  covalent_network: '共价晶体',
  metallic: '金属晶体',
  ion_aqueous: '水合离子',
};

export function generateSubstanceProfile(graph: MolecularGraph): SubstanceProfile {
  const central = graph.atoms.find((a) => a.id === graph.centralAtomId);
  const centralHybridization =
    central && central.hybridization !== 'none'
      ? `${central.element}: ${central.hybridization}${central.lonePairs > 0 ? `（孤对电子 ${central.lonePairs} 对）` : ''}`
      : graph.crystalSpec
      ? graph.crystalSpec.crystalKey === 'diamond' || graph.crystalSpec.crystalKey === 'SiO2'
        ? 'sp3'
        : graph.crystalSpec.crystalKey === 'graphite'
        ? 'sp2 + 大 π 键'
        : '—'
      : '—';

  const bondAngleSummary =
    graph.bondAngles.length > 0
      ? Array.from(new Set(graph.bondAngles.slice(0, 4).map((a) => `${a.label} = ${a.angleDeg}°`))).join('；')
      : graph.crystalSpec
      ? graph.crystalSpec.coordinationDescZh
      : '—';

  const polarityZh =
    graph.crystalSpec
      ? '晶体（电中性）'
      : graph.charge !== 0
      ? `带电微粒（${graph.charge > 0 ? `+${graph.charge}` : graph.charge}）`
      : graph.isPolar
      ? `极性（|μ| = ${graph.dipoleMagnitude.toFixed(2)}）`
      : '非极性';

  const bondCountsSummary = graph.crystalSpec
    ? `a = ${graph.crystalSpec.aAngstrom} Å，Z = ${graph.crystalSpec.formulaUnitsZ}`
    : `σ 键 ${graph.sigmaBondCount} · π 键 ${graph.piBondCount}${
        graph.delocalizedSystems.length > 0 ? ` · ${graph.delocalizedSystems.join(', ')}` : ''
      }`;

  // Section 2: Physicochemical & Lab Features derived dynamically
  const f = graph.formula;
  const cCount = graph.composition['C'] ?? 0;
  const hCount = graph.composition['H'] ?? 0;

  let roomStateAndColorZh = '无色物质';
  if (graph.crystalSpec) {
    if (f === 'NaCl' || f === 'CsCl' || f === 'CaF2' || f === 'SiO2') roomStateAndColorZh = '白色/无色晶体，熔沸点高';
    else if (graph.crystalSpec.crystalKey === 'diamond') roomStateAndColorZh = '无色透明正八面体晶体，硬度极高，熔点 >3500 °C';
    else if (graph.crystalSpec.crystalKey === 'graphite') roomStateAndColorZh = '深灰色鳞片状固体，质软、能导电、熔点高';
    else if (graph.crystalSpec.crystalKey === 'Cu') roomStateAndColorZh = '紫红色固体金属，导电导热及延展性良好';
    else if (graph.crystalSpec.crystalKey === 'Fe') roomStateAndColorZh = '银白色固体金属，具铁磁性';
    else if (graph.crystalSpec.crystalKey === 'Mg') roomStateAndColorZh = '银白色轻金属，熔点较低';
    else if (graph.crystalSpec.crystalKey === 'CO2') roomStateAndColorZh = '白色分子晶体，常压下直接升华';
    else if (graph.crystalSpec.crystalKey === 'ice') roomStateAndColorZh = '无色晶体，密度小于液态水（0.917 g/cm³）';
  } else if (ION_COLORS[f]) {
    roomStateAndColorZh = `水溶液中呈${ION_COLORS[f].nameZh}`;
  } else if (getInsolubleInfo(f)) {
    const info = getInsolubleInfo(f)!;
    roomStateAndColorZh = `${info.colorZh}固体 / ${info.appearanceZh}`;
  } else if (graph.charge !== 0) {
    roomStateAndColorZh = '水合离子（通常为无色溶液）';
  } else if (f === 'Cl2') roomStateAndColorZh = '黄绿色有刺激性气味有毒气体，密度大于空气';
  else if (f === 'NO2') roomStateAndColorZh = '红棕色有刺激性气味气体（易部分二聚为 N2O4）';
  else if (f === 'Br2') roomStateAndColorZh = '深红棕色易挥发液体';
  else if (f === 'I2') roomStateAndColorZh = '紫黑色固体，易升华，蒸气呈紫红色';
  else if (f === 'SO2' || f === 'NH3' || f === 'HCl' || f === 'CO2' || f === 'O2' || f === 'H2' || f === 'N2' || f === 'CH4' || f === 'CH2=CH2' || f === 'CH≡CH') {
    roomStateAndColorZh =
      f === 'SO2' || f === 'NH3' || f === 'HCl'
        ? '无色有刺激性气味气体'
        : '无色无味气体';
  } else if (f === 'SO3') roomStateAndColorZh = '标况下为无色晶体/易挥发液体';
  else if (f === 'Na2O2') roomStateAndColorZh = '淡黄色粉末固体';
  else if (f === 'KMnO4') roomStateAndColorZh = '暗紫色固体，水溶液呈紫红色';
  else if (f === 'K2Cr2O7') roomStateAndColorZh = '橙红色晶体，水溶液呈橙红色';
  else if (graph.functionalGroups.some((g) => g.type === 'phenol')) {
    roomStateAndColorZh = '无色晶体，暴露在空气中易被氧化为粉红色';
  } else if (graph.molarMass > 45 && graph.crystalType === 'molecular') {
    roomStateAndColorZh = cCount >= 5 || graph.functionalGroups.some((g) => g.type === 'alcohol' || g.type === 'carboxyl' || g.type === 'ester')
      ? '常温下为无色液体'
      : '常温下为无色气体或易挥发液体';
  }

  // Solubility
  let solubilityZh = '随分子极性与氢键而定';
  const dec = decomposeIonicFormula(f);
  if (dec.isIonic && dec.cation && dec.anion) {
    const sol = checkSaltSolubility(dec.cation.formula, dec.anion.formula, f);
    solubilityZh = `${sol.appearanceZh}（${sol.status === 'soluble' ? '强电解质，水中完全电离' : '难溶/微溶电解质'}）`;
  } else if (graph.crystalType === 'covalent_network' || graph.crystalType === 'metallic') {
    solubilityZh = '不溶于水及常见有机溶剂（活泼金属可与水反应）';
  } else if (graph.intermolecularForcesZh.some((s) => s.includes('氢键')) && cCount <= 3) {
    solubilityZh = '可与水形成分子间氢键，易溶或与水互溶';
  } else if (!graph.isPolar && graph.charge === 0) {
    solubilityZh = '非极性分子，难溶于水，易溶于四氯化碳/苯等非极性溶剂';
  } else if (graph.functionalGroups.some((g) => g.type === 'ester' || g.type === 'haloalkane' || g.type === 'benzene')) {
    solubilityZh = '难溶于水（烃与酯密度小于水；溴苯、四氯化碳、硝基苯大于水）';
  }

  // Acid-base & Redox character computed from oxidation states & pKa
  const acidRedoxParts: string[] = [];
  if (STRONG_ACIDS.has(f)) acidRedoxParts.push('强酸');
  else if (STRONG_BASES.has(f)) acidRedoxParts.push('强碱');
  else {
    const pka = PKA_TABLE.find((p) => p.acidFormula === f);
    if (pka) acidRedoxParts.push(`酸 (pKa = ${pka.pka})`);
  }

  // Oxidation state extremum diagnostic
  const nonHAtoms = graph.atoms.filter((a) => a.element !== 'H' && a.element !== 'O');
  const checkAtoms = nonHAtoms.length > 0 ? nonHAtoms : graph.atoms;
  for (const a of checkAtoms.slice(0, 2)) {
    const el = getElementData(a.element);
    if (el.commonOxidationStates.length >= 2) {
      const minOx = Math.min(...el.commonOxidationStates);
      const maxOx = Math.max(...el.commonOxidationStates);
      const oxLabel = a.oxidationState >= 0 ? `+${a.oxidationState}` : String(a.oxidationState);
      if (a.oxidationState >= maxOx) {
        acidRedoxParts.push(`${el.symbol}(${oxLabel}) 最高价，呈氧化性`);
      } else if (a.oxidationState <= minOx) {
        acidRedoxParts.push(`${el.symbol}(${oxLabel}) 最低价，呈还原性`);
      } else {
        acidRedoxParts.push(`${el.symbol}(${oxLabel}) 中间价态，兼有氧化性与还原性`);
      }
      break;
    }
  }
  if (acidRedoxParts.length === 0) acidRedoxParts.push('常温下较稳定');

  // Lab phenomena & tests (only concrete diagnostic features, no filler)
  const tests: string[] = [];
  for (const elSym of Object.keys(graph.composition)) {
    const el = getElementData(elSym);
    if (el.flameColor) {
      tests.push(`焰色试验：${el.symbol} 呈${el.flameColor.nameZh}`);
    }
  }
  if (graph.functionalGroups.some((g) => g.type === 'alkene' || g.type === 'alkyne')) {
    tests.push('可使溴的四氯化碳溶液及酸性 KMnO4 溶液褪色');
  }
  if (graph.functionalGroups.some((g) => g.type === 'aldehyde')) {
    tests.push('水浴加热与银氨溶液生成银镜；与新制 Cu(OH)2 加热产生砖红色 Cu2O 沉淀');
  }
  if (graph.functionalGroups.some((g) => g.type === 'phenol')) {
    tests.push('遇 FeCl3 溶液显紫色；与浓溴水生成白色三溴苯酚沉淀');
  }
  if (graph.functionalGroups.some((g) => g.type === 'carboxyl')) {
    tests.push('使紫色石蕊变红；与 NaHCO3 反应放出 CO2 气泡');
  }
  if (graph.functionalGroups.some((g) => g.type === 'alcohol')) {
    tests.push('与 Na 反应放出 H2，不与 NaOH/Na2CO3 反应');
  }
  if (f === 'SO2') tests.push('使品红溶液褪色，加热恢复原红色');
  if (f === 'NH3') tests.push('使湿润红色石蕊试纸变蓝，遇浓盐酸产生白烟');
  if (f === 'CO2') tests.push('通入澄清石灰水先变浑浊，过量后变澄清');
  if (f === 'Fe3+' || f === 'FeCl3') tests.push('滴加 KSCN 溶液呈血红色');
  if (f === 'Cu2+' || f === 'CuSO4') tests.push('加 NaOH 生成蓝色沉淀；加过量氨水变为深蓝色溶液');

  // Section 3: Exam Key Points
  const examTips: string[] = [];
  if (f === 'SO3' || f === 'H2O' || f === 'CCl4' || f === 'C6H6' || f === 'HF' || f === 'CH3CH2OH') {
    examTips.push(`标况（0 °C、101 kPa）下 ${f} 不是气体，不能用 22.4 L/mol 计算物质的量。`);
  }
  if (graph.delocalizedSystems.length > 0) {
    examTips.push(`存在离域大 π 键（${graph.delocalizedSystems.join(', ')}），键长均等且介于单双键之间。`);
  }
  if (f === 'Na2O2') {
    examTips.push('1 mol Na2O2 与 H2O 或 CO2 反应转移 1 mol 电子；Na+ 与 O2^2- 个数比为 2:1。');
  }
  if (f === 'Cl2') {
    examTips.push('Cl2 溶于水为可逆反应；除去 Cl2 中的 HCl 用饱和食盐水，不能用 NaOH。');
  }
  if (graph.functionalGroups.some((g) => g.type === 'benzene')) {
    examTips.push('苯环及直接相连的 12 个原子共平面；环外单键可自由旋转。');
  }
  if (graph.functionalGroups.some((g) => g.type === 'alkene')) {
    examTips.push('C=C 不可自由旋转，直接相连 6 原子共面；双键碳接不同基团时存在顺反异构。');
  }
  if (graph.functionalGroups.some((g) => g.type === 'alcohol')) {
    const alc = graph.functionalGroups.find((g) => g.type === 'alcohol')!;
    examTips.push(`${alc.degree}° 醇（α-H: ${alc.alphaHydrogens}，β-H: ${alc.betaHydrogens}）：${
      (alc.alphaHydrogens ?? 0) === 0 ? '不可催化氧化' : '可被 Cu/O2 催化氧化'
    }，${(alc.betaHydrogens ?? 0) === 0 ? '无 β-H 不能消去。' : '满足 β-H 消去条件。'}`);
  }
  if (graph.crystalSpec) {
    examTips.push('均摊法：顶点×1/8、面心×1/2、棱心×1/4、体心×1；密度 ρ = (Z·M) / (N_A · V)。');
  }
  if (cCount > 0 && hCount > 0 && graph.sigmaBondCount > 0) {
    examTips.push(`1 mol 含 ${graph.sigmaBondCount} mol σ 键与 ${graph.piBondCount} mol π 键。`);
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
