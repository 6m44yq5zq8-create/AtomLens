import React, { useMemo, useState } from 'react';
import { ArrowRight, PlayCircle, Activity, ChevronDown, ChevronUp, Network } from 'lucide-react';
import { LiquidGlassCard } from '../components/ui/LiquidGlassCard';
import { FormulaText } from '../components/ui/FormulaText';
import { useAppContext } from '../context/AppContext';
import { solveReaction } from '../engine/reactions/reactionSolver';
import { generateReactionNetwork } from '../engine/reactions/networkGenerator';
import type {
  ConcentrationRegime,
  MediumRegime,
  ReactionCondition,
  ReactionNetworkNode,
  TemperatureRegime,
} from '../engine/reactions/types';

const QUICK_MIXES: Array<{ label: string; r1: string; r2: string; cond: Partial<ReactionCondition> }> = [
  { label: 'KMnO4 + HCl(浓)', r1: 'KMnO4', r2: 'HCl', cond: { concentration: 'concentrated' } },
  { label: 'Cu + 稀HNO3', r1: 'Cu', r2: 'HNO3', cond: { concentration: 'dilute' } },
  { label: 'Cu + 浓HNO3', r1: 'Cu', r2: 'HNO3', cond: { concentration: 'concentrated' } },
  { label: 'Fe + 冷浓HNO3 (钝化)', r1: 'Fe', r2: 'HNO3', cond: { concentration: 'concentrated', temperature: 'room' } },
  { label: 'AlCl3 + 过量NaOH', r1: 'AlCl3', r2: 'NaOH', cond: { excessReactantIndex: 1 } },
  { label: 'CO2 + Ca(OH)2', r1: 'CO2', r2: 'Ca(OH)2', cond: {} },
  { label: '丙烯 + HBr (马氏)', r1: 'CH3CH=CH2', r2: 'HBr', cond: {} },
  { label: '乙酸 + 乙醇 (酯化)', r1: 'CH3COOH', r2: 'CH3CH2OH', cond: { temperature: 'heat', catalyst: 'H2SO4_conc' } },
];

const SEED_OPTIONS = ['Fe', 'Cu', 'Al', 'Cl2', 'SO2', 'NH3', 'Na', 'CH2=CH2', 'CH3CH2OH', 'C6H6'];

