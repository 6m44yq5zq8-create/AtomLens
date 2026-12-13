import type { CrystalAtomSite, CrystalBond, CrystalLatticeSpec, MolecularGraph, Vec3 } from '../graph/types';
import { getElementData } from '../data/elements';

interface CrystalRecipe {
  key: string;
  formula: string;
  nameZh: string;
  latticeSystemZh: string;
  crystalType: 'ionic' | 'covalent_network' | 'metallic' | 'molecular';
  a: number;
  b: number;
  c: number;
  alpha: number;
  beta: number;
  gamma: number;
  Z: number;
  coordinationDescZh: string;
  packingEfficiencyPct?: number;
  maxBondDist: number;
  bondType: CrystalBond['type'];
  basis: Array<{ element: string; charge: number; fx: number; fy: number; fz: number; cn: number }>;
  contributions: CrystalLatticeSpec['unitCellContributions'];
  intermolecularForcesZh: string[];
}

function fccSites(): Vec3[] {
  return [
    { x: 0, y: 0, z: 0 },
    { x: 0.5, y: 0.5, z: 0 },
    { x: 0.5, y: 0, z: 0.5 },
    { x: 0, y: 0.5, z: 0.5 },
  ];
}

const CRYSTAL_RECIPES: Record<string, CrystalRecipe> = {
  NaCl: {
    key: 'NaCl',
    formula: 'NaCl',
    nameZh: '氯化钠离子晶体',
    latticeSystemZh: '面心立方 (FCC, NaCl 型)',
    crystalType: 'ionic',
    a: 5.64, b: 5.64, c: 5.64, alpha: 90, beta: 90, gamma: 90, Z: 4,
    coordinationDescZh: 'Na+ 与 Cl- 配位数均为 6（八面体配位）；每个 Na+ 周围最近邻有 12 个 Na+',
    maxBondDist: 3.1,
    bondType: 'ionic',
    basis: [
      ...fccSites().map((p) => ({ element: 'Cl', charge: -1, fx: p.x, fy: p.y, fz: p.z, cn: 6 })),
      ...fccSites().map((p) => ({ element: 'Na', charge: 1, fx: (p.x + 0.5) % 1, fy: p.y, fz: p.z, cn: 6 })),
    ],
    contributions: [
      { element: 'Cl-', positionTypeZh: '8 个顶点 + 6 个面心', countInCell: 14, shareFraction: '8×(1/8) + 6×(1/2)', netAtoms: 4 },
      { element: 'Na+', positionTypeZh: '12 条棱心 + 1 个体心', countInCell: 13, shareFraction: '12×(1/4) + 1×1', netAtoms: 4 },
    ],
    intermolecularForcesZh: ['强离子键（Na+ 与 Cl- 静电作用）'],
  },
  CsCl: {
    key: 'CsCl',
    formula: 'CsCl',
    nameZh: '氯化铯离子晶体',
    latticeSystemZh: '简单立方 (SC, CsCl 型)',
    crystalType: 'ionic',
    a: 4.12, b: 4.12, c: 4.12, alpha: 90, beta: 90, gamma: 90, Z: 1,
    coordinationDescZh: 'Cs+ 与 Cl- 配位数均为 8（立方体配位）；每个 Cs+ 周围最近邻有 6 个 Cs+',
    maxBondDist: 3.8,
    bondType: 'ionic',
    basis: [
      { element: 'Cl', charge: -1, fx: 0, fy: 0, fz: 0, cn: 8 },
      { element: 'Cs', charge: 1, fx: 0.5, fy: 0.5, fz: 0.5, cn: 8 },
    ],
    contributions: [
      { element: 'Cl-', positionTypeZh: '8 个顶点', countInCell: 8, shareFraction: '8×(1/8)', netAtoms: 1 },
      { element: 'Cs+', positionTypeZh: '1 个体心', countInCell: 1, shareFraction: '1×1', netAtoms: 1 },
    ],
    intermolecularForcesZh: ['强离子键（Cs+ 与 Cl- 静电作用）'],
  },
  CaF2: {
    key: 'CaF2',
    formula: 'CaF2',
    nameZh: '氟化钙（萤石）离子晶体',
    latticeSystemZh: '面心立方 (萤石型)',
    crystalType: 'ionic',
    a: 5.46, b: 5.46, c: 5.46, alpha: 90, beta: 90, gamma: 90, Z: 4,
    coordinationDescZh: 'Ca2+ 配位数为 8（立方体），F- 配位数为 4（正四面体），配位数比 8:4',
    maxBondDist: 2.6,
    bondType: 'ionic',
    basis: [
      ...fccSites().map((p) => ({ element: 'Ca', charge: 2, fx: p.x, fy: p.y, fz: p.z, cn: 8 })),
      ...[0.25, 0.75].flatMap((x) =>
        [0.25, 0.75].flatMap((y) =>
          [0.25, 0.75].map((z) => ({ element: 'F', charge: -1, fx: x, fy: y, fz: z, cn: 4 }))
        )
      ),
    ],
    contributions: [
      { element: 'Ca2+', positionTypeZh: '8 个顶点 + 6 个面心', countInCell: 14, shareFraction: '8×(1/8) + 6×(1/2)', netAtoms: 4 },
      { element: 'F-', positionTypeZh: '8 个小立方体体心', countInCell: 8, shareFraction: '8×1', netAtoms: 8 },
    ],
    intermolecularForcesZh: ['强离子键（Ca2+ 与 F- 静电作用）'],
  },
  ZnS: {
    key: 'ZnS',
    formula: 'ZnS',
    nameZh: '闪锌矿型晶体 (ZnS)',
    latticeSystemZh: '面心立方 (闪锌矿型)',
    crystalType: 'ionic',
    a: 5.41, b: 5.41, c: 5.41, alpha: 90, beta: 90, gamma: 90, Z: 4,
    coordinationDescZh: 'Zn2+ 与 S2- 配位数均为 4（正四面体配位），S2- 占半数四面体空隙',
    maxBondDist: 2.55,
    bondType: 'ionic',
    basis: [
      ...fccSites().map((p) => ({ element: 'S', charge: -2, fx: p.x, fy: p.y, fz: p.z, cn: 4 })),
      { element: 'Zn', charge: 2, fx: 0.25, fy: 0.25, fz: 0.25, cn: 4 },
      { element: 'Zn', charge: 2, fx: 0.75, fy: 0.75, fz: 0.25, cn: 4 },
      { element: 'Zn', charge: 2, fx: 0.75, fy: 0.25, fz: 0.75, cn: 4 },
      { element: 'Zn', charge: 2, fx: 0.25, fy: 0.75, fz: 0.75, cn: 4 },
    ],
    contributions: [
      { element: 'S2-', positionTypeZh: '8 个顶点 + 6 个面心', countInCell: 14, shareFraction: '8×(1/8) + 6×(1/2)', netAtoms: 4 },
      { element: 'Zn2+', positionTypeZh: '4 个体内四面体空隙', countInCell: 4, shareFraction: '4×1', netAtoms: 4 },
    ],
    intermolecularForcesZh: ['过渡型离子键（含显著共价成分）'],
  },
  diamond: {
    key: 'diamond',
    formula: 'C',
    nameZh: '金刚石共价晶体',
    latticeSystemZh: '金刚石立方晶格 (sp3)',
    crystalType: 'covalent_network',
    a: 3.57, b: 3.57, c: 3.57, alpha: 90, beta: 90, gamma: 90, Z: 8,
    coordinationDescZh: '每个 C 原子与 4 个相邻 C 形成正四面体共价单键 (109.5°)，最小碳环为 6 元环，C—C 键数与 C 原子数之比为 2:1',
    packingEfficiencyPct: 34,
    maxBondDist: 1.75,
    bondType: 'covalent',
    basis: [
      ...fccSites().map((p) => ({ element: 'C', charge: 0, fx: p.x, fy: p.y, fz: p.z, cn: 4 })),
      { element: 'C', charge: 0, fx: 0.25, fy: 0.25, fz: 0.25, cn: 4 },
      { element: 'C', charge: 0, fx: 0.75, fy: 0.75, fz: 0.25, cn: 4 },
      { element: 'C', charge: 0, fx: 0.75, fy: 0.25, fz: 0.75, cn: 4 },
      { element: 'C', charge: 0, fx: 0.25, fy: 0.75, fz: 0.75, cn: 4 },
    ],
    contributions: [
      { element: 'C', positionTypeZh: '8 顶点 + 6 面心 + 4 体内', countInCell: 18, shareFraction: '8×(1/8) + 6×(1/2) + 4×1', netAtoms: 8 },
    ],
    intermolecularForcesZh: ['C—C 共价键三维网状结构'],
  },
  SiO2: {
    key: 'SiO2',
    formula: 'SiO2',
    nameZh: '二氧化硅共价晶体 (β-方石英模型)',
    latticeSystemZh: '金刚石衍生三维共价骨架',
    crystalType: 'covalent_network',
    a: 5.05, b: 5.05, c: 5.05, alpha: 90, beta: 90, gamma: 90, Z: 8,
    coordinationDescZh: '每个 Si 与 4 个 O 形成正四面体，每个 O 连接 2 个 Si；1 mol SiO2 含 4 mol Si—O 共价键，最小环为 12 元环 (6 Si + 6 O)',
    maxBondDist: 1.9,
    bondType: 'covalent',
    basis: (() => {
      const siFrac: Vec3[] = [
        ...fccSites(),
        { x: 0.25, y: 0.25, z: 0.25 },
        { x: 0.75, y: 0.75, z: 0.25 },
        { x: 0.75, y: 0.25, z: 0.75 },
        { x: 0.25, y: 0.75, z: 0.75 },
      ];
      const oFrac: Vec3[] = [
        { x: 0.125, y: 0.125, z: 0.125 },
        { x: 0.875, y: 0.875, z: 0.125 },
        { x: 0.875, y: 0.125, z: 0.875 },
        { x: 0.125, y: 0.875, z: 0.875 },
        { x: 0.625, y: 0.625, z: 0.125 },
        { x: 0.375, y: 0.375, z: 0.125 },
        { x: 0.625, y: 0.125, z: 0.625 },
        { x: 0.375, y: 0.125, z: 0.375 },
        { x: 0.125, y: 0.625, z: 0.625 },
        { x: 0.125, y: 0.375, z: 0.375 },
        { x: 0.625, y: 0.875, z: 0.375 },
        { x: 0.875, y: 0.625, z: 0.375 },
        { x: 0.625, y: 0.375, z: 0.875 },
        { x: 0.875, y: 0.375, z: 0.625 },
        { x: 0.375, y: 0.625, z: 0.875 },
        { x: 0.375, y: 0.875, z: 0.625 },
      ];
      return [
        ...siFrac.map((p) => ({ element: 'Si', charge: 0, fx: p.x, fy: p.y, fz: p.z, cn: 4 })),
        ...oFrac.map((p) => ({ element: 'O', charge: 0, fx: p.x, fy: p.y, fz: p.z, cn: 2 })),
      ];
    })(),
    contributions: [
      { element: 'Si', positionTypeZh: '8 顶点 + 6 面心 + 4 体内', countInCell: 18, shareFraction: '8×(1/8) + 6×(1/2) + 4×1', netAtoms: 8 },
      { element: 'O', positionTypeZh: 'Si—Si 连线中点共价桥氧', countInCell: 16, shareFraction: '16×1', netAtoms: 16 },
    ],
    intermolecularForcesZh: ['Si—O 极性共价键三维网状结构'],
  },
  Cu: {
    key: 'Cu',
    formula: 'Cu',
    nameZh: '金属铜晶体 (面心立方最密堆积)',
    latticeSystemZh: '面心立方 (FCC / CCP / A1 型)',
    crystalType: 'metallic',
    a: 3.61, b: 3.61, c: 3.61, alpha: 90, beta: 90, gamma: 90, Z: 4,
    coordinationDescZh: 'ABCABC... 堆积，配位数 12（同层 6、上层 3、下层 3），空间利用率 74%',
    packingEfficiencyPct: 74,
    maxBondDist: 2.75,
    bondType: 'metallic',
    basis: fccSites().map((p) => ({ element: 'Cu', charge: 0, fx: p.x, fy: p.y, fz: p.z, cn: 12 })),
    contributions: [
      { element: 'Cu', positionTypeZh: '8 个顶点 + 6 个面心', countInCell: 14, shareFraction: '8×(1/8) + 6×(1/2)', netAtoms: 4 },
    ],
    intermolecularForcesZh: ['金属键（Cu+ 与自由离域电子气）'],
  },
  Fe: {
    key: 'Fe',
    formula: 'Fe',
    nameZh: 'α-铁晶体 (体心立方堆积)',
    latticeSystemZh: '体心立方 (BCC / A2 型)',
    crystalType: 'metallic',
    a: 2.87, b: 2.87, c: 2.87, alpha: 90, beta: 90, gamma: 90, Z: 2,
    coordinationDescZh: '配位数 8，空间利用率 68%',
    packingEfficiencyPct: 68,
    maxBondDist: 2.65,
    bondType: 'metallic',
    basis: [
      { element: 'Fe', charge: 0, fx: 0, fy: 0, fz: 0, cn: 8 },
      { element: 'Fe', charge: 0, fx: 0.5, fy: 0.5, fz: 0.5, cn: 8 },
    ],
    contributions: [
      { element: 'Fe', positionTypeZh: '8 个顶点 + 1 个体心', countInCell: 9, shareFraction: '8×(1/8) + 1×1', netAtoms: 2 },
    ],
    intermolecularForcesZh: ['金属键（铁阳离子与自由电子）'],
  },
  Mg: {
    key: 'Mg',
    formula: 'Mg',
    nameZh: '金属镁晶体 (六方最密堆积)',
    latticeSystemZh: '六方最密堆积 (HCP / A3 型)',
    crystalType: 'metallic',
    a: 3.21, b: 3.21, c: 5.21, alpha: 90, beta: 90, gamma: 120, Z: 2,
    coordinationDescZh: 'ABAB... 堆积，配位数 12，空间利用率 74%',
    packingEfficiencyPct: 74,
    maxBondDist: 3.35,
    bondType: 'metallic',
    basis: [
      { element: 'Mg', charge: 0, fx: 0, fy: 0, fz: 0, cn: 12 },
      { element: 'Mg', charge: 0, fx: 0.3333, fy: 0.6667, fz: 0.5, cn: 12 },
    ],
    contributions: [
      { element: 'Mg', positionTypeZh: '六方晶胞顶点 + 内部 1 个', countInCell: 9, shareFraction: '8×(1/8) + 1×1', netAtoms: 2 },
    ],
    intermolecularForcesZh: ['金属键（Mg2+ 与自由电子）'],
  },
  CO2: {
    key: 'CO2',
    formula: 'CO2',
    nameZh: '干冰 (CO2 分子晶体)',
    latticeSystemZh: '面心立方分子晶格',
    crystalType: 'molecular',
    a: 5.62, b: 5.62, c: 5.62, alpha: 90, beta: 90, gamma: 90, Z: 4,
    coordinationDescZh: 'CO2 分子位于面心立方晶格点上，分子沿 4 条体对角线取向，每个 CO2 周围紧邻 12 个 CO2 分子',
    maxBondDist: 1.35,
    bondType: 'covalent',
    basis: (() => {
      const centers = fccSites();
      const dirs: Vec3[] = [
        { x: 1, y: 1, z: 1 },
        { x: 1, y: -1, z: -1 },
        { x: -1, y: 1, z: -1 },
        { x: -1, y: -1, z: 1 },
      ];
      const out: CrystalRecipe['basis'] = [];
      centers.forEach((ctr, idx) => {
        const d = dirs[idx % 4];
        const normD = 1 / Math.sqrt(3);
        const delta = (1.16 / 5.62) * normD;
        out.push({ element: 'C', charge: 0, fx: ctr.x, fy: ctr.y, fz: ctr.z, cn: 12 });
        out.push({ element: 'O', charge: 0, fx: ctr.x + d.x * delta, fy: ctr.y + d.y * delta, fz: ctr.z + d.z * delta, cn: 1 });
        out.push({ element: 'O', charge: 0, fx: ctr.x - d.x * delta, fy: ctr.y - d.y * delta, fz: ctr.z - d.z * delta, cn: 1 });
      });
      return out;
    })(),
    contributions: [
      { element: 'CO2 分子', positionTypeZh: '8 个顶点 + 6 个面心', countInCell: 14, shareFraction: '8×(1/8) + 6×(1/2)', netAtoms: 4 },
    ],
    intermolecularForcesZh: ['范德华力（分子间）', '分子内 C=O 极性共价键'],
  },
  graphite: {
    key: 'graphite',
    formula: 'C',
    nameZh: '石墨混合型晶体 (层状六元环)',
    latticeSystemZh: '六方层状晶体 (sp2 + 大 π 键)',
    crystalType: 'covalent_network',
    a: 2.46, b: 2.46, c: 6.71, alpha: 90, beta: 90, gamma: 120, Z: 4,
    coordinationDescZh: '层内每个 C 与 3 个 C 形成 sp2 共价键（键角 120°），剩余 p 电子形成大 π 键；C 原子数与 C—C 键数之比为 2:3；层间为范德华力',
    maxBondDist: 1.55,
    bondType: 'covalent',
    basis: [
      { element: 'C', charge: 0, fx: 0, fy: 0, fz: 0.25, cn: 3 },
      { element: 'C', charge: 0, fx: 0.3333, fy: 0.6667, fz: 0.25, cn: 3 },
      { element: 'C', charge: 0, fx: 0, fy: 0, fz: 0.75, cn: 3 },
      { element: 'C', charge: 0, fx: 0.6667, fy: 0.3333, fz: 0.75, cn: 3 },
    ],
    contributions: [
      { element: 'C', positionTypeZh: '平面六元环网层均摊（每环占 6×1/3 = 2 个 C）', countInCell: 6, shareFraction: '6×(1/3)', netAtoms: 2 },
    ],
    intermolecularForcesZh: ['层内共价键 + 离域大 π 键', '层间范德华力'],
  },
  ice: {
    key: 'ice',
    formula: 'H2O',
    nameZh: '冰 (H2O 氢键分子晶体)',
    latticeSystemZh: '四面体氢键网络 (金刚石拓扑)',
    crystalType: 'molecular',
    a: 6.35, b: 6.35, c: 6.35, alpha: 90, beta: 90, gamma: 90, Z: 8,
    coordinationDescZh: '每个 H2O 分子通过氢键与周围 4 个 H2O 形成正四面体配位；1 mol 冰含 2 mol 氢键和 2 mol O—H 共价键，存在较大空隙导致密度小于液态水',
    maxBondDist: 2.95,
    bondType: 'hbond',
    basis: (() => {
      const oSites: Vec3[] = [
        ...fccSites(),
        { x: 0.25, y: 0.25, z: 0.25 },
        { x: 0.75, y: 0.75, z: 0.25 },
        { x: 0.75, y: 0.25, z: 0.75 },
        { x: 0.25, y: 0.75, z: 0.75 },
      ];
      return oSites.map((p) => ({ element: 'O', charge: 0, fx: p.x, fy: p.y, fz: p.z, cn: 4 }));
    })(),
    contributions: [
      { element: 'H2O 分子', positionTypeZh: '四面体氢键晶胞节点', countInCell: 18, shareFraction: '8×(1/8) + 6×(1/2) + 4×1', netAtoms: 8 },
    ],
    intermolecularForcesZh: ['分子间氢键（方向性与饱和性）', '范德华力'],
  },
};

