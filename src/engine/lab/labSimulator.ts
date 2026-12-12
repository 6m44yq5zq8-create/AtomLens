import { ION_COLORS, PKA_TABLE, STRONG_ACIDS, STRONG_BASES, getInsolubleInfo } from '../data/thermodynamics';
import { decomposeIonicFormula } from '../graph/inorganicBuilder';
import { parseSubstance } from '../graph/parser';
import { solveReaction } from '../reactions/reactionSolver';
import type { ReactionCondition, ReactionResult } from '../reactions/types';

export type IndicatorType = 'none' | 'phenolphthalein' | 'litmus' | 'methyl_orange';

export interface LabPrecipitate {
  formula: string;
  moles: number;
  massGrams: number;
  colorHex: string;
  descriptionZh: string;
}

export interface LabGasEvent {
  formula: string;
  moles: number;
  volumeMl: number;
}

export interface LabTelemetryPoint {
  step: number;
  timeSec: number;
  tempC: number;
  pH: number;
}

export interface LabLogEntry {
  id: string;
  step: number;
  messageZh: string;
  equationText?: string;
  phenomenaZh?: string[];
  category: 'reagent' | 'reaction' | 'condition' | 'system';
}

export interface LabState {
  stepCount: number;
  elapsedSec: number;
  volumeL: number;
  temperatureC: number;
  pH: number;
  heaterOn: boolean;
  electrolysisOn: boolean;
  catalyst: string;
  indicator: IndicatorType;
  speciesMoles: Record<string, number>;
  precipitates: Record<string, LabPrecipitate>;
  gasesEvolved: Record<string, LabGasEvent>;
  totalExtentMol: number;
  liquidColorCss: string;
  liquidColorNameZh: string;
  reactionLog: LabLogEntry[];
  history: LabTelemetryPoint[];
  lastReaction?: ReactionResult;
}

export function createInitialLabState(): LabState {
  return {
    stepCount: 0,
    elapsedSec: 0,
    volumeL: 0.10, // 100 mL deionized water base
    temperatureC: 25.0,
    pH: 7.0,
    heaterOn: false,
    electrolysisOn: false,
    catalyst: '',
    indicator: 'none',
    speciesMoles: { H2O: 5.55 },
    precipitates: {},
    gasesEvolved: {},
    totalExtentMol: 0,
    liquidColorCss: 'rgba(226, 238, 250, 0.42)',
    liquidColorNameZh: '无色透明溶液',
    reactionLog: [
      {
        id: 'log_init',
        step: 0,
        messageZh: '已初始化 100 mL 纯净水反应体系 (25.0 °C, pH 7.00)',
        category: 'system',
      },
    ],
    history: [{ step: 0, timeSec: 0, tempC: 25.0, pH: 7.0 }],
  };
}