export const ReactionDeductionView: React.FC = () => {
  const { selectSubstance, launchReactionAnimation, setActiveReaction } = useAppContext();

  const [r1, setR1] = useState('KMnO4');
  const [r2, setR2] = useState('HCl');
  const [r3, setR3] = useState('');
  const [temperature, setTemperature] = useState<TemperatureRegime>('room');
  const [medium, setMedium] = useState<MediumRegime>('aqueous');
  const [concentration, setConcentration] = useState<ConcentrationRegime>('concentrated');
  const [catalyst, setCatalyst] = useState('');
  const [electrolysis, setElectrolysis] = useState(false);
  const [excessIdx, setExcessIdx] = useState<number | undefined>(undefined);
  const [showMatrix, setShowMatrix] = useState(true);

  const [seedFormula, setSeedFormula] = useState('Fe');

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

  // Layout reaction network nodes radially around seed (depth 0 center, depth 1 ring, depth 2 outer ring)
  const layoutNodes = useMemo(() => {
    const cx = 270;
    const cy = 215;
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
        x: cx + 115 * Math.cos(ang),
        y: cy + 95 * Math.sin(ang),
        node: n,
      });
    });
    depth2.forEach((n, idx) => {
      const ang = (2 * Math.PI * idx) / Math.max(1, depth2.length) - Math.PI / 4;
      posMap.set(n.formula, {
        x: cx + 215 * Math.cos(ang),
        y: cy + 175 * Math.sin(ang),
        node: n,
      });
    });
    return posMap;
  }, [network]);

  const applyQuickMix = (q: (typeof QUICK_MIXES)[0]) => {
    setR1(q.r1);
    setR2(q.r2);
    setR3('');
    setTemperature(q.cond.temperature ?? 'room');
    setMedium(q.cond.medium ?? 'aqueous');
    setConcentration(q.cond.concentration ?? 'dilute');
    setCatalyst(q.cond.catalyst ?? '');
    setElectrolysis(q.cond.electrolysis ?? false);
    setExcessIdx(q.cond.excessReactantIndex);
  };

  return (
    <div className="deduction-layout">
      {/* Top Reactant Mixer & Condition Bar */}
      <LiquidGlassCard variant="elevated" style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <input
            type="text"
            className="glass-input"
            style={{ width: 150 }}
            value={r1}
            onChange={(e) => setR1(e.target.value)}
            placeholder="反应物 1 (如 Cu)"
            aria-label="反应物 1"
          />
          <span className="mono">+</span>
          <input
            type="text"
            className="glass-input"
            style={{ width: 150 }}
            value={r2}
            onChange={(e) => setR2(e.target.value)}
            placeholder="反应物 2 (如 HNO3)"
            aria-label="反应物 2"
          />
          <span className="mono">+</span>
          <input
            type="text"
            className="glass-input"
            style={{ width: 130 }}
            value={r3}
            onChange={(e) => setR3(e.target.value)}
            placeholder="反应物 3 (可选)"
            aria-label="反应物 3"
          />

          <select
            className="glass-input"
            style={{ width: 105 }}
            value={temperature}
            onChange={(e) => setTemperature(e.target.value as TemperatureRegime)}
            aria-label="温度条件"
          >
            <option value="cold">低温/冰浴</option>
            <option value="room">常温常压</option>
            <option value="heat">加热 (Δ)</option>
            <option value="high_temp">高温煅烧</option>
            <option value="ignite">点燃</option>
          </select>

          <select
            className="glass-input"
            style={{ width: 96 }}
            value={concentration}
            onChange={(e) => setConcentration(e.target.value as ConcentrationRegime)}
            aria-label="溶液浓度"
          >
            <option value="dilute">稀溶液</option>
            <option value="concentrated">浓溶液</option>
          </select>

          <select
            className="glass-input"
            style={{ width: 100 }}
            value={medium}
            onChange={(e) => setMedium(e.target.value as MediumRegime)}
            aria-label="反应介质"
          >
            <option value="aqueous">水溶液</option>
            <option value="acidic">酸性介质</option>
            <option value="alkaline">碱性介质</option>
            <option value="alcohol">乙醇介质</option>
            <option value="neat">熔融/无水</option>
          </select>

          <select
            className="glass-input"
            style={{ width: 112 }}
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
            <option value="Pt">Pt 丝</option>
            <option value="UV">光照 (UV)</option>
          </select>

          <button
            type="button"
            className={`glass-btn ${electrolysis ? 'glass-btn--active' : ''}`}
            onClick={() => setElectrolysis((v) => !v)}
          >
            通电电解
          </button>

          <button
            type="button"
            className={`glass-btn ${excessIdx === 1 ? 'glass-btn--active' : ''}`}
            onClick={() => setExcessIdx((prev) => (prev === 1 ? undefined : 1))}
            title="切换反应物2过量（用于两性盐、多元弱酸分步反应）"
          >
            {excessIdx === 1 ? '反应物2过量' : '按比例/限量'}
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
          <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>典型组合：</span>
          {QUICK_MIXES.map((q) => (
            <button
              key={q.label}
              type="button"
              className="pill-tag pill-tag--clickable"
              onClick={() => applyQuickMix(q)}
            >
              {q.label}
            </button>
          ))}
        </div>
      </LiquidGlassCard>

      {/* Two-Column Result & Network Graph */}
      <div className="deduction-grid">
        {/* Left: Balanced Equation, Ionic Equation, Matrix Balancer Proof */}
        <LiquidGlassCard style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span className="pill-tag pill-tag--accent">
              <Activity size={12} />
              {reactionResult.categoryZh}
            </span>
            {reactionResult.occurred && (
              <button
                type="button"
                className="glass-btn glass-btn--primary"
                onClick={() => launchReactionAnimation(reactionResult)}
              >
                <PlayCircle size={14} />
                <span>进入 3D 成断键演示</span>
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
                      style={{ fontSize: 14, padding: '4px 10px' }}
                      onClick={() => selectSubstance(r.graph, false)}
                    >
                      {r.coefficient > 1 && <span className="mono">{r.coefficient}</span>}
                      <FormulaText formula={r.formula} />
                    </button>
                  </React.Fragment>
                ))}
                <span className="mono" style={{ margin: '0 4px' }}>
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
                        style={{ fontSize: 14, padding: '4px 10px' }}
                        onClick={() => selectSubstance(p.graph, false)}
                      >
                        {p.coefficient > 1 && <span className="mono">{p.coefficient}</span>}
                        <FormulaText formula={p.formula} />
                        {isOrganicProd && (
                          <span style={{ fontSize: 11.5, fontWeight: 500, opacity: 0.85 }}>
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
              <strong>离子方程式：</strong>
              <span className="mono">{reactionResult.ionicEquationText}</span>
              {reactionResult.spectatorIons && reactionResult.spectatorIons.length > 0 && (
                <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 3 }}>
                  已自动约去旁观离子：{reactionResult.spectatorIons.join('、')}
                </div>
              )}
            </div>
          )}

          <div className="inspector-kv-grid">
            <span className="inspector-kv-key">热力学/驱动力</span>
            <span className="inspector-kv-val">{reactionResult.drivingForceZh}</span>
            <span className="inspector-kv-key">规则推演解析</span>
            <span className="inspector-kv-val">{reactionResult.ruleExplanationZh}</span>
            <span className="inspector-kv-key">宏观实验现象</span>
            <span className="inspector-kv-val">{reactionResult.phenomenaZh.join('；')}</span>
            {reactionResult.occurred && (
              <>
                <span className="inspector-kv-key">反应焓变 ΔH</span>
                <span className="inspector-kv-val mono">
                  {reactionResult.deltaHKjMol > 0 ? `+${reactionResult.deltaHKjMol}` : reactionResult.deltaHKjMol} kJ/mol
                  {reactionResult.eCellVolt ? ` · ΔE° = +${reactionResult.eCellVolt} V` : ''}
                </span>
              </>
            )}
          </div>

          {reactionResult.halfReactions && (
            <div className="inspector-tip-item" style={{ fontSize: 11.5 }}>
              <div className="mono">还原半反应：{reactionResult.halfReactions.reductionZh}</div>
              <div className="mono" style={{ marginTop: 3 }}>氧化半反应：{reactionResult.halfReactions.oxidationZh}</div>
            </div>
          )}

          {/* Gaussian-Jordan Conservation Matrix Proof */}
          {reactionResult.matrixProof && (
            <div style={{ borderTop: '0.5px solid var(--hairline)', paddingTop: 10 }}>
              <button
                type="button"
                className="glass-btn"
                style={{ width: '100%', justifyContent: 'space-between', marginBottom: 8 }}
                onClick={() => setShowMatrix((v) => !v)}
              >
                <span>高斯-若尔当消元配平矩阵证明 (A·x = 0)</span>
                {showMatrix ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>

              {showMatrix && (
                <div style={{ overflowX: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                    初始守恒矩阵 (反应物正，产物负) → 最小正整数零空间解：[
                    <span className="mono" style={{ color: 'var(--accent)', fontWeight: 650 }}>
                      {[...reactionResult.matrixProof.reactantCoeffs, ...reactionResult.matrixProof.productCoeffs].join(', ')}
                    </span>
                    ]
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

        {/* Right: Dynamic Force-Directed / Radial Reaction Network Graph */}
        <LiquidGlassCard style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 650 }}>
              <Network size={15} color="var(--accent)" />
              <span>动态转化关系图谱 ({network.nodes.length} 微粒 · {network.edges.length} 路径)</span>
            </div>
            <div style={{ display: 'flex', gap: 4 }}>
              <input
                type="text"
                className="glass-input"
                style={{ width: 92, padding: '4px 8px', fontSize: 12 }}
                value={seedFormula}
                onChange={(e) => setSeedFormula(e.target.value)}
                aria-label="图谱中心种子物质"
              />
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {SEED_OPTIONS.map((s) => (
              <button
                key={s}
                type="button"
                className={`pill-tag pill-tag--clickable ${seedFormula === s ? 'pill-tag--accent' : ''}`}
                onClick={() => setSeedFormula(s)}
              >
                <FormulaText formula={s} />
              </button>
            ))}
          </div>

    <div style={{ flex: 1, minHeight: 0, position: 'relative', borderRadius: 'var(--radius-md)', background: 'var(--glass-bg-subtle)', border: '0.5px solid var(--hairline)', overflow: 'hidden' }}>
            <svg viewBox="0 0 620 460" style={{ width: '100%', height: '100%' }}>
              <defs>
                <marker id="arrowHead" markerWidth="7" markerHeight="7" refX="15" refY="3.5" orient="auto">
                  <polygon points="0 0, 7 3.5, 0 7" fill="var(--accent)" opacity="0.7" />
                </marker>
              </defs>

              {network.edges.map((edge, idx) => {
                const src = layoutNodes.get(edge.sourceFormula);
                const dst = layoutNodes.get(edge.targetFormula);
                if (!src || !dst) return null;
                // Scale coordinates slightly into 620x460 canvas
                const sx = (src.x - 270) * 1.16 + 310;
                const sy = (src.y - 215) * 1.08 + 230;
                const dx = (dst.x - 270) * 1.16 + 310;
                const dy = (dst.y - 215) * 1.08 + 230;
                const tPos = idx % 2 === 0 ? 0.56 : 0.44;
                const mx = sx + (dx - sx) * tPos;
                const my = sy + (dy - sy) * tPos;
                return (
                  <g
                    key={edge.id}
                    style={{ cursor: 'pointer' }}
                    onClick={() => {
                      const rs = edge.reaction.reactants.map((r) => r.formula);
                      setR1(rs[0] ?? '');
                      setR2(rs[1] ?? '');
                      setR3(rs[2] ?? '');
                      setActiveReaction(edge.reaction);
                    }}
                  >
                    <line
                      x1={sx}
                      y1={sy}
                      x2={dx}
                      y2={dy}
                      stroke="var(--accent)"
                      strokeOpacity="0.36"
                      strokeWidth="1.3"
                      markerEnd="url(#arrowHead)"
                    />
                    <rect
                      x={mx - 25}
                      y={my - 7}
                      width="50"
                      height="14"
                      rx="4"
                      fill="var(--glass-bg-elevated)"
                      stroke="var(--hairline)"
                      strokeWidth="0.6"
                    />
                    <text x={mx} y={my + 2.5} textAnchor="middle" fontSize="8" fill="var(--ink-secondary)">
                      {edge.reagentLabel.slice(0, 7)}
                    </text>
                  </g>
                );
              })}

              {Array.from(layoutNodes.values()).map(({ x, y, node }) => {
                const nx = (x - 270) * 1.16 + 310;
                const ny = (y - 215) * 1.08 + 230;
                return (
                  <g
                    key={node.id}
                    style={{ cursor: 'pointer' }}
                    onClick={() => selectSubstance(node.graph, false)}
                  >
                    <circle
                      cx={nx}
                      cy={ny}
                      r={node.isSeed ? 24 : 19}
                      fill={node.isSeed ? 'var(--accent)' : 'var(--glass-bg-elevated)'}
                      stroke="var(--accent)"
                      strokeWidth={node.isSeed ? 2 : 1}
                    />
                    <text
                      x={nx}
                      y={ny + 3.5}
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
            <div style={{ position: 'absolute', bottom: 8, left: 10, fontSize: 10.5, color: 'var(--ink-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
              <ArrowRight size={11} />
              点击节点同步详情面板 · 点击连线载入该反应方程式
            </div>
          </div>
        </LiquidGlassCard>
      </div>
    </div>
  );
};
