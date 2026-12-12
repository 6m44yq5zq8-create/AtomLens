export interface AcidBaseEntry {
  acidFormula: string;
  conjugateBaseFormula: string;
  pka: number;
  isStrong: boolean;
  step: 1 | 2 | 3;
  volatileProduct?: string;
}

export const PKA_TABLE: AcidBaseEntry[] = [
  { acidFormula: 'HI', conjugateBaseFormula: 'I-', pka: -10.0, isStrong: true, step: 1 },
  { acidFormula: 'HBr', conjugateBaseFormula: 'Br-', pka: -9.0, isStrong: true, step: 1 },
  { acidFormula: 'HCl', conjugateBaseFormula: 'Cl-', pka: -7.0, isStrong: true, step: 1 },
  { acidFormula: 'H2SO4', conjugateBaseFormula: 'HSO4-', pka: -3.0, isStrong: true, step: 1 },
  { acidFormula: 'H3O+', conjugateBaseFormula: 'H2O', pka: -1.7, isStrong: true, step: 1 },
  { acidFormula: 'HNO3', conjugateBaseFormula: 'NO3-', pka: -1.4, isStrong: true, step: 1 },
  { acidFormula: 'H2SO3', conjugateBaseFormula: 'HSO3-', pka: 1.81, isStrong: false, step: 1, volatileProduct: 'SO2' },
  { acidFormula: 'HSO4-', conjugateBaseFormula: 'SO4^2-', pka: 1.99, isStrong: false, step: 2 },
  { acidFormula: 'H3PO4', conjugateBaseFormula: 'H2PO4-', pka: 2.15, isStrong: false, step: 1 },
  { acidFormula: 'HF', conjugateBaseFormula: 'F-', pka: 3.17, isStrong: false, step: 1 },
  { acidFormula: 'HCOOH', conjugateBaseFormula: 'HCOO-', pka: 3.75, isStrong: false, step: 1 },
  { acidFormula: 'CH3COOH', conjugateBaseFormula: 'CH3COO-', pka: 4.76, isStrong: false, step: 1 },
  { acidFormula: 'H2CO3', conjugateBaseFormula: 'HCO3-', pka: 6.35, isStrong: false, step: 1, volatileProduct: 'CO2' },
  { acidFormula: 'H2S', conjugateBaseFormula: 'HS-', pka: 7.05, isStrong: false, step: 1, volatileProduct: 'H2S' },
  { acidFormula: 'HSO3-', conjugateBaseFormula: 'SO3^2-', pka: 7.19, isStrong: false, step: 2 },
  { acidFormula: 'H2PO4-', conjugateBaseFormula: 'HPO4^2-', pka: 7.20, isStrong: false, step: 2 },
  { acidFormula: 'HClO', conjugateBaseFormula: 'ClO-', pka: 7.53, isStrong: false, step: 1 },
  { acidFormula: 'NH4+', conjugateBaseFormula: 'NH3', pka: 9.25, isStrong: false, step: 1, volatileProduct: 'NH3' },
  { acidFormula: 'C6H5OH', conjugateBaseFormula: 'C6H5O-', pka: 9.99, isStrong: false, step: 1 },
  { acidFormula: 'HCO3-', conjugateBaseFormula: 'CO3^2-', pka: 10.33, isStrong: false, step: 2 },
  { acidFormula: 'Al(OH)3', conjugateBaseFormula: 'Al(OH)4-', pka: 12.2, isStrong: false, step: 1 },
  { acidFormula: 'HPO4^2-', conjugateBaseFormula: 'PO4^3-', pka: 12.35, isStrong: false, step: 3 },
  { acidFormula: 'HS-', conjugateBaseFormula: 'S^2-', pka: 12.9, isStrong: false, step: 2 },
  { acidFormula: 'H2O', conjugateBaseFormula: 'OH-', pka: 15.7, isStrong: false, step: 1 },
  { acidFormula: 'CH3CH2OH', conjugateBaseFormula: 'CH3CH2O-', pka: 16.0, isStrong: false, step: 1 },
];

export type SolubilityStatus = 'soluble' | 'slightly' | 'insoluble' | 'decomposes';