function computeLabPH(speciesMoles: Record<string, number>, volumeL: number): number {
  const V = Math.max(0.02, volumeL);
  let strongH = 0;
  let strongOH = 0;

  // Dissociate strong acids & bases + track weak acids/bases
  const weakAcids: Array<{ moles: number; ka: number }> = [];
  const weakBases: Array<{ moles: number; kb: number }> = [];

  for (const [formula, moles] of Object.entries(speciesMoles)) {
    if (moles <= 1e-6 || formula === 'H2O') continue;
    if (formula === 'H+') strongH += moles;
    else if (formula === 'OH-') strongOH += moles;
    else if (STRONG_ACIDS.has(formula)) {
      const nH = formula === 'H2SO4' ? 2 : 1;
      strongH += moles * nH;
    } else if (STRONG_BASES.has(formula)) {
      const nOH = formula === 'Ba(OH)2' || formula === 'Ca(OH)2' ? 2 : 1;
      strongOH += moles * nOH;
    } else if (formula === 'NH3·H2O' || formula === 'NH3') {
      weakBases.push({ moles, kb: 1.78e-5 });
    } else if (formula === 'Na2CO3' || formula === 'K2CO3') {
      weakBases.push({ moles, kb: 2.1e-4 });
    } else if (formula === 'NaHCO3' || formula === 'KHCO3') {
      weakBases.push({ moles, kb: 2.2e-8 });
    } else if (formula === 'AlCl3' || formula === 'FeCl3' || formula === 'Fe2(SO4)3' || formula === 'Al2(SO4)3') {
      // Cation hydrolysis shifts pH mildly acidic (~3.5-4.5)
      weakAcids.push({ moles, ka: 1.4e-5 });
    } else {
      const pkaEntry = PKA_TABLE.find((p) => p.acidFormula === formula && !p.isStrong);
      if (pkaEntry) {
        weakAcids.push({ moles, ka: Math.pow(10, -pkaEntry.pka) });
      }
    }
  }

  const netStrong = strongH - strongOH;
  let hConc = 1e-7;
  if (netStrong > 1e-6) {
    hConc = netStrong / V;
  } else if (netStrong < -1e-6) {
    const ohConc = Math.abs(netStrong) / V;
    hConc = 1e-14 / Math.max(1e-12, ohConc);
  } else if (weakAcids.length > 0 && weakBases.length === 0) {
    const cA = weakAcids.reduce((s, w) => s + w.moles, 0) / V;
    const ka = weakAcids[0].ka;
    // Quadratic: [H+] = (-Ka + sqrt(Ka^2 + 4*Ka*Ca))/2
    hConc = (-ka + Math.sqrt(ka * ka + 4 * ka * cA)) / 2;
  } else if (weakBases.length > 0 && weakAcids.length === 0) {
    const cB = weakBases.reduce((s, w) => s + w.moles, 0) / V;
    const kb = weakBases[0].kb;
    const ohConc = (-kb + Math.sqrt(kb * kb + 4 * kb * cB)) / 2;
    hConc = 1e-14 / Math.max(1e-12, ohConc);
  }

  const pH = -Math.log10(Math.max(1e-14, Math.min(10, hConc)));
  return Number(Math.max(0.1, Math.min(13.9, pH)).toFixed(2));
}

function computeLiquidAppearance(
  speciesMoles: Record<string, number>,
  pH: number,
  indicator: IndicatorType
): { css: string; nameZh: string } {
  // Beer-Lambert color mixing over aqueous colored ions + indicator color
  let r = 224;
  let g = 236;
  let b = 248;
  let alpha = 0.42;
  const colorLabels: string[] = [];

  for (const [formula, moles] of Object.entries(speciesMoles)) {
    if (moles <= 0.002) continue;
    // Check direct ion/molecule color OR dissociated salt color
    const keysToCheck = [formula];
    const dec = decomposeIonicFormula(formula);
    if (dec.isIonic && dec.cation) keysToCheck.push(dec.cation.formula);
    if (dec.isIonic && dec.anion) keysToCheck.push(dec.anion.formula);

    for (const k of keysToCheck) {
      const col = ION_COLORS[k];
      if (col) {
        const w = Math.min(0.85, moles * 2.5);
        r = Math.round(r * (1 - w) + col.rgb[0] * w);
        g = Math.round(g * (1 - w) + col.rgb[1] * w);
        b = Math.round(b * (1 - w) + col.rgb[2] * w);
        alpha = Math.max(alpha, col.alpha);
        if (!colorLabels.includes(col.nameZh)) colorLabels.push(col.nameZh);
      }
    }
  }

  // Overlay acid-base indicator color
  if (indicator === 'phenolphthalein' && pH >= 8.2) {
    const strength = Math.min(1, (pH - 8.2) / 1.8);
    r = Math.round(r * (1 - strength * 0.85) + 219 * strength * 0.85);
    g = Math.round(g * (1 - strength * 0.85) + 39 * strength * 0.85);
    b = Math.round(b * (1 - strength * 0.85) + 119 * strength * 0.85);
    alpha = Math.max(alpha, 0.58);
    colorLabels.push('酚酞显紫红色');
  } else if (indicator === 'litmus') {
    if (pH < 5.0) {
      r = 220; g = 55; b = 70; alpha = 0.62;
      colorLabels.push('石蕊显红色');
    } else if (pH > 8.0) {
      r = 37; g = 99; b = 215; alpha = 0.62;
      colorLabels.push('石蕊显蓝色');
    } else {
      r = 128; g = 75; b = 175; alpha = 0.55;
      colorLabels.push('石蕊呈紫色');
    }
  } else if (indicator === 'methyl_orange') {
    if (pH < 3.1) {
      r = 220; g = 45; b = 55; alpha = 0.65;
      colorLabels.push('甲基橙显红色');
    } else if (pH <= 4.4) {
      r = 242; g = 125; b = 30; alpha = 0.62;
      colorLabels.push('甲基橙显橙色');
    } else {
      r = 245; g = 205; b = 35; alpha = 0.56;
      colorLabels.push('甲基橙显黄色');
    }
  }

  return {
    css: `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`,
    nameZh: colorLabels.length > 0 ? colorLabels.join(' · ') : '无色透明溶液',
  };
}

