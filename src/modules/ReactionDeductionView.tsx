import React, { useMemo, useState } from 'react';
import { PlayCircle, ChevronDown, ChevronUp, Network, Plus, RotateCcw, X } from 'lucide-react';
import { LiquidGlassCard } from '../components/ui/LiquidGlassCard';
import { FormulaText, EquationText } from '../components/ui/FormulaText';
import { useAppContext } from '../context/AppContext';
import { solveReaction } from '../engine/reactions/reactionSolver';
import { generateReactionNetwork } from '../engine/reactions/networkGenerator';
import type {
  ConcentrationRegime,
  MediumRegime,
  ReactionCondition,
  ReactionNetworkEdge,
  ReactionNetworkNode,
  TemperatureRegime,
} from '../engine/reactions/types';

const QUICK_MIXES: Array<{ label: string; r1: string; r2: string; cond: Partial<ReactionCondition> }> = [
  { label: 'KMnO4 + 浓 HCl', r1: 'KMnO4', r2: 'HCl', cond: { concentration: 'concentrated' } },
  { label: 'Cu + 稀 HNO3', r1: 'Cu', r2: 'HNO3', cond: { concentration: 'dilute' } },
  { label: 'Cu + 浓 HNO3', r1: 'Cu', r2: 'HNO3', cond: { concentration: 'concentrated' } },
  { label: 'Fe + 冷浓 HNO3', r1: 'Fe', r2: 'HNO3', cond: { concentration: 'concentrated', temperature: 'room' } },
  { label: 'AlCl3 + 过量 NaOH', r1: 'AlCl3', r2: 'NaOH', cond: { excessReactantIndex: 1 } },
  { label: 'CO2 + Ca(OH)2', r1: 'CO2', r2: 'Ca(OH)2', cond: {} },
  { label: '丙烯 + HBr', r1: 'CH3CH=CH2', r2: 'HBr', cond: {} },
  { label: '乙酸 + 乙醇', r1: 'CH3COOH', r2: 'CH3CH2OH', cond: { temperature: 'heat', catalyst: 'H2SO4_conc' } },
];

const SEED_OPTIONS = ['Fe', 'Cu', 'Al', 'Cl2', 'SO2', 'NH3', 'Na', 'CH2=CH2', 'CH3CH2OH', 'C6H6'];