export interface SolubilityRuleResult {
  formula: string;
  status: SolubilityStatus;
  colorZh: string;
  colorHex: string;
  appearanceZh: string;
}

const INSOLUBLE_SALTS: Record<string, SolubilityRuleResult> = {
  AgCl: { formula: 'AgCl', status: 'insoluble', colorZh: '白色', colorHex: '#f8fafc', appearanceZh: '白色沉淀（不溶于稀硝酸）' },
  AgBr: { formula: 'AgBr', status: 'insoluble', colorZh: '淡黄色', colorHex: '#fef08a', appearanceZh: '淡黄色沉淀（见光易分解）' },
  AgI: { formula: 'AgI', status: 'insoluble', colorZh: '黄色', colorHex: '#facc15', appearanceZh: '黄色沉淀' },
  Ag2SO4: { formula: 'Ag2SO4', status: 'slightly', colorZh: '白色', colorHex: '#f1f5f9', appearanceZh: '微溶于水' },
  Ag2CO3: { formula: 'Ag2CO3', status: 'insoluble', colorZh: '黄色', colorHex: '#fde047', appearanceZh: '黄色沉淀' },
  Ag2S: { formula: 'Ag2S', status: 'insoluble', colorZh: '黑色', colorHex: '#1e293b', appearanceZh: '黑色沉淀' },
  AgOH: { formula: 'AgOH', status: 'decomposes', colorZh: '棕褐色', colorHex: '#78350f', appearanceZh: '迅速分解为棕褐色 Ag2O 沉淀' },
  BaSO4: { formula: 'BaSO4', status: 'insoluble', colorZh: '白色', colorHex: '#f8fafc', appearanceZh: '白色沉淀（不溶于酸）' },
  BaSO3: { formula: 'BaSO3', status: 'insoluble', colorZh: '白色', colorHex: '#f8fafc', appearanceZh: '白色沉淀（可溶于盐酸）' },
  BaCO3: { formula: 'BaCO3', status: 'insoluble', colorZh: '白色', colorHex: '#f8fafc', appearanceZh: '白色沉淀（可溶于酸）' },
  BaCrO4: { formula: 'BaCrO4', status: 'insoluble', colorZh: '黄色', colorHex: '#eab308', appearanceZh: '黄色沉淀' },
  CaCO3: { formula: 'CaCO3', status: 'insoluble', colorZh: '白色', colorHex: '#f8fafc', appearanceZh: '白色沉淀' },
  CaSO4: { formula: 'CaSO4', status: 'slightly', colorZh: '白色', colorHex: '#f1f5f9', appearanceZh: '微溶于水' },
  CaSO3: { formula: 'CaSO3', status: 'insoluble', colorZh: '白色', colorHex: '#f8fafc', appearanceZh: '白色沉淀' },
  'Ca(OH)2': { formula: 'Ca(OH)2', status: 'slightly', colorZh: '白色', colorHex: '#f8fafc', appearanceZh: '微溶于水（石灰水/石灰乳）' },
  PbSO4: { formula: 'PbSO4', status: 'insoluble', colorZh: '白色', colorHex: '#f8fafc', appearanceZh: '白色沉淀' },
  PbCl2: { formula: 'PbCl2', status: 'slightly', colorZh: '白色', colorHex: '#f8fafc', appearanceZh: '冷水中微溶' },
  PbS: { formula: 'PbS', status: 'insoluble', colorZh: '黑色', colorHex: '#1e293b', appearanceZh: '黑色沉淀' },
  'Mg(OH)2': { formula: 'Mg(OH)2', status: 'insoluble', colorZh: '白色', colorHex: '#f8fafc', appearanceZh: '白色沉淀' },
  MgCO3: { formula: 'MgCO3', status: 'slightly', colorZh: '白色', colorHex: '#f8fafc', appearanceZh: '微溶于水' },
  'Al(OH)3': { formula: 'Al(OH)3', status: 'insoluble', colorZh: '白色', colorHex: '#f8fafc', appearanceZh: '白色胶状两性沉淀（溶于强酸和强碱）' },
  'Zn(OH)2': { formula: 'Zn(OH)2', status: 'insoluble', colorZh: '白色', colorHex: '#f8fafc', appearanceZh: '白色两性沉淀（溶于强酸、强碱和氨水）' },
  'Fe(OH)2': { formula: 'Fe(OH)2', status: 'insoluble', colorZh: '白色', colorHex: '#f1f5f9', appearanceZh: '白色絮状沉淀（在空气中迅速变为灰绿色最终呈红褐色）' },
  'Fe(OH)3': { formula: 'Fe(OH)3', status: 'insoluble', colorZh: '红褐色', colorHex: '#9a3412', appearanceZh: '红褐色絮状沉淀' },
  'Cu(OH)2': { formula: 'Cu(OH)2', status: 'insoluble', colorZh: '蓝色', colorHex: '#2563eb', appearanceZh: '蓝色絮状沉淀（受热分解为黑色 CuO）' },
  CuS: { formula: 'CuS', status: 'insoluble', colorZh: '黑色', colorHex: '#0f172a', appearanceZh: '黑色沉淀（不溶于稀硫酸）' },
  FeS: { formula: 'FeS', status: 'insoluble', colorZh: '黑色', colorHex: '#1e293b', appearanceZh: '黑色沉淀（溶于稀酸放 H2S）' },
  ZnS: { formula: 'ZnS', status: 'insoluble', colorZh: '白色', colorHex: '#f8fafc', appearanceZh: '白色沉淀' },
  Cu2O: { formula: 'Cu2O', status: 'insoluble', colorZh: '砖红色', colorHex: '#b91c1c', appearanceZh: '砖红色沉淀' },
  CuO: { formula: 'CuO', status: 'insoluble', colorZh: '黑色', colorHex: '#1e293b', appearanceZh: '黑色固体' },
  Fe2O3: { formula: 'Fe2O3', status: 'insoluble', colorZh: '红棕色', colorHex: '#991b1b', appearanceZh: '红棕色固体' },
  Fe3O4: { formula: 'Fe3O4', status: 'insoluble', colorZh: '黑色', colorHex: '#1e293b', appearanceZh: '黑色磁性晶体' },
  MnO2: { formula: 'MnO2', status: 'insoluble', colorZh: '黑色', colorHex: '#1e293b', appearanceZh: '黑色固体粉末' },
  H2SiO3: { formula: 'H2SiO3', status: 'insoluble', colorZh: '白色', colorHex: '#f8fafc', appearanceZh: '白色胶状难溶酸沉淀' },
  CaF2: { formula: 'CaF2', status: 'insoluble', colorZh: '白色', colorHex: '#f8fafc', appearanceZh: '白色沉淀' },
  S: { formula: 'S', status: 'insoluble', colorZh: '淡黄色', colorHex: '#fde047', appearanceZh: '淡黄色固体/乳浊沉淀' },
};

