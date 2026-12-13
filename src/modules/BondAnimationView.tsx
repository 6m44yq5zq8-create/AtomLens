import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, FastForward, Tag } from 'lucide-react';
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

const DEMO_REACTIONS: DemoTrigger[] = [
  { label: '乙酸 + 乙醇 · 酯化', reactants: ['CH3COOH', 'CH3CH2OH'], cond: { temperature: 'heat', catalyst: 'H2SO4_conc' } },
  { label: '丙烯 + HBr · 加成', reactants: ['CH3CH=CH2', 'HBr'], cond: { temperature: 'room' } },
  { label: '2-丁醇 · 消去', reactants: ['CH3CH(OH)CH2CH3'], cond: { temperature: 'heat', catalyst: 'H2SO4_conc' } },
  { label: '乙醇 + O2 · 催化氧化', reactants: ['CH3CH2OH', 'O2'], cond: { temperature: 'heat', catalyst: 'Cu' } },
  { label: '乙烯 + Br2 · 加成', reactants: ['CH2=CH2', 'Br2'], cond: { temperature: 'room' } },
  { label: '乙醛 + H2 · 还原', reactants: ['CH3CHO', 'H2'], cond: { temperature: 'heat', catalyst: 'Ni' } },
  { label: 'Cu + 稀 HNO3 · 氧化还原', reactants: ['Cu', 'HNO3'], cond: { temperature: 'room', concentration: 'dilute' } },
];

