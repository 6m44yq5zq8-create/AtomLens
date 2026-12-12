import { describe, expect, it } from 'vitest';
import { solveReaction } from '../engine/reactions/reactionSolver';

describe('Subgraph-Matching Organic Reaction & Graph Transformation Engine', () => {
  it('applies Markovnikov addition on unsymmetrical alkenes', () => {
    const rxn = solveReaction(['CH3CH=CH2', 'HBr']);
    expect(rxn.occurred).toBe(true);
    expect(rxn.category).toBe('addition');
    expect(rxn.products[0].graph.nameZh).toContain('2-溴');
    expect(rxn.graphDiff.atomIdMappingPreserved).toBe(true);
    expect(rxn.graphDiff.formedBonds.some((b) => b.fromElement === 'C' && b.toElement === 'Br')).toBe(true);
  });

  it('applies Zaitsev elimination and rejects substrates without beta-H', () => {
    const zaitsev = solveReaction(['CH3CH(OH)CH2CH3'], { temperature: 'heat', catalyst: 'H2SO4_conc' });
    expect(zaitsev.occurred).toBe(true);
    expect(zaitsev.category).toBe('elimination');
    const alkeneProd = zaitsev.products.find((p) => p.formula !== 'H2O')!;
    expect(alkeneProd.graph.nameZh).toContain('2-丁烯');

    const noBeta = solveReaction(['CH3OH'], { temperature: 'heat', catalyst: 'H2SO4_conc' });
    expect(noBeta.occurred).toBe(false);
    expect(noBeta.ruleExplanationZh).toContain('β-H');
  });

  it('enforces alcohol oxidation ladder (1° -> aldehyde/acid, 2° -> ketone, 3° rejected)', () => {
    const prim = solveReaction(['CH3CH2OH', 'O2'], { temperature: 'heat', catalyst: 'Cu' });
    expect(prim.occurred).toBe(true);
    expect(prim.products.some((p) => p.graph.functionalGroups.some((g) => g.type === 'aldehyde'))).toBe(true);

    const sec = solveReaction(['CH3CH(OH)CH3', 'O2'], { temperature: 'heat', catalyst: 'Cu' });
    expect(sec.occurred).toBe(true);
    expect(sec.products.some((p) => p.graph.functionalGroups.some((g) => g.type === 'ketone'))).toBe(true);

    const tert = solveReaction(['(CH3)3COH', 'O2'], { temperature: 'heat', catalyst: 'Cu' });
    expect(tert.occurred).toBe(false);
  });

  it('executes acyl-oxygen cleavage esterification and alkaline saponification', () => {
    const ester = solveReaction(['CH3COOH', 'CH3CH2OH'], { temperature: 'heat', catalyst: 'H2SO4_conc' });
    expect(ester.occurred).toBe(true);
    expect(ester.isReversible).toBe(true);
    expect(ester.products.some((p) => p.graph.functionalGroups.some((g) => g.type === 'ester'))).toBe(true);
    // Verify acyl C-O bond broke and new C-O ester bond formed in GraphDiff
    expect(ester.graphDiff.brokenBonds.some((b) => b.fromElement === 'C' && b.toElement === 'O')).toBe(true);
    expect(ester.graphDiff.formedBonds.some((b) => b.fromElement === 'C' && b.toElement === 'O')).toBe(true);

    const sap = solveReaction(['CH3COOCH2CH3', 'NaOH'], { temperature: 'heat' });
    expect(sap.occurred).toBe(true);
    expect(sap.isReversible).toBe(false);
    expect(sap.products.some((p) => p.formula === 'CH3COONa')).toBe(true);
  });

  it('enforces phenol vs carboxyl pKa reactivity and aromatic catalyst rules', () => {
    const phNahco3 = solveReaction(['C6H5OH', 'NaHCO3']);
    expect(phNahco3.occurred).toBe(false);

    const phNa2co3 = solveReaction(['C6H5OH', 'Na2CO3']);
    expect(phNa2co3.occurred).toBe(true);
    expect(phNa2co3.products.some((p) => p.formula === 'NaHCO3')).toBe(true);

    const bzNoCat = solveReaction(['C6H6', 'Br2']);
    expect(bzNoCat.occurred).toBe(false);

    const bzCat = solveReaction(['C6H6', 'Br2'], { catalyst: 'FeBr3' });
    expect(bzCat.occurred).toBe(true);
    expect(bzCat.products.some((p) => p.formula === 'C6H5Br')).toBe(true);
  });
});
