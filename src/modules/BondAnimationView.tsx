import React, { useEffect, useMemo, useState } from 'react';
import { Play, Pause, RotateCcw, FastForward } from 'lucide-react';
import { LiquidGlassCard } from '../components/ui/LiquidGlassCard';
import { FormulaText } from '../components/ui/FormulaText';
import { Reaction3DCanvas } from '../components/three/Reaction3DCanvas';
import { useAppContext } from '../context/AppContext';
import { buildReactionTrajectory } from '../engine/animation/reactionAnimator';
import { solveReaction } from '../engine/reactions/reactionSolver';
import type { ReactionCondition } from '../engine/reactions/types';

interface DemoTrigger {
  label: string;
  reactants: string[];
  cond: Partial<ReactionCondition>;
}

const ALGORITHMIC_DEMO_TRIGGERS: DemoTrigger[] = [
  { label: '乙酸酯化 (CH3COOH + C2H5OH)', reactants: ['CH3COOH', 'CH3CH2OH'], cond: { temperature: 'heat', catalyst: 'H2SO4_conc' } },
  { label: '丙烯马氏加成 (CH3CH=CH2 + HBr)', reactants: ['CH3CH=CH2', 'HBr'], cond: { temperature: 'room' } },
  { label: '2-丁醇扎伊采夫消去', reactants: ['CH3CH(OH)CH2CH3'], cond: { temperature: 'heat', catalyst: 'H2SO4_conc' } },
  { label: '乙醇催化氧化 (Cu, Δ)', reactants: ['CH3CH2OH', 'O2'], cond: { temperature: 'heat', catalyst: 'Cu' } },
  { label: '乙烯与溴加成', reactants: ['CH2=CH2', 'Br2'], cond: { temperature: 'room' } },
  { label: '乙醛加氢还原', reactants: ['CH3CHO', 'H2'], cond: { temperature: 'heat', catalyst: 'Ni' } },
  { label: '铜与稀硝酸氧化还原', reactants: ['Cu', 'HNO3'], cond: { temperature: 'room', concentration: 'dilute' } },
];

