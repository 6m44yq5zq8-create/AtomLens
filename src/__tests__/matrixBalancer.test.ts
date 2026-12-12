import { describe, expect, it } from 'vitest';
import { balanceStoichiometryMatrix } from '../engine/stoichiometry/matrixBalancer';
import { parseFormulaComposition } from '../engine/graph/inorganicBuilder';

function sp(formula: string) {
  const { composition, charge } = parseFormulaComposition(formula);
  return { formula, composition, charge };
}

describe('Gaussian-Jordan Exact Rational Stoichiometry Matrix Balancer', () => {
  it('balances KMnO4 + conc HCl -> KCl + MnCl2 + Cl2 + H2O', () => {
    const res = balanceStoichiometryMatrix(
      [sp('KMnO4'), sp('HCl')],
      [sp('KCl'), sp('MnCl2'), sp('Cl2'), sp('H2O')]
    );
    expect(res.balanced).toBe(true);
    expect(res.reactantCoeffs).toEqual([2, 16]);
    expect(res.productCoeffs).toEqual([2, 2, 5, 8]);
  });

  it('balances Cu + dilute/concentrated HNO3', () => {
    const dil = balanceStoichiometryMatrix(
      [sp('Cu'), sp('HNO3')],
      [sp('Cu(NO3)2'), sp('NO'), sp('H2O')]
    );
    expect(dil.balanced).toBe(true);
    expect(dil.reactantCoeffs).toEqual([3, 8]);
    expect(dil.productCoeffs).toEqual([3, 2, 4]);

    const conc = balanceStoichiometryMatrix(
      [sp('Cu'), sp('HNO3')],
      [sp('Cu(NO3)2'), sp('NO2'), sp('H2O')]
    );
    expect(conc.balanced).toBe(true);
    expect(conc.reactantCoeffs).toEqual([1, 4]);
    expect(conc.productCoeffs).toEqual([1, 2, 2]);
  });

  it('balances FeS2 + O2 -> Fe2O3 + SO2 and K2Cr2O7 + FeSO4 + H2SO4', () => {
    const pyrite = balanceStoichiometryMatrix(
      [sp('FeS2'), sp('O2')],
      [sp('Fe2O3'), sp('SO2')]
    );
    expect(pyrite.balanced).toBe(true);
    expect(pyrite.reactantCoeffs).toEqual([4, 11]);
    expect(pyrite.productCoeffs).toEqual([2, 8]);

    const cr = balanceStoichiometryMatrix(
      [sp('K2Cr2O7'), sp('FeSO4'), sp('H2SO4')],
      [sp('K2SO4'), sp('Cr2(SO4)3'), sp('Fe2(SO4)3'), sp('H2O')]
    );
    expect(cr.balanced).toBe(true);
    expect(cr.reactantCoeffs).toEqual([1, 6, 7]);
    expect(cr.productCoeffs).toEqual([1, 1, 3, 7]);
  });

  it('balances ionic charge-conserving equations and organic combustion', () => {
    const ionic = balanceStoichiometryMatrix(
      [sp('MnO4-'), sp('Fe2+'), sp('H+')],
      [sp('Mn2+'), sp('Fe3+'), sp('H2O')]
    );
    expect(ionic.balanced).toBe(true);
    expect(ionic.reactantCoeffs).toEqual([1, 5, 8]);
    expect(ionic.productCoeffs).toEqual([1, 5, 4]);

    const eth = balanceStoichiometryMatrix(
      [sp('C2H5OH'), sp('O2')],
      [sp('CO2'), sp('H2O')]
    );
    expect(eth.balanced).toBe(true);
    expect(eth.reactantCoeffs).toEqual([1, 3]);
    expect(eth.productCoeffs).toEqual([2, 3]);
  });
});