export const ReactionDeductionView: React.FC = () => {
  const { selectSubstance, launchReactionAnimation, setActiveReaction } = useAppContext();

  const [r1, setR1] = useState('KMnO4');
  const [r2, setR2] = useState('HCl');
  const [r3, setR3] = useState('');
  const [showR3, setShowR3] = useState(false);

  const [temperature, setTemperature] = useState<TemperatureRegime>('room');
  const [medium, setMedium] = useState<MediumRegime>('aqueous');
  const [concentration, setConcentration] = useState<ConcentrationRegime>('concentrated');
  const [catalyst, setCatalyst] = useState('');
  const [electrolysis, setElectrolysis] = useState(false);
  const [excessIdx, setExcessIdx] = useState<number | undefined>(undefined);
  const [showMatrix, setShowMatrix] = useState(false);

  const [seedFormula, setSeedFormula] = useState('Fe');
  const [seedInput, setSeedInput] = useState('Fe');
  const [hoveredNodeFormula, setHoveredNodeFormula] = useState<string | null>(null);
  const [hoveredEdge, setHoveredEdge] = useState<ReactionNetworkEdge | null>(null);

  const condition: ReactionCondition = useMemo(
    () => ({
      temperature,
      medium,
      concentration,
      catalyst: catalyst || undefined,
      electrolysis,
      excessReactantIndex: excessIdx,
    }),
    [temperature, medium, concentration, catalyst, electrolysis, excessIdx]
  );

  const reactionResult = useMemo(() => {
    const inputs = [r1, r2, r3].map((x) => x.trim()).filter(Boolean);
    return solveReaction(inputs.length > 0 ? inputs : ['H2O'], condition);
  }, [r1, r2, r3, condition]);

  const network = useMemo(() => generateReactionNetwork(seedFormula, 12), [seedFormula]);

  // Layout directly in 640x460 viewBox
  const layoutNodes = useMemo(() => {
    const cx = 320;
    const cy = 230;
    const depth1 = network.nodes.filter((n) => n.depth === 1);
    const depth2 = network.nodes.filter((n) => n.depth === 2);
    const posMap = new Map<string, { x: number; y: number; node: ReactionNetworkNode }>();

    for (const n of network.nodes) {
      if (n.depth === 0) {
        posMap.set(n.formula, { x: cx, y: cy, node: n });
      }
    }
    depth1.forEach((n, idx) => {
      const ang = (2 * Math.PI * idx) / Math.max(1, depth1.length) - Math.PI / 2;
      posMap.set(n.formula, {
        x: cx + 132 * Math.cos(ang),
        y: cy + 102 * Math.sin(ang),
        node: n,
      });
    });
    depth2.forEach((n, idx) => {
      const ang = (2 * Math.PI * idx) / Math.max(1, depth2.length) - Math.PI / 4;
      posMap.set(n.formula, {
        x: cx + 250 * Math.cos(ang),
        y: cy + 184 * Math.sin(ang),
        node: n,
      });
    });
    return posMap;
  }, [network]);

  const applyConditionPatch = (cond: Partial<ReactionCondition>) => {
    setTemperature(cond.temperature ?? 'room');
    setMedium(cond.medium ?? 'aqueous');
    setConcentration(cond.concentration ?? 'dilute');
    setCatalyst(cond.catalyst ?? '');
    setElectrolysis(cond.electrolysis ?? false);
    setExcessIdx(cond.excessReactantIndex);
  };

  const applyQuickMix = (q: (typeof QUICK_MIXES)[0]) => {
    setR1(q.r1);
    setR2(q.r2);
    setR3('');
    setShowR3(false);
    applyConditionPatch(q.cond);
  };

  const resetMixer = () => {
    setR1('');
    setR2('');
    setR3('');
    setShowR3(false);
    applyConditionPatch({});
  };

  const handleLoadEdge = (edge: ReactionNetworkEdge) => {
    const rs = edge.reaction.reactants.map((r) => r.formula);
    setR1(rs[0] ?? '');
    setR2(rs[1] ?? '');
    setR3(rs[2] ?? '');
    setShowR3(Boolean(rs[2]));
    applyConditionPatch(edge.condition);
    setActiveReaction(edge.reaction);
  };

  const commitSeed = (raw: string) => {
    const clean = raw.trim();
    if (clean) {
      setSeedFormula(clean);
      setSeedInput(clean);
    }
  };

  // Connected neighbor set for hover highlighting
  const highlightedFormulas = useMemo(() => {
    if (!hoveredNodeFormula && !hoveredEdge) return null;
    const s = new Set<string>();
    if (hoveredEdge) {
      s.add(hoveredEdge.sourceFormula);
      s.add(hoveredEdge.targetFormula);
    }
    if (hoveredNodeFormula) {
      s.add(hoveredNodeFormula);
      for (const e of network.edges) {
        if (e.sourceFormula === hoveredNodeFormula) s.add(e.targetFormula);
        if (e.targetFormula === hoveredNodeFormula) s.add(e.sourceFormula);
      }
    }
    return s;
  }, [hoveredNodeFormula, hoveredEdge, network.edges]);

  return (
    <div className="deduction-layout">
      {/* Top Reactant Mixer & Condition Bar */}
      <LiquidGlassCard variant="elevated" style={{ padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          <input
            type="text"
            className="glass-input"
            style={{ width: 132, padding: '6px 9px' }}
            value={r1}
            onChange={(e) => setR1(e.target.value)}
            placeholder="反应物 1"
            aria-label="反应物 1"
          />
          <span className="mono">+</span>
          <input
            type="text"
            className="glass-input"
            style={{ width: 132, padding: '6px 9px' }}
            value={r2}
            onChange={(e) => setR2(e.target.value)}
            placeholder="反应物 2"
            aria-label="反应物 2"
          />

          {showR3 || r3 ? (
            <>
              <span className="mono">+</span>
              <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                <input
                  type="text"
                  className="glass-input"
                  style={{ width: 112, padding: '6px 24px 6px 9px' }}
                  value={r3}
                  onChange={(e) => setR3(e.target.value)}
                  placeholder="反应物 3"
                  aria-label="反应物 3"
                />
                <button
                  type="button"
                  aria-label="移除反应物 3"
                  onClick={() => {
                    setR3('');
                    setShowR3(false);
                  }}
                  style={{
                    position: 'absolute',
                    right: 5,
                    background: 'none',
                    border: 'none',
                    color: 'var(--ink-muted)',
                    cursor: 'pointer',
                    display: 'flex',
                  }}
                >
                  <X size={12} />
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              className="glass-btn"
              style={{ padding: '6px 8px' }}
              onClick={() => setShowR3(true)}
              title="添加第 3 个反应物"
              aria-label="添加第 3 个反应物"
            >
              <Plus size={13} />
            </button>
          )}

          <select
            className="glass-input"
            style={{ width: 96, padding: '6px 7px' }}
            value={temperature}
            onChange={(e) => setTemperature(e.target.value as TemperatureRegime)}
            aria-label="温度"
          >
            <option value="cold">低温</option>
            <option value="room">常温</option>
            <option value="heat">加热 (Δ)</option>
            <option value="high_temp">高温</option>
            <option value="ignite">点燃</option>
          </select>

          <select
            className="glass-input"
            style={{ width: 78, padding: '6px 7px' }}
            value={concentration}
            onChange={(e) => setConcentration(e.target.value as ConcentrationRegime)}
            aria-label="浓度"
          >
            <option value="dilute">稀</option>
            <option value="concentrated">浓</option>
          </select>

          <select
            className="glass-input"
            style={{ width: 90, padding: '6px 7px' }}
            value={medium}
            onChange={(e) => setMedium(e.target.value as MediumRegime)}
            aria-label="介质"
          >
            <option value="aqueous">水溶液</option>
            <option value="acidic">酸性</option>
            <option value="alkaline">碱性</option>
            <option value="alcohol">乙醇</option>
            <option value="neat">无水</option>
          </select>

          <select
            className="glass-input"
            style={{ width: 102, padding: '6px 7px' }}
            value={catalyst}
            onChange={(e) => setCatalyst(e.target.value)}
            aria-label="催化剂"
          >
            <option value="">无催化剂</option>
            <option value="H2SO4_conc">浓 H2SO4</option>
            <option value="MnO2">MnO2</option>
            <option value="Cu">Cu / Ag</option>
            <option value="Ni">Ni</option>
            <option value="FeBr3">FeBr3</option>
            <option value="Pt">Pt</option>
            <option value="UV">光照</option>
          </select>

          <button
            type="button"
            className={`glass-btn ${electrolysis ? 'glass-btn--active' : ''}`}
            onClick={() => setElectrolysis((v) => !v)}
          >
            电解
          </button>

          <button
            type="button"
            className={`glass-btn ${excessIdx === 1 ? 'glass-btn--active' : ''}`}
            onClick={() => setExcessIdx((prev) => (prev === 1 ? undefined : 1))}
            title="切换反应物 2 过量"
          >
            {excessIdx === 1 ? '过量' : '限量'}
          </button>

          <button
            type="button"
            className="glass-btn"
            style={{ padding: '6px 8px' }}
            onClick={resetMixer}
            title="清空反应物与条件"
            aria-label="清空"
          >
            <RotateCcw size={13} />
          </button>
        </div>

        <div className="deduction-presets-strip">
          <span style={{ fontSize: 11, color: 'var(--ink-muted)', flexShrink: 0 }}>示例：</span>
          {QUICK_MIXES.map((q) => (
            <button
              key={q.label}
              type="button"
              className="pill-tag pill-tag--clickable"
              style={{ flexShrink: 0 }}
              onClick={() => applyQuickMix(q)}
            >
              {q.label}
            </button>
          ))}
        </div>
      </LiquidGlassCard>

      {/* Two-Column Result & Network Graph */}
      <div className="deduction-grid">
        {/* Left: Balanced Equation, Ionic Equation, Optional Matrix Proof */}
        <LiquidGlassCard style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span className="pill-tag pill-tag--accent">{reactionResult.categoryZh}</span>
            {reactionResult.occurred && (
              <button
                type="button"
                className="glass-btn glass-btn--primary"
                onClick={() => launchReactionAnimation(reactionResult)}
              >
                <PlayCircle size={14} />
                <span>3D 成断键</span>
              </button>
            )}
          </div>

          <div className="equation-banner">
            {reactionResult.occurred ? (
              <>
                {reactionResult.reactants.map((r, i) => (
                  <React.Fragment key={`eq_r_${i}`}>
                    {i > 0 && <span>+</span>}
                    <button
                      type="button"
                      className="pill-tag pill-tag--clickable"
                      style={{ fontSize: 13.5, padding: '3px 9px' }}
                      onClick={() => selectSubstance(r.graph, false)}
                    >
                      {r.coefficient > 1 && <span className="mono">{r.coefficient}</span>}
                      <FormulaText formula={r.formula} />
                    </button>
                  </React.Fragment>
                ))}
                <span className="mono" style={{ margin: '0 3px' }}>
                  {reactionResult.isReversible ? '⇌' : '='}
                </span>
                {reactionResult.products.map((p, i) => {
                  const isOrganicProd =
                    (p.graph.composition['C'] ?? 0) > 0 &&
                    p.formula !== 'CO2' &&
                    p.formula !== 'CO' &&
                    p.graph.nameZh &&
                    p.graph.nameZh !== p.formula;
                  return (
                    <React.Fragment key={`eq_p_${i}`}>
                      {i > 0 && <span>+</span>}
                      <button
                        type="button"
                        className="pill-tag pill-tag--accent pill-tag--clickable"
                        style={{ fontSize: 13.5, padding: '3px 9px' }}
                        onClick={() => selectSubstance(p.graph, false)}
                      >
                        {p.coefficient > 1 && <span className="mono">{p.coefficient}</span>}
                        <FormulaText formula={p.formula} />
                        {isOrganicProd && (
                          <span style={{ fontSize: 11, fontWeight: 500, opacity: 0.85 }}>
                            · {p.graph.nameZh}
                          </span>
                        )}
                        {p.isGas ? '↑' : p.isPrecipitate ? '↓' : ''}
                      </button>
                    </React.Fragment>
                  );
                })}
              </>
            ) : (
              <span style={{ color: 'var(--status-warn)', fontSize: 14 }}>{reactionResult.equationText}</span>
            )}
          </div>

          {reactionResult.ionicEquationText && (
            <div className="inspector-tip-item">
              <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginBottom: 2 }}>离子方程式</div>
              <EquationText text={reactionResult.ionicEquationText} className="mono" />
              {reactionResult.spectatorIons && reactionResult.spectatorIons.length > 0 && (
                <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 3 }}>
                  已约去：{reactionResult.spectatorIons.map((sp, i) => (
                    <React.Fragment key={sp}>
                      {i > 0 && '、'}
                      <FormulaText formula={sp} />
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="inspector-kv-grid">
            <span className="inspector-kv-key">驱动力</span>
            <span className="inspector-kv-val">{reactionResult.drivingForceZh}</span>
            <span className="inspector-kv-key">反应机理</span>
            <span className="inspector-kv-val">{reactionResult.ruleExplanationZh}</span>
            {reactionResult.phenomenaZh.length > 0 && (
              <>
                <span className="inspector-kv-key">实验现象</span>
                <span className="inspector-kv-val">{reactionResult.phenomenaZh.join('；')}</span>
              </>
            )}
            {reactionResult.occurred && (
              <>
                <span className="inspector-kv-key">反应焓变</span>
                <span className="inspector-kv-val mono">
                  ΔH = {reactionResult.deltaHKjMol > 0 ? `+${reactionResult.deltaHKjMol}` : reactionResult.deltaHKjMol} kJ/mol
                  {reactionResult.eCellVolt ? ` · ΔE° = +${reactionResult.eCellVolt} V` : ''}
                </span>
              </>
            )}
          </div>

          {reactionResult.halfReactions && (
            <div className="inspector-tip-item" style={{ fontSize: 11.5 }}>
              <div className="mono">还原：{reactionResult.halfReactions.reductionZh}</div>
              <div className="mono" style={{ marginTop: 3 }}>氧化：{reactionResult.halfReactions.oxidationZh}</div>
            </div>
          )}

          {reactionResult.matrixProof && (
            <div style={{ borderTop: '0.5px solid var(--hairline)', paddingTop: 8 }}>
              <button
                type="button"
                className="glass-btn"
                style={{ width: '100%', justifyContent: 'space-between' }}
                onClick={() => setShowMatrix((v) => !v)}
              >
                <span>配平守恒矩阵 (A·x = 0)</span>
                {showMatrix ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>

              {showMatrix && (
                <div style={{ overflowX: 'auto', display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                  <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                    系数解：[<span className="mono" style={{ color: 'var(--accent)', fontWeight: 650 }}>
                      {[...reactionResult.matrixProof.reactantCoeffs, ...reactionResult.matrixProof.productCoeffs].join(', ')}
                    </span>]
                  </div>
                  <table className="matrix-table">
                    <thead>
                      <tr>
                        <th>守恒项</th>
                        {reactionResult.matrixProof.speciesColumns.map((col, idx) => (
                          <th key={idx}>{col.split(' ')[0]}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {reactionResult.matrixProof.elementRows.map((rowLabel, rIdx) => (
                        <tr key={rowLabel}>
                          <td style={{ fontWeight: 650 }}>{rowLabel === 'charge' ? '电荷' : rowLabel}</td>
                          {reactionResult.matrixProof!.initialMatrix[rIdx].map((val, cIdx) => (
                            <td key={cIdx}>{val}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </LiquidGlassCard>

        {/* Right: Interactive Reaction Network Graph */}
        <LiquidGlassCard style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8, minHeight: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 650 }}>
              <Network size={14} color="var(--accent)" />
              <span>转化图谱（{network.nodes.length} 微粒 · {network.edges.length} 路径）</span>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                commitSeed(seedInput);
              }}
              style={{ display: 'flex', gap: 4 }}
            >
              <input
                type="text"
                className="glass-input"
                style={{ width: 88, padding: '4px 7px', fontSize: 12 }}
                value={seedInput}
                onChange={(e) => setSeedInput(e.target.value)}
                onBlur={() => commitSeed(seedInput)}
                aria-label="图谱中心物质"
              />
            </form>
          </div>

          <div className="deduction-presets-strip">
            {SEED_OPTIONS.map((s) => (
              <button
                key={s}
                type="button"
                className={`pill-tag pill-tag--clickable ${seedFormula === s ? 'pill-tag--accent' : ''}`}
                style={{ flexShrink: 0 }}
                onClick={() => commitSeed(s)}
              >
                <FormulaText formula={s} />
              </button>
            ))}
          </div>

          <div
            style={{
              flex: 1,
              minHeight: 0,
              position: 'relative',
              borderRadius: 'var(--radius-md)',
              background: 'var(--glass-bg-subtle)',
              border: '0.5px solid var(--hairline)',
              overflow: 'hidden',
            }}
          >
            <svg viewBox="0 0 640 460" style={{ width: '100%', height: '100%' }}>
              <defs>
                <marker id="arrowHead" markerWidth="7" markerHeight="7" refX="15" refY="3.5" orient="auto">
                  <polygon points="0 0, 7 3.5, 0 7" fill="var(--accent)" opacity="0.72" />
                </marker>
              </defs>

              {network.edges.map((edge, idx) => {
                const src = layoutNodes.get(edge.sourceFormula);
                const dst = layoutNodes.get(edge.targetFormula);
                if (!src || !dst) return null;
                const tPos = idx % 2 === 0 ? 0.56 : 0.44;
                const mx = src.x + (dst.x - src.x) * tPos;
                const my = src.y + (dst.y - src.y) * tPos;
                const isEdgeActive =
                  hoveredEdge?.id === edge.id ||
                  (hoveredNodeFormula &&
                    (edge.sourceFormula === hoveredNodeFormula || edge.targetFormula === hoveredNodeFormula));
                const edgeOpacity = highlightedFormulas ? (isEdgeActive ? 0.92 : 0.14) : 0.42;
                const shortLabel =
                  edge.reagentLabel.length > 9 ? `${edge.reagentLabel.slice(0, 8)}…` : edge.reagentLabel;
                const boxW = Math.max(46, Math.min(72, shortLabel.length * 6.5 + 10));

                return (
                  <g
                    key={edge.id}
                    style={{ cursor: 'pointer', opacity: highlightedFormulas ? (isEdgeActive ? 1 : 0.28) : 1 }}
                    onMouseEnter={() => setHoveredEdge(edge)}
                    onMouseLeave={() => setHoveredEdge(null)}
                    onClick={() => handleLoadEdge(edge)}
                  >
                    <line
                      x1={src.x}
                      y1={src.y}
                      x2={dst.x}
                      y2={dst.y}
                      stroke="var(--accent)"
                      strokeOpacity={edgeOpacity}
                      strokeWidth={isEdgeActive ? 2.1 : 1.3}
                      markerEnd="url(#arrowHead)"
                    />
                    <rect
                      x={mx - boxW / 2}
                      y={my - 7}
                      width={boxW}
                      height="14"
                      rx="4"
                      fill="var(--glass-bg-elevated)"
                      stroke={isEdgeActive ? 'var(--accent)' : 'var(--hairline)'}
                      strokeWidth="0.6"
                    />
                    <text x={mx} y={my + 2.5} textAnchor="middle" fontSize="8" fill="var(--ink-secondary)">
                      {shortLabel}
                    </text>
                  </g>
                );
              })}

              {Array.from(layoutNodes.values()).map(({ x, y, node }) => {
                const isHighlighted = !highlightedFormulas || highlightedFormulas.has(node.formula);
                return (
                  <g
                    key={node.id}
                    style={{ cursor: 'pointer', opacity: isHighlighted ? 1 : 0.3 }}
                    onMouseEnter={() => setHoveredNodeFormula(node.formula)}
                    onMouseLeave={() => setHoveredNodeFormula(null)}
                    onClick={() => selectSubstance(node.graph, false)}
                    onDoubleClick={() => commitSeed(node.formula)}
                  >
                    <circle
                      cx={x}
                      cy={y}
                      r={node.isSeed ? 24 : 19}
                      fill={node.isSeed ? 'var(--accent)' : 'var(--glass-bg-elevated)'}
                      stroke="var(--accent)"
                      strokeWidth={node.isSeed ? 2 : 1}
                    />
                    <text
                      x={x}
                      y={y + 3.5}
                      textAnchor="middle"
                      fontSize={node.formula.length > 6 ? '8.5' : '10.5'}
                      fontWeight="650"
                      fill={node.isSeed ? '#ffffff' : 'var(--ink-primary)'}
                      className="mono"
                    >
                      {node.formula}
                    </text>
                  </g>
                );
              })}
            </svg>

            <div
              style={{
                position: 'absolute',
                bottom: 7,
                left: 10,
                right: 10,
                fontSize: 10.5,
                color: 'var(--ink-secondary)',
                pointerEvents: 'none',
                display: 'flex',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              {hoveredEdge ? (
                <span className="pill-tag pill-tag--accent" style={{ fontSize: 10.5 }}>
                  {hoveredEdge.sourceFormula} → {hoveredEdge.targetFormula}：{hoveredEdge.reagentLabel}（{hoveredEdge.conditionLabel}）
                </span>
              ) : (
                <span style={{ color: 'var(--ink-muted)' }}>
                  单击节点查看 · 双击节点切换中心 · 单击连线载入反应
                </span>
              )}
            </div>
          </div>
        </LiquidGlassCard>
      </div>
    </div>
  );
};
