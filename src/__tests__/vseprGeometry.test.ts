import { describe, expect, it } from 'vitest';
import { parseSubstance } from '../engine/graph/parser';
import { buildCrystalGraph } from '../engine/geometry/crystalBuilder';

describe('VSEPR 3D Geometry Solver & Crystal Lattice Builder', () => {
  it('solves core high school molecular bond angles accurately without hardcoded coordinates', () => {
    const co2 = parseSubstance('CO2');
    expect(co2.vseprNotation).toBe('AX2');
    expect(co2.bondAngles[0].angleDeg).toBeGreaterThan(177);
    expect(co2.isPolar).toBe(false);

    const bf3 = parseSubstance('BF3');
    expect(bf3.vseprNotation).toBe('AX3');
    expect(bf3.bondAngles[0].angleDeg).toBeCloseTo(120, 0);
    expect(bf3.isPolar).toBe(false);

    const ch4 = parseSubstance('CH4');
    expect(ch4.vseprNotation).toBe('AX4');
    expect(ch4.bondAngles[0].angleDeg).toBeCloseTo(109.5, 0);
    expect(ch4.isPolar).toBe(false);

    const nh3 = parseSubstance('NH3');
    expect(nh3.vseprNotation).toBe('AX3E1');
    expect(nh3.bondAngles[0].angleDeg).toBeGreaterThan(104.5);
    expect(nh3.bondAngles[0].angleDeg).toBeLessThan(109.2);
    expect(nh3.isPolar).toBe(true);

    const h2o = parseSubstance('H2O');
    expect(h2o.vseprNotation).toBe('AX2E2');
    expect(h2o.bondAngles[0].angleDeg).toBeGreaterThan(101.5);
    expect(h2o.bondAngles[0].angleDeg).toBeLessThan(107.0);
    expect(h2o.isPolar).toBe(true);

    const so2 = parseSubstance('SO2');
    expect(so2.vseprNotation).toBe('AX2E1');
    expect(so2.bondAngles[0].angleDeg).toBeGreaterThan(114);
    expect(so2.bondAngles[0].angleDeg).toBeLessThan(121);
    expect(so2.isPolar).toBe(true);

    const sf6 = parseSubstance('SF6');
    expect(sf6.vseprNotation).toBe('AX6');
    expect(sf6.isPolar).toBe(false);
    const has90 = sf6.bondAngles.some((a) => Math.abs(a.angleDeg - 90) < 2);
    const has180 = sf6.bondAngles.some((a) => Math.abs(a.angleDeg - 180) < 2);
    expect(has90 && has180).toBe(true);
  });

  it('builds 3D Bravais crystal unit cells with exact stoichiometry sharing rules', () => {
    const nacl = buildCrystalGraph('NaCl');
    expect(nacl.crystalSpec?.formulaUnitsZ).toBe(4);
    expect(nacl.crystalSpec?.crystalType).toBe('ionic');
    expect(nacl.crystalSpec?.unitCellContributions.every((u) => u.netAtoms === 4)).toBe(true);

    const cscl = buildCrystalGraph('CsCl');
    expect(cscl.crystalSpec?.formulaUnitsZ).toBe(1);

    const diamond = buildCrystalGraph('diamond');
    expect(diamond.crystalSpec?.formulaUnitsZ).toBe(8);
    expect(diamond.crystalSpec?.crystalType).toBe('covalent_network');

    const cu = buildCrystalGraph('Cu');
    expect(cu.crystalSpec?.packingEfficiencyPct).toBe(74);
    expect(cu.crystalSpec?.crystalType).toBe('metallic');
  });
});
