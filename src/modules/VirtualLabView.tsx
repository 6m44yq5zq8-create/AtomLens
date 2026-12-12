import React, { useState } from 'react';
import { Flame, Zap, RotateCcw, Droplets } from 'lucide-react';
import { LiquidGlassCard } from '../components/ui/LiquidGlassCard';
import { FormulaText } from '../components/ui/FormulaText';
import { useAppContext } from '../context/AppContext';
import {
  addReagentToLab,
  createInitialLabState,
  updateLabControls,
  type IndicatorType,
  type LabState,
} from '../engine/lab/labSimulator';

const LAB_REAGENTS = [
  { formula: 'HCl', name: '稀盐酸' },
  { formula: 'H2SO4', name: '稀硫酸' },
  { formula: 'HNO3', name: '稀硝酸' },
  { formula: 'NaOH', name: '氢氧化钠' },
  { formula: 'NH3·H2O', name: '氨水' },
  { formula: 'Ca(OH)2', name: '澄清石灰水' },
  { formula: 'CuSO4', name: '硫酸铜溶液' },
  { formula: 'AlCl3', name: '氯化铝溶液' },
  { formula: 'FeCl3', name: '氯化铁溶液' },
  { formula: 'FeSO4', name: '硫酸亚铁' },
  { formula: 'AgNO3', name: '硝酸银溶液' },
  { formula: 'BaCl2', name: '氯化钡溶液' },
  { formula: 'Na2CO3', name: '碳酸钠溶液' },
  { formula: 'KMnO4', name: '高锰酸钾' },
  { formula: 'KSCN', name: '硫氰化钾' },
  { formula: 'NaCl', name: '氯化钠溶液' },
  { formula: 'Na', name: '金属钠块' },
  { formula: 'Cu', name: '紫红色铜片' },
  { formula: 'Fe', name: '还原铁粉' },
  { formula: 'Al', name: '铝片' },
  { formula: 'H2O2', name: '过氧化氢' },
  { formula: 'CH3CHO', name: '乙醛溶液' },
];