export const BondAnimationView: React.FC = () => {
  const { activeReaction, setActiveReaction, selectSubstance, resolvedTheme } = useAppContext();
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<0.5 | 1 | 2>(1);
  const [showLabels, setShowLabels] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);

  const svgDragRef = useRef(false);
  const reactionKey = activeReaction.id + '_' + activeReaction.equationText;

  // Reset timeline whenever reaction changes (e.g., launched from Deduction or Lab)
  useEffect(() => {
    setProgress(0);
    setPlaying(true);
  }, [reactionKey]);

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

  // Keyboard shortcuts for animation playback (Space, ArrowLeft, ArrowRight)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === 'ArrowLeft') {
        setPlaying(false);
        setProgress((p) => Math.max(0, p - 0.05));
      } else if (e.key === 'ArrowRight') {
        setPlaying(false);
        setProgress((p) => Math.min(1, p + 0.05));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleLoadDemo = (demo: DemoTrigger) => {
    const res = solveReaction(demo.reactants, demo.cond);
    setActiveReaction(res);
  };

  // Build SVG path for Potential Energy Curve
  const energySvgData = useMemo(() => {
    const pts = trajectory.energyCurve;
    const minE = Math.min(...pts.map((p) => p.energyKj)) - 10;
    const maxE = Math.max(...pts.map((p) => p.energyKj)) + 15;
    const w = 200;
    const h = 84;
    const toX = (p: number) => 12 + p * (w - 24);
    const toY = (e: number) => h - 10 - ((e - minE) / Math.max(1, maxE - minE)) * (h - 20);
    const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${toX(p.progress).toFixed(1)},${toY(p.energyKj).toFixed(1)}`).join(' ');
    const curX = toX(progress);
    const curY = toY(frame.currentEnergyKj);
    return { d, curX, curY, tsX: toX(0.48), tsY: toY(trajectory.transitionBarrierKj), w, h };
  }, [trajectory, progress, frame.currentEnergyKj]);

  const scrubEnergySvg = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * energySvgData.w;
    const p = Math.max(0, Math.min(1, (x - 12) / (energySvgData.w - 24)));
    setPlaying(false);
    setProgress(p);
  };

  return (
    <div className="module-stage">
      {/* Left Reaction Demos & Bond Diff */}
      <LiquidGlassCard className="left-drawer">
        <div style={{ fontSize: 12, fontWeight: 650, color: 'var(--ink-primary)' }}>
          示例反应
        </div>
        <div className="left-drawer__list" style={{ gap: 4, flex: '1 1 50%', minHeight: 110 }}>
          {DEMO_REACTIONS.map((d) => {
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
          成断键变化
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, flex: '1 1 50%', minHeight: 90, overflowY: 'auto' }}>
          {activeReaction.graphDiff.brokenBonds.map((bb, idx) => (
            <div key={`brk_${idx}`} className="inspector-tip-item" style={{ fontSize: 11, borderLeft: '2px solid var(--status-warn)' }}>
              断键：<span className="mono">{bb.fromElement}—{bb.toElement}</span> · {bb.oldOrder}→{bb.newOrder ?? 0}（{bb.bondEnergyKjMol} kJ/mol）
            </div>
          ))}
          {activeReaction.graphDiff.formedBonds.map((fb, idx) => (
            <div key={`frm_${idx}`} className="inspector-tip-item" style={{ fontSize: 11, borderLeft: '2px solid var(--accent)' }}>
              成键：<span className="mono">{fb.fromElement}—{fb.toElement}</span> · {fb.oldOrder ?? 0}→{fb.newOrder}（{fb.bondEnergyKjMol} kJ/mol）
            </div>
          ))}
          {activeReaction.graphDiff.hybridizationChanges.map((hc, idx) => (
            <div key={`hyb_${idx}`} className="inspector-tip-item" style={{ fontSize: 11 }}>
              杂化：<span className="mono">{hc.element} {hc.before} → {hc.after}</span>
            </div>
          ))}
        </div>
      </LiquidGlassCard>

      {/* Main 3D Reaction Stage */}
      <LiquidGlassCard className="stage-canvas-wrap">
        <Reaction3DCanvas
          frame={frame}
          resolvedTheme={resolvedTheme}
          reactionKey={reactionKey}
          showLabels={showLabels}
          resetSignal={resetSignal}
          onSelectSpeciesFormula={(f) => selectSubstance(f, false)}
        />

        {/* Top Non-Overlapping HUD Row: Equation Pills + Interactive Energy Curve */}
        <div className="stage-hud-top">
          <LiquidGlassCard
            variant="elevated"
            style={{
              padding: '9px 12px',
              borderRadius: 'var(--radius-md)',
              flex: '1 1 auto',
              minWidth: 0,
              maxWidth: 420,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 650, color: 'var(--accent)', marginBottom: 4 }}>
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
              padding: '8px 11px',
              borderRadius: 'var(--radius-md)',
              flex: '0 0 220px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontWeight: 650, marginBottom: 2 }}>
              <span>势能面</span>
              <span className="mono" style={{ color: 'var(--accent)' }}>
                ΔH {activeReaction.deltaHKjMol > 0 ? `+${activeReaction.deltaHKjMol}` : activeReaction.deltaHKjMol} kJ/mol
              </span>
            </div>
            <svg
              width={energySvgData.w}
              height={energySvgData.h}
              style={{ display: 'block', cursor: 'ew-resize', touchAction: 'none' }}
              onPointerDown={(e) => {
                svgDragRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                scrubEnergySvg(e);
              }}
              onPointerMove={(e) => {
                if (svgDragRef.current) scrubEnergySvg(e);
              }}
              onPointerUp={() => {
                svgDragRef.current = false;
              }}
            >
              <path d={energySvgData.d} fill="none" stroke="var(--accent)" strokeWidth="2" />
              <text x={energySvgData.tsX} y={Math.max(11, energySvgData.tsY - 5)} textAnchor="middle" fontSize="9.5" fill="var(--ink-secondary)">
                过渡态
              </text>
              <circle cx={energySvgData.curX} cy={energySvgData.curY} r="4.5" fill="var(--accent)" stroke="var(--surface-solid)" strokeWidth="1.5" />
            </svg>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--ink-muted)' }} className="mono">
              <span>Ea {activeReaction.activationEnergyKjMol} kJ/mol</span>
              <span>{frame.currentEnergyKj} kJ</span>
            </div>
          </LiquidGlassCard>
        </div>

        {/* Bottom Playback & Phase Scrubber */}
        <div className="stage-overlay-bl">
          <LiquidGlassCard variant="elevated" style={{ flex: 1, padding: '9px 12px', display: 'flex', flexDirection: 'column', gap: 7 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <button type="button" className="glass-btn glass-btn--primary" style={{ padding: '5px 10px' }} onClick={() => setPlaying((p) => !p)}>
                  {playing ? <Pause size={13} /> : <Play size={13} />}
                  <span>{playing ? '暂停' : '播放'}</span>
                </button>
                <button
                  type="button"
                  className="glass-btn"
                  style={{ padding: '5px 8px' }}
                  onClick={() => {
                    setPlaying(false);
                    setProgress(0);
                  }}
                  title="重播"
                >
                  <RotateCcw size={13} />
                </button>
                <button
                  type="button"
                  className="glass-btn"
                  style={{ padding: '5px 8px' }}
                  onClick={() => setSpeed((s) => (s === 0.5 ? 1 : s === 1 ? 2 : 0.5))}
                  title="播放倍速"
                >
                  <FastForward size={13} />
                  <span className="mono">{speed}×</span>
                </button>
                <button
                  type="button"
                  className={`glass-btn ${showLabels ? 'glass-btn--active' : ''}`}
                  style={{ padding: '5px 8px' }}
                  onClick={() => setShowLabels((v) => !v)}
                  title="显示元素标签"
                >
                  <Tag size={13} />
                </button>
                <button
                  type="button"
                  className="glass-btn"
                  style={{ padding: '5px 8px', fontSize: 11 }}
                  onClick={() => setResetSignal((s) => s + 1)}
                  title="重置视角"
                >
                  <span>视角</span>
                </button>
              </div>

              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-primary)' }}>{frame.phaseZh}</span>

              <div style={{ display: 'flex', gap: 4 }}>
                {[
                  { label: '趋近', p: 0.1, idx: 0 },
                  { label: '过渡态', p: 0.48, idx: 1 },
                  { label: '断成键', p: 0.68, idx: 2 },
                  { label: '产物', p: 0.96, idx: 3 },
                ].map((st) => (
                  <button
                    key={st.label}
                    type="button"
                    className={`glass-btn ${frame.phaseIndex === st.idx ? 'glass-btn--active' : ''}`}
                    style={{ padding: '3px 7px', fontSize: 11 }}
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

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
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
                aria-label="反应进程"
              />
              <span className="mono" style={{ fontSize: 11.5, width: 38, textAlign: 'right' }}>
                {Math.round(progress * 100)}%
              </span>
            </div>
          </LiquidGlassCard>
        </div>
      </LiquidGlassCard>
    </div>
  );
};
