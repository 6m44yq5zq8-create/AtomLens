import React, { useMemo, useState } from 'react';
import { Flame, Zap, RotateCcw, Droplets, PlayCircle } from 'lucide-react';
import { LiquidGlassCard } from '../components/ui/LiquidGlassCard';
import { FormulaText } from '../components/ui/FormulaText';
import { SegmentedControl, type SegmentedOption } from '../components/ui/SegmentedControl';
import { useAppContext } from '../context/AppContext';
import {
  addReagentToLab,
  createInitialLabState,
  updateLabControls,
  type IndicatorType,
  type LabState,
} from '../engine/lab/labSimulator';

type ReagentGroup = 'all' | 'acid_base' | 'salt' | 'other';

interface LabReagentItem {
  formula: string;
  name: string;
  group: Exclude<ReagentGroup, 'all'>;
}

const LAB_REAGENTS: LabReagentItem[] = [
  { formula: 'HCl', name: '稀盐酸', group: 'acid_base' },
  { formula: 'H2SO4', name: '稀硫酸', group: 'acid_base' },
  { formula: 'HNO3', name: '稀硝酸', group: 'acid_base' },
  { formula: 'NaOH', name: '氢氧化钠', group: 'acid_base' },
  { formula: 'NH3·H2O', name: '氨水', group: 'acid_base' },
  { formula: 'Ca(OH)2', name: '澄清石灰水', group: 'acid_base' },
  { formula: 'CuSO4', name: '硫酸铜', group: 'salt' },
  { formula: 'AlCl3', name: '氯化铝', group: 'salt' },
  { formula: 'FeCl3', name: '氯化铁', group: 'salt' },
  { formula: 'FeSO4', name: '硫酸亚铁', group: 'salt' },
  { formula: 'AgNO3', name: '硝酸银', group: 'salt' },
  { formula: 'BaCl2', name: '氯化钡', group: 'salt' },
  { formula: 'Na2CO3', name: '碳酸钠', group: 'salt' },
  { formula: 'KMnO4', name: '高锰酸钾', group: 'salt' },
  { formula: 'KSCN', name: '硫氰化钾', group: 'salt' },
  { formula: 'NaCl', name: '氯化钠', group: 'salt' },
  { formula: 'Na', name: '金属钠', group: 'other' },
  { formula: 'Cu', name: '铜片', group: 'other' },
  { formula: 'Fe', name: '铁粉', group: 'other' },
  { formula: 'Al', name: '铝片', group: 'other' },
  { formula: 'H2O2', name: '过氧化氢', group: 'other' },
  { formula: 'CH3CHO', name: '乙醛', group: 'other' },
];

const GROUP_OPTS: SegmentedOption<ReagentGroup>[] = [
  { value: 'all', label: '全部' },
  { value: 'acid_base', label: '酸碱' },
  { value: 'salt', label: '盐' },
  { value: 'other', label: '其他' },
];

