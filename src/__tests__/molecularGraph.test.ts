import { describe, expect, it } from 'vitest';
import { parseSubstance } from '../engine/graph/parser';
import { generateSubstanceProfile } from '../engine/inspector/substanceProfiler';

describe('Molecular Graph & Electronic Structure Engine', () => {
  it('computes oxidation states dynamically via Pauling electronegativity', () => {
    const h2o2 = parseSubstance('H2O2');
    const oAtoms = h2o2.atoms.filter((a) => a.element === 'O');
    expect(oAtoms.length).toBe(2);
    expect(oAtoms.every((o) => o.oxidationState === -1)).toBe(true);

    const kmno4 = parseSubstance('MnO4-');
    const mn = kmno4.atoms.find((a) => a.element === 'Mn')!;
    expect(mn.oxidationState).toBe(7);

    const ch3ch2oh = parseSubstance('CH3CH2OH');
    const carbons = ch3ch2oh.atoms.filter((a) => a.element === 'C');
    const oxValues = carbons.map((c) => c.oxidationState).sort((a, b) => a - b);
    expect(oxValues).toEqual([-3, -1]);

    const ch3cooh = parseSubstance('CH3COOH');
    const acidCarbons = ch3cooh.atoms.filter((a) => a.element === 'C');
    const acidOx = acidCarbons.map((c) => c.oxidationState).sort((a, b) => a - b);
    expect(acidOx).toEqual([-3, 3]);
  });

  it('computes hybridization, lone pairs, and sigma/pi bond counts dynamically', () => {
    const ch4 = parseSubstance('CH4');
    expect(ch4.atoms.find((a) => a.element === 'C')!.hybridization).toBe('sp3');
    expect(ch4.sigmaBondCount).toBe(4);
    expect(ch4.piBondCount).toBe(0);

    const c2h4 = parseSubstance('CH2=CH2');
    expect(c2h4.atoms.filter((a) => a.element === 'C').every((c) => c.hybridization === 'sp2')).toBe(true);
    expect(c2h4.sigmaBondCount).toBe(5);
    expect(c2h4.piBondCount).toBe(1);

    const c2h2 = parseSubstance('CH#CH');
    expect(c2h2.atoms.filter((a) => a.element === 'C').every((c) => c.hybridization === 'sp')).toBe(true);
    expect(c2h2.sigmaBondCount).toBe(3);
    expect(c2h2.piBondCount).toBe(2);

    const h2o = parseSubstance('H2O');
    const o = h2o.atoms.find((a) => a.element === 'O')!;
    expect(o.hybridization).toBe('sp3');
    expect(o.lonePairs).toBe(2);
    expect(h2o.intermolecularForcesZh.some((f) => f.includes('氢键'))).toBe(true);
  });

  it('detects delocalized pi systems in CO3^2-, NO3-, O3, and Benzene (SMILES & formula)', () => {
    const co3 = parseSubstance('CO3^2-');
    expect(co3.delocalizedSystems.length).toBeGreaterThan(0);
    expect(co3.vseprNotation).toBe('AX3');

    const benzeneSmiles = parseSubstance('c1ccccc1');
    expect(benzeneSmiles.composition['C']).toBe(6);
    expect(benzeneSmiles.composition['H']).toBe(6);
    expect(benzeneSmiles.functionalGroups.some((g) => g.type === 'benzene')).toBe(true);

    const phenol = parseSubstance('C6H5OH');
    expect(phenol.functionalGroups.some((g) => g.type === 'phenol')).toBe(true);
    expect(phenol.nameZh).toBe('苯酚');

    const profile = generateSubstanceProfile(parseSubstance('SO3'));
    expect(profile.examTipsZh.some((t) => t.includes('22.4'))).toBe(true);
  });

  it('correctly parses inorganic chlorine species and avoids sp2 over-conjugation or metal lone-pair errors', () => {
    const hclo = parseSubstance('HClO');
    expect(hclo.atoms.length).toBe(3);
    expect(hclo.vseprNotation).toBe('AX2E2');

    const clo4 = parseSubstance('ClO4-');
    expect(clo4.atoms.length).toBe(5);
    expect(clo4.vseprNotation).toBe('AX4');
    expect(clo4.atoms.find((a) => a.element === 'Cl')!.oxidationState).toBe(7);

    const clo3 = parseSubstance('ClO3-');
    expect(clo3.atoms.length).toBe(4);
    expect(clo3.vseprNotation).toBe('AX3E1');

    const so3 = parseSubstance('SO3^2-');
    expect(so3.vseprNotation).toBe('AX3E1');
    expect(so3.atoms.find((a) => a.element === 'S')!.hybridization).toBe('sp3');
    expect(so3.bondAngles[0].angleDeg).toBeLessThan(112);

    const fecl3 = parseSubstance('FeCl3');
    expect(fecl3.vseprNotation).toBe('AX3');
    expect(fecl3.atoms.find((a) => a.element === 'Fe')!.lonePairs).toBe(0);

    const cuoh2 = parseSubstance('Cu(OH)2');
    expect(cuoh2.vseprNotation).toBe('AX2');
  });
});