function runReactionSweep(state: LabState): LabState {
  const next: LabState = {
    ...state,
    speciesMoles: { ...state.speciesMoles },
    precipitates: { ...state.precipitates },
    gasesEvolved: { ...state.gasesEvolved },
    reactionLog: [...state.reactionLog],
    history: [...state.history],
  };

  const cond: Partial<ReactionCondition> = {
    temperature: next.heaterOn ? 'heat' : 'room',
    catalyst: next.catalyst || undefined,
    electrolysis: next.electrolysisOn,
    concentration: 'dilute',
  };

  // Determine candidate active species present in vessel (excluding H2O unless electrolysis/alkali metal)
  const activeAll = Object.entries(next.speciesMoles)
    .filter(([, m]) => m > 0.001)
    .map(([f]) => f);

  // Also allow precipitates like Al(OH)3 or Cu(OH)2 to react further if strong acid/base/heater is active!
  const precipList = Object.entries(next.precipitates)
    .filter(([, p]) => p.moles > 0.001)
    .map(([f]) => f);

  const nonWater = activeAll.filter((f) => f !== 'H2O');
  const candidateSets: Array<{ inputs: string[]; excessIdx?: number }> = [];

  // Single-reactant processes (electrolysis, H2O2 decomposition, thermal decomposition of precipitates)
  if (next.electrolysisOn) {
    if (nonWater.length > 0) candidateSets.push({ inputs: [nonWater[0]] });
    else candidateSets.push({ inputs: ['H2O'] });
  }
  for (const pf of precipList) {
    if (next.heaterOn) candidateSets.push({ inputs: [pf] });
    for (const s of nonWater) {
      candidateSets.push({ inputs: [pf, s] });
    }
  }
  for (const s of nonWater) {
    candidateSets.push({ inputs: [s] });
    if (['Na', 'K', 'Ca', 'Na2O2', 'Cl2', 'NO2'].includes(s)) {
      candidateSets.push({ inputs: [s, 'H2O'] });
    }
  }

  // Pairwise combinations
  for (let i = 0; i < nonWater.length; i++) {
    for (let j = i + 1; j < nonWater.length; j++) {
      const fA = nonWater[i];
      const fB = nonWater[j];
      const mA = next.speciesMoles[fA] ?? 0;
      const mB = next.speciesMoles[fB] ?? 0;
      const excessIdx = mB > mA * 2.5 ? 1 : mA > mB * 2.5 ? 0 : undefined;
      candidateSets.push({ inputs: [fA, fB], excessIdx });
    }
  }

  // Execute highest-priority occurring reaction
  for (const cand of candidateSets) {
    const rxn = solveReaction(cand.inputs, { ...cond, excessReactantIndex: cand.excessIdx });
    if (!rxn.occurred || rxn.products.length === 0) continue;

    // Determine limiting reactant extent ξ
    let maxExtent = Infinity;
    for (const r of rxn.reactants) {
      const avail = next.speciesMoles[r.formula] ?? next.precipitates[r.formula]?.moles ?? 0;
      if (avail <= 1e-6) {
        maxExtent = 0;
        break;
      }
      maxExtent = Math.min(maxExtent, avail / r.coefficient);
    }
    if (maxExtent <= 1e-5 || !Number.isFinite(maxExtent)) continue;

    // Apply Arrhenius / electrolysis extent scaling (for electrolysis, partial extent per tick)
    const xi = next.electrolysisOn ? Math.min(maxExtent, 0.025) : maxExtent;

    // Consume reactants
    for (const r of rxn.reactants) {
      const used = xi * r.coefficient;
      if (next.speciesMoles[r.formula] !== undefined) {
        next.speciesMoles[r.formula] = Math.max(0, next.speciesMoles[r.formula] - used);
        if (next.speciesMoles[r.formula] < 1e-5) delete next.speciesMoles[r.formula];
      } else if (next.precipitates[r.formula]) {
        next.precipitates[r.formula].moles = Math.max(0, next.precipitates[r.formula].moles - used);
        next.precipitates[r.formula].massGrams = Number(
          (next.precipitates[r.formula].moles * r.graph.molarMass).toFixed(2)
        );
        if (next.precipitates[r.formula].moles < 1e-5) delete next.precipitates[r.formula];
      }
    }

    // Produce products
    for (const p of rxn.products) {
      const formed = xi * p.coefficient;
      if (p.isGas) {
        const prev = next.gasesEvolved[p.formula];
        const totalM = (prev?.moles ?? 0) + formed;
        // Ideal gas molar volume at current T (L/mol): Vm = 0.08206 * (T + 273.15) * 1000 mL
        const vmMl = 82.06 * (next.temperatureC + 273.15);
        next.gasesEvolved[p.formula] = {
          formula: p.formula,
          moles: Number(totalM.toFixed(4)),
          volumeMl: Math.round(totalM * vmMl),
        };
      } else if (p.isPrecipitate || (p.phase === 's' && p.formula !== 'H2O')) {
        const prev = next.precipitates[p.formula];
        const totalM = (prev?.moles ?? 0) + formed;
        const insol = getInsolubleInfo(p.formula);
        next.precipitates[p.formula] = {
          formula: p.formula,
          moles: Number(totalM.toFixed(4)),
          massGrams: Number((totalM * p.graph.molarMass).toFixed(2)),
          colorHex: insol?.colorHex ?? p.precipitateColorHex ?? '#94a3b8',
          descriptionZh: insol?.appearanceZh ?? `${p.graph.nameZh} 固体`,
        };
      } else {
        next.speciesMoles[p.formula] = (next.speciesMoles[p.formula] ?? 0) + formed;
      }
    }

    // Update enthalpy -> Temperature delta: ΔT = -ΔH(kJ/mol) * ξ * 1000 / (4184 * V_L)
    const heatJ = -rxn.deltaHKjMol * xi * 1000;
    const dT = heatJ / (4184 * Math.max(0.05, next.volumeL));
    next.temperatureC = Number(Math.max(5, Math.min(110, next.temperatureC + dT)).toFixed(1));
    next.totalExtentMol = Number((next.totalExtentMol + xi).toFixed(4));
    next.lastReaction = rxn;

    next.reactionLog.unshift({
      id: `log_${next.stepCount}_${Date.now()}`,
      step: next.stepCount,
      messageZh: `${rxn.categoryZh}（反应进度 ξ = ${xi.toFixed(3)} mol）`,
      equationText: rxn.equationText,
      phenomenaZh: rxn.phenomenaZh,
      category: 'reaction',
    });

    // If a precipitate formed & excess base/acid is already waiting, loop one more sweep
    break;
  }

  return next;
}