export const VirtualLabView: React.FC = () => {
  const { selectSubstance } = useAppContext();
  const [lab, setLab] = useState<LabState>(() => createInitialLabState());

  const handleAddReagent = (formula: string) => {
    setLab((prev) => addReagentToLab(prev, formula, 0.05, 0.025));
    selectSubstance(formula, false);
  };

  const handleReset = () => {
    setLab(createInitialLabState());
  };

  const totalGasMl = Object.values(lab.gasesEvolved).reduce((s, g) => s + g.volumeMl, 0);
  const totalPrecipG = Object.values(lab.precipitates).reduce((s, p) => s + p.massGrams, 0);
  const precipList = Object.values(lab.precipitates).filter((p) => p.moles > 0.0005);
  const gasList = Object.values(lab.gasesEvolved);
  const aqueousSpecies = Object.entries(lab.speciesMoles).filter(([f, m]) => f !== 'H2O' && m > 0.001);

  // Build SVG telemetry curve paths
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
      {/* Left Reagent & Instrument Controls */}
      <LiquidGlassCard className="left-drawer" style={{ width: '100%' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 12.5, fontWeight: 650 }}>试剂架 (每次滴加 0.05 mol)</span>
          <button type="button" className="glass-btn" style={{ padding: '4px 8px', fontSize: 11 }} onClick={handleReset}>
            <RotateCcw size={12} />
            <span>重置</span>
          </button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', paddingRight: 2 }}>
          <div className="reagent-grid">
            {LAB_REAGENTS.map((rg) => (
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
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className={`glass-btn ${lab.heaterOn ? 'glass-btn--active' : ''}`}
              style={{ flex: 1 }}
              onClick={() => setLab((prev) => updateLabControls(prev, { heaterOn: !prev.heaterOn }))}
            >
              <Flame size={13} />
              <span>{lab.heaterOn ? '停止加热' : '加热 (Δ)'}</span>
            </button>
            <button
              type="button"
              className={`glass-btn ${lab.electrolysisOn ? 'glass-btn--active' : ''}`}
              style={{ flex: 1 }}
              onClick={() => setLab((prev) => updateLabControls(prev, { electrolysisOn: !prev.electrolysisOn }))}
            >
              <Zap size={13} />
              <span>{lab.electrolysisOn ? '断开电极' : '直流电解'}</span>
            </button>
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <select
              className="glass-input"
              style={{ fontSize: 11.5 }}
              value={lab.catalyst}
              onChange={(e) => setLab((prev) => updateLabControls(prev, { catalyst: e.target.value }))}
              aria-label="选择催化剂"
            >
              <option value="">催化剂: 无</option>
              <option value="MnO2">催化剂: MnO2</option>
              <option value="FeCl3">催化剂: FeCl3</option>
            </select>

            <select
              className="glass-input"
              style={{ fontSize: 11.5 }}
              value={lab.indicator}
              onChange={(e) => setLab((prev) => updateLabControls(prev, { indicator: e.target.value as IndicatorType }))}
              aria-label="选择酸碱指示剂"
            >
              <option value="none">指示剂: 无</option>
              <option value="phenolphthalein">酚酞试剂</option>
              <option value="litmus">紫色石蕊</option>
              <option value="methyl_orange">甲基橙</option>
            </select>
          </div>
        </div>
      </LiquidGlassCard>

      {/* Center + Right Lab Telemetry, Glassware, Inventory, Log */}
      <div className="lab-bench">
        {/* Top Real-Time Telemetry Strip */}
        <LiquidGlassCard variant="elevated" className="lab-telemetry-strip">
          <div className="telemetry-cell">
            <span className="telemetry-label">体系温度 (T)</span>
            <span className="telemetry-value">{lab.temperatureC.toFixed(1)} °C</span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">溶液 pH 值</span>
            <span className="telemetry-value" style={{ color: lab.pH < 5 ? 'var(--status-err)' : lab.pH > 9 ? 'var(--accent)' : 'var(--ink-primary)' }}>
              {lab.pH.toFixed(2)}
            </span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">反应进度 ξ</span>
            <span className="telemetry-value">{lab.totalExtentMol.toFixed(3)} mol</span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">累计气体体积</span>
            <span className="telemetry-value">{totalGasMl} mL</span>
          </div>
          <div className="telemetry-cell">
            <span className="telemetry-label">沉淀总质量</span>
            <span className="telemetry-value">{totalPrecipG.toFixed(2)} g</span>
          </div>
        </LiquidGlassCard>

        <div className="lab-stage-row">
          {/* Interactive Reaction Vessel Stage */}
          <LiquidGlassCard style={{ padding: 16, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', position: 'relative' }}>
            <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="pill-tag">
                <Droplets size={12} />
                溶液体积 {(lab.volumeL * 1000).toFixed(0)} mL · {lab.liquidColorNameZh}
              </span>
              {lab.lastReaction?.occurred && (
                <span className="pill-tag pill-tag--accent">{lab.lastReaction.categoryZh}</span>
              )}
            </div>

            {/* Precision SVG Borosilicate Beaker / Electrolytic Cell */}
            <svg viewBox="0 0 300 280" style={{ width: '100%', maxWidth: 320, maxHeight: 270 }}>
              {/* Electrolysis Electrodes */}
              {lab.electrolysisOn && (
                <g>
                  <rect x="108" y="32" width="10" height="165" rx="2" fill="#334155" />
                  <rect x="182" y="32" width="10" height="165" rx="2" fill="#334155" />
                  <line x1="113" y1="32" x2="113" y2="12" stroke="#b91c1c" strokeWidth="2.5" />
                  <line x1="187" y1="32" x2="187" y2="12" stroke="#0f4c81" strokeWidth="2.5" />
                  <text x="100" y="20" fontSize="10" fill="#b91c1c" fontWeight="700">+</text>
                  <text x="195" y="20" fontSize="10" fill="#0f4c81" fontWeight="700">-</text>
                </g>
              )}

              {/* Liquid Body */}
              <path
                d="M78,108 L222,108 L216,225 Q215,235 204,235 L96,235 Q85,235 84,225 Z"
                fill={lab.liquidColorCss}
              />
              {/* Liquid Meniscus */}
              <ellipse cx="150" cy="108" rx="72" ry="6" fill="rgba(255,255,255,0.35)" />

              {/* Precipitate Sediment Layer */}
              {precipList.length > 0 && (
                <path
                  d={`M85,${232 - Math.min(26, precipList.length * 11)} Q150,${226 - Math.min(26, precipList.length * 11)} 215,${232 - Math.min(26, precipList.length * 11)} L214,233 Q212,235 204,235 L96,235 Q88,235 86,233 Z`}
                  fill={precipList[0].colorHex}
                  stroke="rgba(15,23,42,0.18)"
                  strokeWidth="0.8"
                />
              )}

              {/* Rising Gas Bubbles */}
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

              {/* Glass Beaker Outline & Graduations */}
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

              {/* Alcohol Burner Flame */}
              {lab.heaterOn && (
                <g transform="translate(150, 255)">
                  <path d="M0,-16 C6,-8 8,0 0,6 C-8,0 -6,-8 0,-16 Z" fill="#f97316" opacity="0.85" />
                  <path d="M0,-9 C3,-4 4,0 0,4 C-4,0 -3,-4 0,-9 Z" fill="#fde047" />
                </g>
              )}
            </svg>

            {/* Dual Telemetry History Chart (T & pH) */}
            <div style={{ width: '100%', padding: '8px 10px', borderRadius: 'var(--radius-sm)', background: 'var(--glass-bg-subtle)', border: '0.5px solid var(--hairline)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--ink-muted)', marginBottom: 4 }}>
                <span style={{ color: '#b45309', fontWeight: 600 }}>温度 T(t) [15–100°C]</span>
                <span style={{ color: 'var(--accent)', fontWeight: 600 }}>酸碱度 pH(t) [0–14]</span>
              </div>
              <svg viewBox="0 0 250 82" style={{ width: '100%', height: 68 }}>
                <line x1="10" y1="42" x2="240" y2="42" stroke="var(--hairline)" strokeDasharray="3 3" />
                <path d={tempPath} fill="none" stroke="#b45309" strokeWidth="1.8" />
                <path d={phPath} fill="none" stroke="var(--accent)" strokeWidth="1.8" />
              </svg>
            </div>
          </LiquidGlassCard>

          {/* Right Lab Species Inventory & Live Reaction Log */}
          <LiquidGlassCard style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 650, color: 'var(--accent)' }}>
              器皿内实时物质清单 (点击查看档案)
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {aqueousSpecies.length === 0 && precipList.length === 0 && gasList.length === 0 && (
                <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>当前仅含纯净水 H2O，请从左侧添加试剂</span>
              )}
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
            </div>

            <hr className="hairline-divider" />

            <div style={{ fontSize: 12, fontWeight: 650 }}>实验记录与推演日志</div>
            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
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
                        ? '2px solid #b45309'
                        : '0.5px solid var(--hairline)',
                  }}
                >
                  <div style={{ fontWeight: 600 }}>{entry.messageZh}</div>
                  {entry.equationText && (
                    <div className="mono" style={{ fontSize: 11, color: 'var(--accent)', marginTop: 2 }}>
                      {entry.equationText}
                    </div>
                  )}
                  {entry.phenomenaZh && entry.phenomenaZh.length > 0 && (
                    <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 2 }}>
                      现象：{entry.phenomenaZh.join('；')}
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