export function checkSaltSolubility(cation: string, anion: string, combinedFormula: string): SolubilityRuleResult {
  if (INSOLUBLE_SALTS[combinedFormula]) {
    return INSOLUBLE_SALTS[combinedFormula];
  }
  const cleanCat = cation.replace(/\d*[+-]$/, '');
  const cleanAn = anion.replace(/\d*[+-]$/, '');

  // General high school solubility rules:
  // All K+, Na+, NH4+, NO3-, CH3COO- salts are soluble
  if (cleanCat === 'K' || cleanCat === 'Na' || cleanCat === 'NH4' || cleanAn === 'NO3' || cleanAn === 'CH3COO' || cleanAn === 'ClO') {
    return { formula: combinedFormula, status: 'soluble', colorZh: '无色/特征离子色', colorHex: '#e2e8f0', appearanceZh: '易溶于水' };
  }
  if (cleanAn === 'Cl' || cleanAn === 'Br' || cleanAn === 'I') {
    if (cleanCat === 'Ag') {
      return INSOLUBLE_SALTS[`Ag${cleanAn}`] ?? { formula: combinedFormula, status: 'insoluble', colorZh: '沉淀', colorHex: '#f8fafc', appearanceZh: '难溶于水' };
    }
    return { formula: combinedFormula, status: 'soluble', colorZh: '可溶', colorHex: '#e2e8f0', appearanceZh: '易溶于水' };
  }
  if (cleanAn === 'SO4') {
    if (cleanCat === 'Ba' || cleanCat === 'Pb') {
      return INSOLUBLE_SALTS[`${cleanCat}SO4`] ?? { formula: combinedFormula, status: 'insoluble', colorZh: '白色', colorHex: '#f8fafc', appearanceZh: '白色难溶沉淀' };
    }
    if (cleanCat === 'Ca' || cleanCat === 'Ag') {
      return { formula: combinedFormula, status: 'slightly', colorZh: '白色', colorHex: '#f1f5f9', appearanceZh: '微溶于水' };
    }
    return { formula: combinedFormula, status: 'soluble', colorZh: '可溶', colorHex: '#e2e8f0', appearanceZh: '易溶于水' };
  }
  if (cleanAn === 'CO3' || cleanAn === 'SO3' || cleanAn === 'PO4' || cleanAn === 'SiO3') {
    if (cleanCat === 'Al' || cleanCat === 'Fe' && anion === 'CO3^2-') {
      return { formula: combinedFormula, status: 'decomposes', colorZh: '沉淀+气体', colorHex: '#f8fafc', appearanceZh: '发生双水解' };
    }
    return { formula: combinedFormula, status: 'insoluble', colorZh: '白色', colorHex: '#f8fafc', appearanceZh: '难溶于水沉淀' };
  }
  if (cleanAn === 'OH') {
    if (cleanCat === 'Ba') {
      return { formula: combinedFormula, status: 'soluble', colorZh: '无色', colorHex: '#e2e8f0', appearanceZh: '易溶于水强碱' };
    }
    if (cleanCat === 'Ca') {
      return INSOLUBLE_SALTS['Ca(OH)2'];
    }
    return { formula: combinedFormula, status: 'insoluble', colorZh: '沉淀', colorHex: '#f8fafc', appearanceZh: '难溶性碱沉淀' };
  }
  if (cleanAn === 'S') {
    return { formula: combinedFormula, status: 'insoluble', colorZh: '深色', colorHex: '#1e293b', appearanceZh: '难溶性硫化物沉淀' };
  }
  return { formula: combinedFormula, status: 'soluble', colorZh: '可溶', colorHex: '#e2e8f0', appearanceZh: '溶于水' };
}