export function addReagentToLab(
  state: LabState,
  formula: string,
  moles = 0.05,
  addedVolumeL = 0.025
): LabState {
  const g = parseSubstance(formula);
  const stepCount = state.stepCount + 1;
  let next: LabState = {
    ...state,
    stepCount,
    elapsedSec: state.elapsedSec + 2,
    volumeL: Number((state.volumeL + addedVolumeL).toFixed(3)),
    speciesMoles: {
      ...state.speciesMoles,
      [g.formula]: (state.speciesMoles[g.formula] ?? 0) + moles,
    },
    reactionLog: [
      {
        id: `log_add_${stepCount}_${Date.now()}`,
        step: stepCount,
        messageZh: `滴加试剂 ${g.nameZh} (${g.formula}) ${moles.toFixed(2)} mol`,
        category: 'reagent',
      },
      ...state.reactionLog,
    ],
  };

  // Run cascading reaction sweeps until equilibrium (e.g., AlCl3 + NaOH -> Al(OH)3 -> [Al(OH)4]-)
  for (let pass = 0; pass < 5; pass++) {
    const prevExt = next.totalExtentMol;
    next = runReactionSweep(next);
    if (next.totalExtentMol === prevExt) break;
  }

  next.pH = computeLabPH(next.speciesMoles, next.volumeL);
  const app = computeLiquidAppearance(next.speciesMoles, next.pH, next.indicator);
  next.liquidColorCss = app.css;
  next.liquidColorNameZh = app.nameZh;
  next.history = [
    ...next.history.slice(-39),
    { step: next.stepCount, timeSec: next.elapsedSec, tempC: next.temperatureC, pH: next.pH },
  ];
  return next;
}