export const VirtualLabView: React.FC = () => {
  const { selectSubstance, launchReactionAnimation } = useAppContext();
  const [lab, setLab] = useState<LabState>(() => createInitialLabState());
  const [reagentGroup, setReagentGroup] = useState<ReagentGroup>('all');
  const [doseMol, setDoseMol] = useState<0.02 | 0.05 | 0.1>(0.05);

  const visibleReagents = useMemo(
    () => (reagentGroup === 'all' ? LAB_REAGENTS : LAB_REAGENTS.filter((r) => r.group === reagentGroup)),
    [reagentGroup]
  );

  const handleAddReagent = (formula: string) => {
    setLab((prev) => addReagentToLab(prev, formula, doseMol, doseMol * 0.5));
    selectSubstance(formula, false);
  };

  const handleReset = () => {
    setLab(createInitialLabState());
  };

  const runStarterCombo = (steps: Array<{ formula?: string; mol?: number; heat?: boolean; indicator?: IndicatorType }>) => {
    let next = createInitialLabState();
    for (const st of steps) {
      if (st.indicator) next = updateLabControls(next, { indicator: st.indicator });
      if (st.formula) next = addReagentToLab(next, st.formula, st.mol ?? 0.05, 0.025);
      if (st.heat !== undefined) next = updateLabControls(next, { heaterOn: st.heat });
    }
    setLab(next);
    if (steps[0]?.formula) selectSubstance(steps[0].formula, false);
  };

  const totalGasMl = Object.values(lab.gasesEvolved).reduce((s, g) => s + g.volumeMl, 0);
  const totalPrecipG = Object.values(lab.precipitates).reduce((s, p) => s + p.massGrams, 0);
  const precipList = Object.values(lab.precipitates).filter((p) => p.moles > 0.0005);
  const gasList = Object.values(lab.gasesEvolved);
  const aqueousSpecies = Object.entries(lab.speciesMoles).filter(([f, m]) => f !== 'H2O' && m > 0.001);

  const maxStep = Math.max(1, lab.history.length - 1);
  const tempPath = lab.history
    .map((pt, i) => {
      const x = 10 + (i / maxStep) * 230;
      const y = 72 - ((Math.min(100, Math.max(15, pt.tempC)) - 15) / 85) * 60;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const phPath = lab.history
    .map((pt, i) => {
      const x = 10 + (i / maxStep) * 230;
      const y = 72 - (pt.pH / 14) * 60;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="lab-layout">
      {/* Left Reagent Rack & Controls */}
      <LiquidGlassCard className="left-drawer" style={{ width: '100%' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
          <div style={{ display: 'flex', gap: 3 }}>
            {([0.02, 0.05, 0.1] as const).map((d) => (
              <button
                key={d}
                type="button"
                className={`glass-btn ${doseMol === d ? 'glass-btn--active' : ''}`}
                style={{ padding: '3px 6px', fontSize: 10.5 }}
                onClick={() => setDoseMol(d)}
                title={`每次加入 ${d} mol`}
              >
                <span className="mono">{d}m</span>
              </button>
            ))}
          </div>
          <button type="button" className="glass-btn" style={{ padding: '4px 8px', fontSize: 11 }} onClick={handleReset}>
            <RotateCcw size={12} />
            <span>重置</span>
          </button>
        </div>

        <SegmentedControl
          options={GROUP_OPTS}
          value={reagentGroup}
          onChange={setReagentGroup}
          className="segmented-control--full"
        />

        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', paddingRight: 2 }}>
          <div className="reagent-grid">
            {visibleReagents.map((rg) => (
              <button
                key={rg.formula}
                type="button"
                className="reagent-btn"
                onClick={() => handleAddReagent(rg.formula)}
              >
                <span className="reagent-btn__formula">
                  <FormulaText formula={rg.formula} />
                </span>
                <span className="reagent-btn__name">{rg.name}</span>
              </button>
            ))}
          </div>
        </div>

        <hr className="hairline-divider" />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', gap: 5 }}>
            <button
              type="button"
              className={`glass-btn ${lab.heaterOn ? 'glass-btn--active' : ''}`}
              style={{ flex: 1, padding: '5px 8px', fontSize: 11.5 }}
              onClick={() => setLab((prev) => updateLabControls(prev, { heaterOn: !prev.heaterOn }))}
            >
              <Flame size={13} />
              <span>{lab.heaterOn ? '停止加热' : '加热'}</span>
            </button>
            <button
              type="button"
              className={`glass-btn ${lab.electrolysisOn ? 'glass-btn--active' : ''}`}
              style={{ flex: 1, padding: '5px 8px', fontSize: 11.5 }}
              onClick={() => setLab((prev) => updateLabControls(prev, { electrolysisOn: !prev.electrolysisOn }))}
            >
              <Zap size={13} />
              <span>{lab.electrolysisOn ? '断电' : '电解'}</span>
            </button>
          </div>

          <div style={{ display: 'flex', gap: 5 }}>
            <select
              className="glass-input"
              style={{ fontSize: 11.5, padding: '5px 6px' }}
              value={lab.catalyst}
              onChange={(e) => setLab((prev) => updateLabControls(prev, { catalyst: e.target.value }))}
              aria-label="催化剂"
            >
              <option value="">催化剂：无</option>
              <option value="MnO2">MnO2</option>
              <option value="FeCl3">FeCl3</option>
            </select>

            <select
              className="glass-input"
              style={{ fontSize: 11.5, padding: '5px 6px' }}
              value={lab.indicator}
              onChange={(e) => setLab((prev) => updateLabControls(prev, { indicator: e.target.value as IndicatorType }))}
              aria-label="指示剂"
            >
              <option value="none">指示剂：无</option>
              <option value="phenolphthalein">酚酞</option>
              <option value="litmus">紫色石蕊</option>
              <option value="methyl_orange">甲基橙</option>
            </select>
          </div>
        </div>
      </LiquidGlassCard>

      {/* Center + Right Telemetry, Vessel, Inventory & Log */}
      <div className="lab-bench">
        <LiquidGlassCard variant="elevated" className="lab-telemetry-strip">
          <div className="telemetry-cell">
            <span className="telemetry-label">温度</span>
            <span className="telemetry-value">{lab.temperatureC.toFixed(1)} °C</span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">pH</span>
            <span className="telemetry-value" style={{ color: lab.pH < 5 ? 'var(--status-err)' : lab.pH > 9 ? 'var(--accent)' : 'var(--ink-primary)' }}>
              {lab.pH.toFixed(2)}
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">进度 ξ</span>
            <span className="telemetry-value">{lab.totalExtentMol.toFixed(3)} mol</span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">气体</span>
            <span className="telemetry-value">{totalGasMl} mL</span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">沉淀</span>
            <span className="telemetry-value">{totalPrecipG.toFixed(2)} g</span>
          </div>
        </LiquidGlassCard>

        <div className="lab-stage-row">
          {/* Interactive Reaction Vessel Stage */}
          <LiquidGlassCard style={{ padding: 12, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', minHeight: 0 }}>
            <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <span className="pill-tag">
                <Droplets size={12} />
                {(lab.volumeL * 1000).toFixed(0)} mL · {lab.liquidColorNameZh}
              </span>
              {lab.lastReaction?.occurred && (
                <span className="pill-tag pill-tag--accent">{lab.lastReaction.categoryZh}</span>
              )}
            </div>

            <svg viewBox="0 0 300 280" style={{ width: '100%', maxWidth: 290, maxHeight: 240 }}>
              {lab.electrolysisOn && (
                <g>
                  <rect x="108" y="32" width="10" height="165" rx="2" fill="var(--ink-secondary)" />
                  <rect x="182" y="32" width="10" height="165" rx="2" fill="var(--ink-secondary)" />
                  <line x1="113" y1="32" x2="113" y2="12" stroke="var(--status-err)" strokeWidth="2.5" />
                  <line x1="187" y1="32" x2="187" y2="12" stroke="var(--accent)" strokeWidth="2.5" />
                  <text x="100" y="20" fontSize="10" fill="var(--status-err)" fontWeight="700">+</text>
                  <text x="195" y="20" fontSize="10" fill="var(--accent)" fontWeight="700">-</text>
                </g>
              )}

              {/* Liquid Body (clickable to inspect primary solute) */}
              <path
                d="M78,108 L222,108 L216,225 Q215,235 204,235 L96,235 Q85,235 84,225 Z"
                fill={lab.liquidColorCss}
                style={{ cursor: aqueousSpecies.length > 0 ? 'pointer' : 'default' }}
                onClick={() => {
                  if (aqueousSpecies[0]?.[0]) selectSubstance(aqueousSpecies[0][0], false);
                }}
              />
              <ellipse cx="150" cy="108" rx="72" ry="6" fill="rgba(255,255,255,0.35)" />

              {/* Precipitate Sediment Layer (clickable) */}
              {precipList.length > 0 && (
                <path
                  d={`M85,${232 - Math.min(26, precipList.length * 11)} Q150,${226 - Math.min(26, precipList.length * 11)} 215,${232 - Math.min(26, precipList.length * 11)} L214,233 Q212,235 204,235 L96,235 Q88,235 86,233 Z`}
                  fill={precipList[0].colorHex}
                  stroke="rgba(15,23,42,0.18)"
                  strokeWidth="0.8"
                  style={{ cursor: 'pointer' }}
                  onClick={() => selectSubstance(precipList[0].formula, false)}
                />
              )}

              {gasList.length > 0 &&
                [112, 134, 152, 170, 188].map((bx, i) => (
                  <circle
                    key={bx}
                    cx={bx}
                    cy={205 - (i % 3) * 14}
                    r={3 + (i % 2)}
                    fill="rgba(255,255,255,0.72)"
                    stroke="var(--accent)"
                    strokeWidth="0.6"
                    className="lab-bubble"
                    style={{ animationDelay: `${i * 0.28}s` }}
                  />
                ))}

              <path
                d="M72,58 L78,58 L84,225 Q85,237 97,237 L203,237 Q215,237 216,225 L222,58 L228,58"
                fill="none"
                stroke="var(--ink-secondary)"
                strokeWidth="2"
                strokeLinecap="round"
              />
              {[130, 160, 190, 215].map((y, idx) => (
                <line key={y} x1="86" y1={y} x2={idx % 2 === 0 ? 100 : 94} y2={y} stroke="var(--ink-muted)" strokeWidth="1" />
              ))}

              {lab.heaterOn && (
                <g transform="translate(150, 255)">
                  <path d="M0,-16 C6,-8 8,0 0,6 C-8,0 -6,-8 0,-16 Z" fill="#f97316" opacity="0.85" />
                  <path d="M0,-9 C3,-4 4,0 0,4 C-4,0 -3,-4 0,-9 Z" fill="#fde047" />
                </g>
              )}
            </svg>

            <div style={{ width: '100%', padding: '6px 10px', borderRadius: 'var(--radius-sm)', background: 'var(--glass-bg-subtle)', border: '0.5px solid var(--hairline)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--ink-muted)', marginBottom: 2 }}>
                <span style={{ color: 'var(--status-warn)', fontWeight: 600 }}>温度 15–100°C</span>
                <span style={{ color: 'var(--accent)', fontWeight: 600 }}>pH 0–14</span>
              </div>
              <svg viewBox="0 0 250 82" style={{ width: '100%', height: 60 }}>
                <line x1="10" y1="42" x2="240" y2="42" stroke="var(--hairline)" strokeDasharray="3 3" />
                <path d={tempPath} fill="none" stroke="var(--status-warn)" strokeWidth="1.8" />
                <path d={phPath} fill="none" stroke="var(--accent)" strokeWidth="1.8" />
              </svg>
            </div>
          </LiquidGlassCard>

          {/* Right Species Inventory & Reaction Log */}
          <LiquidGlassCard style={{ padding: 11, display: 'flex', flexDirection: 'column', gap: 8, minHeight: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 650, color: 'var(--accent)' }}>
              当前物质
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {aqueousSpecies.length === 0 && precipList.length === 0 && gasList.length === 0 ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  <button
                    type="button"
                    className="pill-tag pill-tag--clickable"
                    onClick={() => runStarterCombo([{ formula: 'AlCl3', mol: 0.05 }, { formula: 'NaOH', mol: 0.1 }])}
                  >
                    AlCl3 + NaOH
                  </button>
                  <button
                    type="button"
                    className="pill-tag pill-tag--clickable"
                    onClick={() => runStarterCombo([{ formula: 'CuSO4', mol: 0.05 }, { formula: 'NaOH', mol: 0.12 }, { heat: true }])}
                  >
                    CuSO4 沉淀热解
                  </button>
                  <button
                    type="button"
                    className="pill-tag pill-tag--clickable"
                    onClick={() => runStarterCombo([{ indicator: 'phenolphthalein', formula: 'NaOH', mol: 0.05 }])}
                  >
                    酚酞显色
                  </button>
                </div>
              ) : (
                <>
                  {aqueousSpecies.map(([f, m]) => (
                    <button
                      key={`aq_${f}`}
                      type="button"
                      className="pill-tag pill-tag--clickable"
                      onClick={() => selectSubstance(f, false)}
                    >
                      <FormulaText formula={f} />
                      <span className="mono" style={{ fontSize: 10, opacity: 0.75 }}>{m.toFixed(2)}mol</span>
                    </button>
                  ))}
                  {precipList.map((p) => (
                    <button
                      key={`pr_${p.formula}`}
                      type="button"
                      className="pill-tag pill-tag--accent pill-tag--clickable"
                      onClick={() => selectSubstance(p.formula, false)}
                    >
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: p.colorHex, border: '0.5px solid #64748b' }} />
                      <FormulaText formula={p.formula} />↓
                      <span className="mono" style={{ fontSize: 10 }}>{p.massGrams}g</span>
                    </button>
                  ))}
                  {gasList.map((g) => (
                    <button
                      key={`gs_${g.formula}`}
                      type="button"
                      className="pill-tag pill-tag--clickable"
                      onClick={() => selectSubstance(g.formula, false)}
                    >
                      <FormulaText formula={g.formula} />↑
                      <span className="mono" style={{ fontSize: 10 }}>{g.volumeMl}mL</span>
                    </button>
                  ))}
                </>
              )}
            </div>

            <hr className="hairline-divider" />

            <div style={{ fontSize: 12, fontWeight: 650 }}>实验记录</div>
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5 }}>
              {lab.reactionLog.map((entry) => (
                <div
                  key={entry.id}
                  className="inspector-tip-item"
                  style={{
                    fontSize: 11.5,
                    borderLeft:
                      entry.category === 'reaction'
                        ? '2px solid var(--accent)'
                        : entry.category === 'condition'
                        ? '2px solid var(--status-warn)'
                        : '0.5px solid var(--hairline)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                    <span style={{ fontWeight: 600 }}>{entry.messageZh}</span>
                    {entry.reaction && entry.reaction.occurred && (
                      <button
                        type="button"
                        className="glass-btn"
                        style={{ padding: '1px 6px', fontSize: 10 }}
                        onClick={() => launchReactionAnimation(entry.reaction!)}
                        title="演示成断键动画"
                      >
                        <PlayCircle size={10} />
                        <span>3D</span>
                      </button>
                    )}
                  </div>
                  {entry.equationText && (
                    <div className="mono" style={{ fontSize: 11, color: 'var(--accent)', marginTop: 2 }}>
                      {entry.equationText}
                    </div>
                  )}
                  {entry.phenomenaZh && entry.phenomenaZh.length > 0 && (
                    <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 2 }}>
                      {entry.phenomenaZh.join('；')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </LiquidGlassCard>
        </div>
      </div>
    </div>
  );
};