function fracToCart(fx: number, fy: number, fz: number, rec: CrystalRecipe): Vec3 {
  const gammaRad = (rec.gamma * Math.PI) / 180;
  const x = rec.a * fx + rec.b * Math.cos(gammaRad) * fy;
  const y = rec.b * Math.sin(gammaRad) * fy;
  const z = rec.c * fz;
  return { x, y, z };
}

export function buildCrystalGraph(crystalKey: string, supercellSize = 1): MolecularGraph {
  const cleanKey = crystalKey.replace(/\[crystal\]$/i, '').replace(/^C\((diamond|graphite)\)$/i, '$1').replace(/^H2O\(ice\)$/i, 'ice');
  const rec = CRYSTAL_RECIPES[cleanKey] ?? CRYSTAL_RECIPES['NaCl'];

  const sites: CrystalAtomSite[] = [];
  const n = Math.max(1, Math.min(2, supercellSize));
  const nx = rec.key === 'graphite' ? (n === 1 ? 2 : 3) : n;
  const ny = rec.key === 'graphite' ? (n === 1 ? 2 : 3) : n;
  const nz = rec.key === 'graphite' ? 1 : n;

  // Generate lattice points including boundary face/vertex images inside [0, nx] x [0, ny] x [0, nz]
  let idx = 1;
  const seenPos = new Set<string>();

  for (let ix = 0; ix <= nx; ix++) {
    for (let iy = 0; iy <= ny; iy++) {
      for (let iz = 0; iz <= nz; iz++) {
        for (const b of rec.basis) {
          const fx = ix + b.fx;
          const fy = iy + b.fy;
          const fz = iz + b.fz;
          if (fx > nx + 0.01 || fy > ny + 0.01 || fz > nz + 0.01) continue;
          if (fx < -0.01 || fy < -0.01 || fz < -0.01) continue;
          const key = `${fx.toFixed(3)}:${fy.toFixed(3)}:${fz.toFixed(3)}:${b.element}`;
          if (seenPos.has(key)) continue;
          seenPos.add(key);

          // Determine unit cell share weight for primary cell [0, 1]
          const onX = Math.abs(fx) < 0.02 || Math.abs(fx - 1) < 0.02;
          const onY = Math.abs(fy) < 0.02 || Math.abs(fy - 1) < 0.02;
          const onZ = Math.abs(fz) < 0.02 || Math.abs(fz - 1) < 0.02;
          const boundaryCount = (onX ? 1 : 0) + (onY ? 1 : 0) + (onZ ? 1 : 0);
          const shareWeight = boundaryCount === 0 ? 1 : boundaryCount === 1 ? 0.5 : boundaryCount === 2 ? 0.25 : 0.125;

          const cart = fracToCart(fx, fy, fz, rec);
          sites.push({
            id: `cs_${idx++}`,
            element: b.element,
            position: cart,
            formalCharge: b.charge,
            coordinationNumber: b.cn,
            fractionalPos: { x: fx, y: fy, z: fz },
            isInsidePrimaryCell: fx <= 1.01 && fy <= 1.01 && fz <= 1.01,
            shareWeight,
          });
        }
      }
    }
  }

  // Center crystal around origin
  const center = fracToCart(nx / 2, ny / 2, nz / 2, rec);
  const originOffset = { x: -center.x, y: -center.y, z: -center.z };
  for (const s of sites) {
    s.position.x += originOffset.x;
    s.position.y += originOffset.y;
    s.position.z += originOffset.z;
  }

  // Generate nearest-neighbor coordination bonds
  const crystalBonds: CrystalBond[] = [];
  let bIdx = 1;
  for (let i = 0; i < sites.length; i++) {
    for (let j = i + 1; j < sites.length; j++) {
      const a = sites[i];
      const b = sites[j];
      if (rec.crystalType === 'ionic' && a.element === b.element) continue;
      if (rec.key === 'SiO2' && a.element === b.element) continue;
      if (rec.key === 'CO2' && !(a.element === 'C' && b.element === 'O') && !(a.element === 'O' && b.element === 'C')) continue;

      const d = Math.hypot(
        a.position.x - b.position.x,
        a.position.y - b.position.y,
        a.position.z - b.position.z
      );
      if (d <= rec.maxBondDist && d > 0.3) {
        crystalBonds.push({
          id: `cb_${bIdx++}`,
          from: a.id,
          to: b.id,
          distanceAngstrom: Number(d.toFixed(2)),
          type: rec.bondType,
        });
      }
    }
  }

  // For ice crystal, also generate H atoms along O—H···O hydrogen bonds for visual realism
  if (rec.key === 'ice') {
    const oCount = sites.length;
    const addedHs: CrystalAtomSite[] = [];
    for (let i = 0; i < oCount; i++) {
      const oA = sites[i];
      const nbrBonds = crystalBonds.filter((cb) => cb.from === oA.id || cb.to === oA.id);
      nbrBonds.slice(0, 2).forEach((cb) => {
        const otherId = cb.from === oA.id ? cb.to : cb.from;
        const oB = sites.find((s) => s.id === otherId);
        if (!oB) return;
        const dx = oB.position.x - oA.position.x;
        const dy = oB.position.y - oA.position.y;
        const dz = oB.position.z - oA.position.z;
        const len = Math.hypot(dx, dy, dz);
        const hPos = {
          x: oA.position.x + (dx / len) * 0.98,
          y: oA.position.y + (dy / len) * 0.98,
          z: oA.position.z + (dz / len) * 0.98,
        };
        addedHs.push({
          id: `cs_${idx++}`,
          element: 'H',
          position: hPos,
          formalCharge: 0,
          coordinationNumber: 1,
          fractionalPos: oA.fractionalPos,
          isInsidePrimaryCell: oA.isInsidePrimaryCell,
          shareWeight: oA.shareWeight,
        });
      });
    }
    sites.push(...addedHs);
  }

  const crystalSpec: CrystalLatticeSpec = {
    crystalKey: rec.key,
    latticeSystemZh: rec.latticeSystemZh,
    crystalType: rec.crystalType,
    aAngstrom: rec.a,
    bAngstrom: rec.b,
    cAngstrom: rec.c,
    alphaDeg: rec.alpha,
    betaDeg: rec.beta,
    gammaDeg: rec.gamma,
    formulaUnitsZ: rec.Z,
    supercellSize: n,
    originOffset,
    coordinationDescZh: rec.coordinationDescZh,
    packingEfficiencyPct: rec.packingEfficiencyPct,
    unitCellContributions: rec.contributions,
    sites,
    bonds: crystalBonds,
  };

  // Compute molar mass from formula
  const comp: Record<string, number> = {};
  if (rec.key === 'NaCl') { comp['Na'] = 1; comp['Cl'] = 1; }
  else if (rec.key === 'CsCl') { comp['Cs'] = 1; comp['Cl'] = 1; }
  else if (rec.key === 'CaF2') { comp['Ca'] = 1; comp['F'] = 2; }
  else if (rec.key === 'ZnS') { comp['Zn'] = 1; comp['S'] = 1; }
  else if (rec.key === 'diamond' || rec.key === 'graphite') { comp['C'] = 1; }
  else if (rec.key === 'SiO2') { comp['Si'] = 1; comp['O'] = 2; }
  else if (rec.key === 'Cu') { comp['Cu'] = 1; }
  else if (rec.key === 'Fe') { comp['Fe'] = 1; }
  else if (rec.key === 'Mg') { comp['Mg'] = 1; }
  else if (rec.key === 'CO2') { comp['C'] = 1; comp['O'] = 2; }
  else if (rec.key === 'ice') { comp['H'] = 2; comp['O'] = 1; }

  const molarMass = Number(
    Object.entries(comp)
      .reduce((acc, [el, cnt]) => acc + getElementData(el).atomicMass * cnt, 0)
      .toFixed(2)
  );

  // Build AtomNodes from all crystal sites for full CoreInspector click interoperability
  const atoms = sites.map((s) => ({
    id: s.id,
    element: s.element,
    formalCharge: s.formalCharge,
    implicitHydrogens: 0,
    valenceElectrons: getElementData(s.element).valenceElectrons,
    sigmaBonds: s.coordinationNumber,
    piBonds: rec.key === 'graphite' ? 0.5 : 0,
    lonePairs: 0,
    stericNumber: s.coordinationNumber,
    hybridization: (rec.key === 'diamond' || rec.key === 'SiO2' ? 'sp3' : rec.key === 'graphite' ? 'sp2' : 'none') as MolecularGraph['atoms'][0]['hybridization'],
    oxidationState: s.formalCharge,
    partialCharge: s.formalCharge,
    position: s.position,
    lonePairVectors: [],
  }));

  return {
    id: `crystal_${rec.key}_${n}_${Date.now()}`,
    rawInput: crystalKey,
    formula: rec.formula,
    displayFormula: rec.formula,
    nameZh: rec.nameZh,
    iupacName: `${rec.formula} (${rec.latticeSystemZh})`,
    charge: 0,
    atoms,
    bonds: [],
    composition: comp,
    molarMass,
    vseprNotation: `配位数 ${rec.basis[0]?.cn ?? 6}`,
    geometryNameZh: rec.latticeSystemZh,
    crystalType: rec.crystalType,
    intermolecularForcesZh: rec.intermolecularForcesZh,
    dipoleMoment: { x: 0, y: 0, z: 0 },
    dipoleMagnitude: 0,
    isPolar: false,
    bondAngles: [],
    sigmaBondCount: 0,
    piBondCount: 0,
    delocalizedSystems: rec.key === 'graphite' ? ['层内大 π 键 (离域电子)'] : [],
    functionalGroups: [],
    crystalSpec,
  };
}

export const SUPPORTED_CRYSTAL_KEYS = Object.keys(CRYSTAL_RECIPES);