export function updateLabControls(
  state: LabState,
  updates: Partial<Pick<LabState, 'heaterOn' | 'electrolysisOn' | 'catalyst' | 'indicator'>>
): LabState {
  const stepCount = state.stepCount + 1;
  let next: LabState = {
    ...state,
    ...updates,
    stepCount,
    elapsedSec: state.elapsedSec + 2,
    reactionLog: [...state.reactionLog],
  };

  if (updates.heaterOn !== undefined) {
    if (updates.heaterOn && next.temperatureC < 78) next.temperatureC = 82.0;
    else if (!updates.heaterOn && next.temperatureC > 30) next.temperatureC = 28.0;
    next.reactionLog.unshift({
      id: `log_heat_${stepCount}`,
      step: stepCount,
      messageZh: updates.heaterOn ? '开启酒精灯加热装置 (温度升至 ~82 °C)' : '撤去热源，体系逐渐冷却',
      category: 'condition',
    });
  }
  if (updates.electrolysisOn !== undefined) {
    next.reactionLog.unshift({
      id: `log_elec_${stepCount}`,
      step: stepCount,
      messageZh: updates.electrolysisOn ? '接通直流电解电源 (惰性石墨电极)' : '断开直流电解电源',
      category: 'condition',
    });
  }
  if (updates.catalyst !== undefined) {
    next.reactionLog.unshift({
      id: `log_cat_${stepCount}`,
      step: stepCount,
      messageZh: updates.catalyst ? `加入催化剂/反应条件: ${updates.catalyst}` : '移除催化剂',
      category: 'condition',
    });
  }

  next = runReactionSweep(next);
  next.pH = computeLabPH(next.speciesMoles, next.volumeL);
  const app = computeLiquidAppearance(next.speciesMoles, next.pH, next.indicator);
  next.liquidColorCss = app.css;
  next.liquidColorNameZh = app.nameZh;
  next.history = [
    ...next.history.slice(-39),
    { step: next.stepCount, timeSec: next.elapsedSec, tempC: next.temperatureC, pH: next.pH },
  ];
  return next;
}