export const BondAnimationView: React.FC = () => {
  const { activeReaction, setActiveReaction, selectSubstance } = useAppContext();
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<0.5 | 1 | 2>(1);

  const trajectory = useMemo(() => buildReactionTrajectory(activeReaction), [activeReaction]);
  const frame = useMemo(() => trajectory.sampleFrame(progress), [trajectory, progress]);

  // Playback loop
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setProgress((prev) => {
        const next = prev + dt * 0.14 * speed;
        return next > 1 ? 0 : next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed]);

  const handleLoadDemo = (demo: DemoTrigger) => {
    const res = solveReaction(demo.reactants, demo.cond);
    setActiveReaction(res);
    setProgress(0);
    setPlaying(true);
  };

  // Build SVG path for Potential Energy Curve
  const energySvgData = useMemo(() => {
    const pts = trajectory.energyCurve;
    const minE = Math.min(...pts.map((p) => p.energyKj)) - 10;
    const maxE = Math.max(...pts.map((p) => p.energyKj)) + 15;
    const w = 230;
    const h = 100;
    const toX = (p: number) => 12 + p * (w - 24);
    const toY = (e: number) => h - 12 - ((e - minE) / Math.max(1, maxE - minE)) * (h - 24);
    const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${toX(p.progress).toFixed(1)},${toY(p.energyKj).toFixed(1)}`).join(' ');
    const curX = toX(progress);
    const curY = toY(frame.currentEnergyKj);
    return { d, curX, curY, tsX: toX(0.48), tsY: toY(trajectory.transitionBarrierKj), w, h };
  }, [trajectory, progress, frame.currentEnergyKj]);

  return (
    <div className="module-stage">
      {/* Left Algorithmic Reaction Triggers & Diff Readout */}
      <LiquidGlassCard className="left-drawer">
        <div style={{ fontSize: 12, fontWeight: 650, color: 'var(--ink-primary)' }}>
          实时算例切换 (规则引擎即时构建)
        </div>
        <div className="left-drawer__list" style={{ gap: 5 }}>
          {ALGORITHMIC_DEMO_TRIGGERS.map((d) => {
            const isCurr = activeReaction.reactants.map((r) => r.formula).join('+') === d.reactants.join('+');
            return (
              <button
                key={d.label}
                type="button"
                className={`catalog-item ${isCurr ? 'catalog-item--active' : ''}`}
                onClick={() => handleLoadDemo(d)}
              >
                <span>{d.label}</span>
              </button>
            );
          })}
        </div>

        <hr className="hairline-divider" />

        <div style={{ fontSize: 11.5, fontWeight: 650, color: 'var(--accent)' }}>
          分子图 Diff 成断键解析
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 200, overflowY: 'auto' }}>
          {activeReaction.graphDiff.brokenBonds.map((bb, idx) => (
            <div key={`brk_${idx}`} className="inspector-tip-item" style={{ fontSize: 11, borderLeft: '2px solid #b45309' }}>
              断裂：<span className="mono">{bb.fromElement}—{bb.toElement}</span> (键级 {bb.oldOrder}{bb.newOrder ? `→${bb.newOrder}` : '→0'} · {bb.bondEnergyKjMol} kJ/mol)
            </div>
          ))}
          {activeReaction.graphDiff.formedBonds.map((fb, idx) => (
            <div key={`frm_${idx}`} className="inspector-tip-item" style={{ fontSize: 11, borderLeft: '2px solid var(--accent)' }}>
              形成：<span className="mono">{fb.fromElement}—{fb.toElement}</span> (键级 {fb.oldOrder ?? 0}→{fb.newOrder} · {fb.bondEnergyKjMol} kJ/mol)
            </div>
          ))}
          {activeReaction.graphDiff.hybridizationChanges.map((hc, idx) => (
            <div key={`hyb_${idx}`} className="inspector-tip-item" style={{ fontSize: 11 }}>
              杂化跃迁：<span className="mono">{hc.element} ({hc.before} → {hc.after})</span>
            </div>
          ))}
        </div>
      </LiquidGlassCard>

      {/* Main 3D Reaction Stage */}
      <LiquidGlassCard className="stage-canvas-wrap">
        <Reaction3DCanvas
          frame={frame}
          onSelectSpeciesFormula={(f) => selectSubstance(f, false)}
        />

        {/* Top Non-Overlapping HUD Row: Equation Pills + Potential Energy Profile */}
        <div
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            right: 12,
            zIndex: 10,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12,
            pointerEvents: 'none',
          }}
        >
          <LiquidGlassCard
            variant="elevated"
            style={{
              padding: '10px 14px',
              borderRadius: 'var(--radius-md)',
              flex: '1 1 auto',
              minWidth: 0,
              maxWidth: 420,
              pointerEvents: 'auto',
            }}
          >
            <div style={{ fontSize: 11.5, fontWeight: 650, color: 'var(--accent)', marginBottom: 5 }}>
              {activeReaction.categoryZh}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 5 }}>
              {activeReaction.reactants.map((r, i) => (
                <React.Fragment key={`r_${r.formula}_${i}`}>
                  {i > 0 && <span>+</span>}
                  <button
                    type="button"
                    className="pill-tag pill-tag--clickable"
                    onClick={() => selectSubstance(r.graph, false)}
                    title="点击在右侧检查器查看该反应物详情"
                  >
                    {r.coefficient > 1 && <span className="mono">{r.coefficient}</span>}
                    <FormulaText formula={r.formula} />
                  </button>
                </React.Fragment>
              ))}
              <span className="mono">{activeReaction.isReversible ? '⇌' : '='}</span>
              {activeReaction.products.map((p, i) => {
                const isOrganicProd =
                  (p.graph.composition['C'] ?? 0) > 0 &&
                  p.formula !== 'CO2' &&
                  p.formula !== 'CO' &&
                  p.graph.nameZh &&
                  p.graph.nameZh !== p.formula;
                return (
                  <React.Fragment key={`p_${p.formula}_${i}`}>
                    {i > 0 && <span>+</span>}
                    <button
                      type="button"
                      className="pill-tag pill-tag--accent pill-tag--clickable"
                      onClick={() => selectSubstance(p.graph, false)}
                      title="点击在右侧检查器查看该产物详情"
                    >
                      {p.coefficient > 1 && <span className="mono">{p.coefficient}</span>}
                      <FormulaText formula={p.formula} />
                      {isOrganicProd && (
                        <span style={{ fontSize: 10.5, fontWeight: 500, opacity: 0.85 }}>
                          · {p.graph.nameZh}
                        </span>
                      )}
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          </LiquidGlassCard>

          <LiquidGlassCard
            variant="elevated"
            style={{
              padding: '10px 12px',
              borderRadius: 'var(--radius-md)',
              flex: '0 0 248px',
              pointerEvents: 'auto',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontWeight: 650, marginBottom: 4 }}>
              <span>反应历程势能面 E(ξ)</span>
              <span className="mono" style={{ color: 'var(--accent)' }}>
                ΔH = {activeReaction.deltaHKjMol > 0 ? `+${activeReaction.deltaHKjMol}` : activeReaction.deltaHKjMol} kJ/mol
              </span>
            </div>
            <svg width={energySvgData.w} height={energySvgData.h} style={{ display: 'block' }}>
              <path d={energySvgData.d} fill="none" stroke="var(--accent)" strokeWidth="2" />
              <text x={energySvgData.tsX} y={Math.max(12, energySvgData.tsY - 6)} textAnchor="middle" fontSize="10" fill="var(--ink-secondary)">
                过渡态 ‡
              </text>
              <circle cx={energySvgData.curX} cy={energySvgData.curY} r="4.5" fill="var(--accent)" stroke="#ffffff" strokeWidth="1.5" />
            </svg>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--ink-muted)' }} className="mono">
              <span>Ea = {activeReaction.activationEnergyKjMol} kJ/mol</span>
              <span>当前 {frame.currentEnergyKj} kJ</span>
            </div>
          </LiquidGlassCard>
        </div>

        {/* Bottom Playback & Phase Scrubber */}
        <div className="stage-overlay-bl">
          <LiquidGlassCard variant="elevated" style={{ flex: 1, padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button type="button" className="glass-btn glass-btn--primary" onClick={() => setPlaying((p) => !p)}>
                  {playing ? <Pause size={13} /> : <Play size={13} />}
                  <span>{playing ? '暂停' : '播放'}</span>
                </button>
                <button
                  type="button"
                  className="glass-btn"
                  onClick={() => {
                    setPlaying(false);
                    setProgress(0);
                  }}
                >
                  <RotateCcw size={13} />
                </button>
                <button
                  type="button"
                  className="glass-btn"
                  onClick={() => setSpeed((s) => (s === 0.5 ? 1 : s === 1 ? 2 : 0.5))}
                >
                  <FastForward size={13} />
                  <span className="mono">{speed}×</span>
                </button>
              </div>

              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-primary)' }}>{frame.phaseZh}</span>

              <div style={{ display: 'flex', gap: 4 }}>
                {[
                  { label: '趋近', p: 0.1 },
                  { label: '过渡态', p: 0.48 },
                  { label: '断成键', p: 0.68 },
                  { label: '产物', p: 0.96 },
                ].map((st) => (
                  <button
                    key={st.label}
                    type="button"
                    className="glass-btn"
                    style={{ padding: '3px 8px', fontSize: 11 }}
                    onClick={() => {
                      setPlaying(false);
                      setProgress(st.p);
                    }}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <input
                type="range"
                min={0}
                max={1}
                step={0.005}
                value={progress}
                onChange={(e) => {
                  setPlaying(false);
                  setProgress(parseFloat(e.target.value));
                }}
                style={{ flex: 1, accentColor: 'var(--accent)' }}
                aria-label="反应进程时间轴"
              />
              <span className="mono" style={{ fontSize: 11.5, width: 42, textAlign: 'right' }}>
                {Math.round(progress * 100)}%
              </span>
            </div>
          </LiquidGlassCard>
        </div>
      </LiquidGlassCard>
    </div>
  );
};
