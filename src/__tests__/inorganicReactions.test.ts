import { describe, expect, it } from 'vitest';
import { solveReaction } from '../engine/reactions/reactionSolver';
import { generateReactionNetwork } from '../engine/reactions/networkGenerator';

describe('Rule-Based Inorganic Reaction Deduction Engine', () => {
  it('deduces precipitation & ionic equations from solubility matrix', () => {
    const ba = solveReaction(['BaCl2', 'Na2SO4']);
    expect(ba.occurred).toBe(true);
    expect(ba.products.some((p) => p.formula === 'BaSO4' && p.isPrecipitate)).toBe(true);
    expect(ba.ionicEquationText).toContain('Ba2+');
    expect(ba.ionicEquationText).toContain('SO4^2-');

    const ag = solveReaction(['AgNO3', 'NaCl']);
    expect(ag.occurred).toBe(true);
    expect(ag.products.some((p) => p.formula === 'AgCl' && p.isPrecipitate)).toBe(true);
  });

  it('deduces amphoteric stepwise reactions (AlCl3 + limited vs excess NaOH)', () => {
    const lim = solveReaction(['AlCl3', 'NaOH'], { excessReactantIndex: 0 });
    expect(lim.occurred).toBe(true);
    expect(lim.products.some((p) => p.formula === 'Al(OH)3')).toBe(true);
    expect(lim.equationText).toContain('3NaOH');

    const exc = solveReaction(['AlCl3', 'NaOH'], { excessReactantIndex: 1 });
    expect(exc.occurred).toBe(true);
    expect(exc.products.some((p) => p.formula === 'Na[Al(OH)4]')).toBe(true);
    expect(exc.equationText).toContain('4NaOH');
  });

  it('deduces pKa-driven acid-base displacement and stepwise CO2 + Ca(OH)2', () => {
    const carb = solveReaction(['Na2CO3', 'HCl'], { excessReactantIndex: 1 });
    expect(carb.occurred).toBe(true);
    expect(carb.products.some((p) => p.formula === 'CO2' && p.isGas)).toBe(true);

    const co2Lim = solveReaction(['CO2', 'Ca(OH)2'], { excessReactantIndex: 1 });
    expect(co2Lim.products.some((p) => p.formula === 'CaCO3')).toBe(true);

    const co2Exc = solveReaction(['CO2', 'Ca(OH)2'], { excessReactantIndex: 0 });
    expect(co2Exc.products.some((p) => p.formula === 'Ca(HCO3)2')).toBe(true);
  });

  it('deduces E° redox, concentration-dependent HNO3, and cold conc passivation', () => {
    const feCu = solveReaction(['FeCl3', 'Cu']);
    expect(feCu.occurred).toBe(true);
    expect(feCu.equationText).toContain('2FeCl3 + Cu = 2FeCl2 + CuCl2');

    const dilN = solveReaction(['Cu', 'HNO3'], { concentration: 'dilute' });
    expect(dilN.occurred).toBe(true);
    expect(dilN.products.some((p) => p.formula === 'NO')).toBe(true);

    const concN = solveReaction(['Cu', 'HNO3'], { concentration: 'concentrated' });
    expect(concN.occurred).toBe(true);
    expect(concN.products.some((p) => p.formula === 'NO2')).toBe(true);

    const passiv = solveReaction(['Fe', 'HNO3'], { concentration: 'concentrated', temperature: 'room' });
    expect(passiv.occurred).toBe(false);
    expect(passiv.category).toBe('passivation');

    const mno2 = solveReaction(['MnO2', 'HCl'], { concentration: 'concentrated', temperature: 'heat' });
    expect(mno2.occurred).toBe(true);
    expect(mno2.products.some((p) => p.formula === 'Cl2')).toBe(true);
  });

  it('deduces aqueous electrolysis via discharge order & generates reaction networks', () => {
    const nacl = solveReaction(['NaCl'], { electrolysis: true });
    expect(nacl.occurred).toBe(true);
    expect(nacl.products.some((p) => p.formula === 'Cl2')).toBe(true);
    expect(nacl.products.some((p) => p.formula === 'H2')).toBe(true);
    expect(nacl.products.some((p) => p.formula === 'NaOH')).toBe(true);

    const cuso4 = solveReaction(['CuSO4'], { electrolysis: true });
    expect(cuso4.occurred).toBe(true);
    expect(cuso4.products.some((p) => p.formula === 'Cu')).toBe(true);
    expect(cuso4.products.some((p) => p.formula === 'O2')).toBe(true);

    const net = generateReactionNetwork('Fe', 10);
    expect(net.nodes.length).toBeGreaterThan(3);
    expect(net.edges.length).toBeGreaterThan(3);
  });
});