export const ION_COLORS: Record<string, { nameZh: string; rgb: [number, number, number]; alpha: number }> = {
  'Cu2+': { nameZh: '天蓝色', rgb: [37, 137, 224], alpha: 0.55 },
  'Fe2+': { nameZh: '浅绿色', rgb: [134, 219, 165], alpha: 0.42 },
  'Fe3+': { nameZh: '棕黄色', rgb: [217, 138, 38], alpha: 0.58 },
  'MnO4-': { nameZh: '紫红色', rgb: [158, 25, 136], alpha: 0.72 },
  'Cr2O7^2-': { nameZh: '橙红色', rgb: [234, 98, 25], alpha: 0.65 },
  'CrO4^2-': { nameZh: '黄色', rgb: [238, 198, 34], alpha: 0.52 },
  'Cr3+': { nameZh: '蓝紫色/绿色', rgb: [72, 135, 118], alpha: 0.55 },
  '[Fe(SCN)]2+': { nameZh: '血红色', rgb: [175, 22, 32], alpha: 0.75 },
  '[Cu(NH3)4]2+': { nameZh: '深蓝色', rgb: [24, 64, 185], alpha: 0.78 },
  'Br2': { nameZh: '橙黄色(溴水)', rgb: [210, 105, 30], alpha: 0.55 },
  'I2': { nameZh: '棕黄色(碘水)', rgb: [146, 78, 25], alpha: 0.58 },
  'Cl2': { nameZh: '浅黄绿色(氯水)', rgb: [185, 218, 128], alpha: 0.35 },
};

export const STRONG_ACIDS = new Set(['HCl', 'HNO3', 'H2SO4', 'HBr', 'HI', 'HClO4']);
export const STRONG_BASES = new Set(['NaOH', 'KOH', 'Ba(OH)2', 'Ca(OH)2']);

export function getInsolubleInfo(formula: string): SolubilityRuleResult | undefined {
  return INSOLUBLE_SALTS[formula];
}
