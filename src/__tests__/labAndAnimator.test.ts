import { describe, expect, it } from 'vitest';
import { solveReaction } from '../engine/reactions/reactionSolver';
import { buildReactionTrajectory } from '../engine/animation/reactionAnimator';
import { addReagentToLab, createInitialLabState, updateLabControls } from '../engine/lab/labSimulator';

describe('3D Reaction Animator & Virtual Lab Simulator', () => {
  it('computes continuous NaN-free 3D frames across bond-breaking and bond-forming stages', () => {
    const rxn = solveReaction(['CH3COOH', 'CH3CH2OH'], { temperature: 'heat', catalyst: 'H2SO4_conc' });
    const traj = buildReactionTrajectory(rxn);
    expect(traj.energyCurve.length).toBeGreaterThan(20);

    for (const t of [0, 0.25, 0.48, 0.72, 1.0]) {
      const f = traj.sampleFrame(t);
      expect(f.atoms.length).toBeGreaterThan(5);
      for (const a of f.atoms) {
        expect(Number.isFinite(a.position.x)).toBe(true);
        expect(Number.isFinite(a.position.y)).toBe(true);
        expect(Number.isFinite(a.position.z)).toBe(true);
      }
      expect(f.bonds.length).toBeGreaterThan(0);
    }
    // Midpoint should contain electron redistribution packets
    const mid = traj.sampleFrame(0.5);
    expect(mid.electronPackets.length).toBeGreaterThan(0);
  });

  it('tracks pH shift, amphoteric precipitate dissolution, and thermal decomposition in Virtual Lab', () => {
    let lab = createInitialLabState();
    expect(lab.pH).toBe(7);

    lab = addReagentToLab(lab, 'HCl', 0.05, 0.025);
    expect(lab.pH).toBeLessThan(2);

    lab = addReagentToLab(lab, 'NaOH', 0.05, 0.025);
    expect(lab.pH).toBeCloseTo(7, 1);
    expect(lab.temperatureC).toBeGreaterThan(25);

    // AlCl3 + limited NaOH -> Al(OH)3 precipitate, then excess NaOH -> dissolves!
    let amphLab = createInitialLabState();
    amphLab = addReagentToLab(amphLab, 'AlCl3', 0.05, 0.025);
    amphLab = addReagentToLab(amphLab, 'NaOH', 0.10, 0.025);
    expect(amphLab.precipitates['Al(OH)3']?.moles ?? 0).toBeGreaterThan(0);

    amphLab = addReagentToLab(amphLab, 'NaOH', 0.20, 0.05);
    expect(amphLab.precipitates['Al(OH)3']?.moles ?? 0).toBe(0);

    // CuSO4 + NaOH + heat -> Cu(OH)2 -> CuO black solid
    let cuLab = createInitialLabState();
    cuLab = addReagentToLab(cuLab, 'CuSO4', 0.05, 0.025);
    cuLab = addReagentToLab(cuLab, 'NaOH', 0.12, 0.025);
    expect(cuLab.precipitates['Cu(OH)2']?.moles ?? 0).toBeGreaterThan(0);

    cuLab = updateLabControls(cuLab, { heaterOn: true });
    expect(cuLab.precipitates['CuO']?.moles ?? 0).toBeGreaterThan(0);
  });
});
