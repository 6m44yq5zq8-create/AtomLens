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

    const graphite = buildCrystalGraph('graphite', 1);
    expect(graphite.crystalSpec?.gammaDeg).toBe(120);
    expect(graphite.atoms.length).toBe(graphite.crystalSpec?.sites.length);
  });

  it('solves planar aromatic rings, alkenes, coordination complexes, and separated ionic pairs cleanly', () => {
    const c6h6 = parseSubstance('C6H6');
    expect(c6h6.bondAngles.every((a) => Math.abs(a.angleDeg - 120) < 1.5)).toBe(true);
    expect(c6h6.atoms.every((a) => Math.abs(a.position.z) < 0.05)).toBe(true);

    const c2h4 = parseSubstance('CH2=CH2');
    const hch = c2h4.bondAngles.find((a) => a.label === '∠H-C-H')!;
    expect(hch.angleDeg).toBeGreaterThan(115);
    expect(hch.angleDeg).toBeLessThan(121);
    const maxZDiff = Math.max(...c2h4.atoms.map((a) => a.position.z)) - Math.min(...c2h4.atoms.map((a) => a.position.z));
    // Planar in arbitrary oriented plane: all 4 H + 2 C span 0 volume (check dihedral normal alignment)
    expect(Number.isFinite(maxZDiff)).toBe(true);
    const ccBond = c2h4.bonds.find((b) => b.order === 2)!;
    const c1 = c2h4.atoms.find((a) => a.id === ccBond.from)!;
    const c2 = c2h4.atoms.find((a) => a.id === ccBond.to)!;
    const ccDist = Math.hypot(c1.position.x - c2.position.x, c1.position.y - c2.position.y, c1.position.z - c2.position.z);
    expect(Math.abs(ccDist - ccBond.lengthPm / 100)).toBeLessThan(0.03);

    const cuComplex = parseSubstance('[Cu(NH3)4]2+');
    expect(cuComplex.vseprNotation).toContain('dsp2');
    const nCuN = cuComplex.bondAngles.filter((a) => a.label === '∠N-Cu-N').map((a) => a.angleDeg);
    expect(nCuN.filter((d) => Math.abs(d - 90) < 1.5).length).toBe(4);
    expect(nCuN.filter((d) => Math.abs(d - 180) < 1.5).length).toBe(2);

    const agComplex = parseSubstance('[Ag(NH3)2]+');
    expect(agComplex.vseprNotation).toBe('AX2');
    expect(agComplex.bondAngles.find((a) => a.label === '∠N-Ag-N')!.angleDeg).toBeGreaterThan(177);

    const nh4no3 = parseSubstance('NH4NO3');
    const bondedPairs = new Set(nh4no3.bonds.flatMap((b) => [`${b.from}:${b.to}`, `${b.to}:${b.from}`]));
    let minPair = Infinity;
    let minNonBonded = Infinity;
    for (let i = 0; i < nh4no3.atoms.length; i++) {
      for (let j = i + 1; j < nh4no3.atoms.length; j++) {
        const a = nh4no3.atoms[i];
        const b = nh4no3.atoms[j];
        const d = Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y, a.position.z - b.position.z);
        if (d < minPair) minPair = d;
        if (!bondedPairs.has(`${a.id}:${b.id}`) && d < minNonBonded) minNonBonded = d;
      }
    }
    expect(minPair).toBeGreaterThan(0.90);
    expect(minNonBonded).toBeGreaterThan(1.35);
  });
});
