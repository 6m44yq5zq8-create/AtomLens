import React, { useMemo } from 'react';
import { Atom, FlaskConical, BookOpen, Crosshair, Link2 } from 'lucide-react';
import { LiquidGlassCard } from '../ui/LiquidGlassCard';
import { FormulaText } from '../ui/FormulaText';
import { useAppContext } from '../../context/AppContext';
import { generateSubstanceProfile } from '../../engine/inspector/substanceProfiler';
import { getElementData } from '../../engine/data/elements';

export const CoreInspector: React.FC = () => {
  const { selectedSubstance, selectedAtomId, selectedBondId, selectAtom, selectBond } = useAppContext();

  const profile = useMemo(() => generateSubstanceProfile(selectedSubstance), [selectedSubstance]);

  const focusedAtom = useMemo(
    () => (selectedAtomId ? selectedSubstance.atoms.find((a) => a.id === selectedAtomId) : undefined),
    [selectedSubstance, selectedAtomId]
  );

  const focusedBond = useMemo(
    () => (selectedBondId ? selectedSubstance.bonds.find((b) => b.id === selectedBondId) : undefined),
    [selectedSubstance, selectedBondId]
  );

  const focusedBondEndpoints = useMemo(() => {
    if (!focusedBond) return undefined;
    const fromA = selectedSubstance.atoms.find((a) => a.id === focusedBond.from);
    const toA = selectedSubstance.atoms.find((a) => a.id === focusedBond.to);
    return { fromA, toA };
  }, [focusedBond, selectedSubstance]);

  return (
    <LiquidGlassCard variant="elevated" className="core-inspector" aria-label="Core Inspector 物质详细档案">
      <div className="core-inspector__header">
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--ink-primary)' }}>
            <FormulaText formula={profile.formula} />
          </div>
          <span className="pill-tag pill-tag--accent tabular">
            {profile.molarMass.toFixed(2)} g/mol
          </span>
        </div>
        <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>
          {profile.nameZh}
        </div>
        <div style={{ fontSize: 11, color: 'var(--ink-muted)' }} className="mono">
          {profile.iupacName}
        </div>
      </div>

      <div className="core-inspector__body">
        {focusedAtom && (
          <div className="inspector-focus-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 12, fontWeight: 650, color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: 5 }}>
                <Crosshair size={13} />
                选中原子 · {focusedAtom.element} ({getElementData(focusedAtom.element).nameZh})
              </span>
              <button type="button" className="glass-btn" style={{ padding: '2px 6px', fontSize: 10.5 }} onClick={() => selectAtom(null)}>
                清除
              </button>
            </div>
            <div className="inspector-kv-grid" style={{ fontSize: 11.5 }}>
              <span className="inspector-kv-key">氧化态 / 化合价</span>
              <span className="inspector-kv-val mono">{focusedAtom.oxidationState > 0 ? `+${focusedAtom.oxidationState}` : focusedAtom.oxidationState}</span>
              <span className="inspector-kv-key">杂化类型</span>
              <span className="inspector-kv-val mono">{focusedAtom.hybridization === 'none' ? '未杂化' : focusedAtom.hybridization}</span>
              <span className="inspector-kv-key">价电子 / 孤对</span>
              <span className="inspector-kv-val mono">{focusedAtom.valenceElectrons} e⁻ / {focusedAtom.lonePairs} 对孤对</span>
              <span className="inspector-kv-key">成键统计</span>
              <span className="inspector-kv-val mono">σ: {focusedAtom.sigmaBonds} · π: {focusedAtom.piBonds} · 空间数 {focusedAtom.stericNumber}</span>
              <span className="inspector-kv-key">电负性 (Pauling)</span>
              <span className="inspector-kv-val mono">{getElementData(focusedAtom.element).electronegativity} (δq = {focusedAtom.partialCharge})</span>
            </div>
          </div>
        )}

        {focusedBond && focusedBondEndpoints && (
          <div className="inspector-focus-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 12, fontWeight: 650, color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: 5 }}>
                <Link2 size={13} />
                选中化学键 · {focusedBondEndpoints.fromA?.element}—{focusedBondEndpoints.toA?.element}
              </span>
              <button type="button" className="glass-btn" style={{ padding: '2px 6px', fontSize: 10.5 }} onClick={() => selectBond(null)}>
                清除
              </button>
            </div>
            <div className="inspector-kv-grid" style={{ fontSize: 11.5 }}>
              <span className="inspector-kv-key">键级</span>
              <span className="inspector-kv-val mono">
                {focusedBond.order === 1 ? '1 (单键)' : focusedBond.order === 1.5 ? '1.5 (离域/芳香键)' : focusedBond.order === 2 ? '2 (双键)' : '3 (三键)'}
              </span>
              <span className="inspector-kv-key">键长 / 键能</span>
              <span className="inspector-kv-val mono">{focusedBond.lengthPm} pm · {focusedBond.energyKjMol} kJ/mol</span>
              <span className="inspector-kv-key">极性 (ΔEN)</span>
              <span className="inspector-kv-val mono">
                {focusedBond.polarityDeltaEN} ({focusedBond.dipoleDirection === 'nonpolar' ? '非极性共价键' : '极性共价键'})
              </span>
              {focusedBond.delocalizedPiLabel && (
                <>
                  <span className="inspector-kv-key">离域 π 体系</span>
                  <span className="inspector-kv-val mono">{focusedBond.delocalizedPiLabel}</span>
                </>
              )}
            </div>
          </div>
        )}

        {/* Section 1: Basic & Microscopic Structure */}
        <section className="inspector-section">
          <div className="inspector-section__title">
            <Atom size={13} />
            <span>一 · 基础与微观结构参数</span>
          </div>
          <div className="inspector-kv-grid">
            <span className="inspector-kv-key">VSEPR 构型</span>
            <span className="inspector-kv-val">
              <span className="mono" style={{ fontWeight: 600, marginRight: 5 }}>{profile.vseprNotation}</span>
              {profile.geometryNameZh}
            </span>
            <span className="inspector-kv-key">中心杂化</span>
            <span className="inspector-kv-val mono">{profile.centralHybridization}</span>
            <span className="inspector-kv-key">实测键角</span>
            <span className="inspector-kv-val tabular">{profile.bondAngleSummary}</span>
            <span className="inspector-kv-key">分子极性</span>
            <span className="inspector-kv-val">{profile.polarityZh}</span>
            <span className="inspector-kv-key">晶体类型</span>
            <span className="inspector-kv-val">{profile.crystalTypeZh}</span>
            <span className="inspector-kv-key">微粒作用力</span>
            <span className="inspector-kv-val">{profile.intermolecularForcesZh.join('、')}</span>
            <span className="inspector-kv-key">成键统计</span>
            <span className="inspector-kv-val mono">{profile.bondCountsSummary}</span>
          </div>

          {selectedSubstance.functionalGroups.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
              {selectedSubstance.functionalGroups.map((fg, i) => (
                <span key={`${fg.type}_${i}`} className="pill-tag pill-tag--accent">
                  {fg.nameZh}
                </span>
              ))}
            </div>
          )}
        </section>

        <hr className="hairline-divider" />

        {/* Section 2: Physicochemical & Lab Features */}
        <section className="inspector-section">
          <div className="inspector-section__title">
            <FlaskConical size={13} />
            <span>二 · 理化性质与实验特征</span>
          </div>
          <div className="inspector-kv-grid">
            <span className="inspector-kv-key">状态与外观</span>
            <span className="inspector-kv-val">{profile.roomStateAndColorZh}</span>
            <span className="inspector-kv-key">溶解性</span>
            <span className="inspector-kv-val">{profile.solubilityZh}</span>
            <span className="inspector-kv-key">酸碱与氧化性</span>
            <span className="inspector-kv-val">{profile.acidBaseAndRedoxZh}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 2 }}>
            {profile.labPhenomenaAndTestsZh.map((t, idx) => (
              <div key={idx} className="inspector-tip-item">
                {t}
              </div>
            ))}
          </div>
        </section>

        <hr className="hairline-divider" />

        {/* Section 3: High School Exam Points */}
        <section className="inspector-section">
          <div className="inspector-section__title">
            <BookOpen size={13} />
            <span>三 · 高中化学核心考点提示</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {profile.examTipsZh.map((tip, idx) => (
              <div key={idx} className="inspector-tip-item" style={{ borderLeft: '2px solid var(--accent)' }}>
                {tip}
              </div>
            ))}
          </div>
        </section>
      </div>
    </LiquidGlassCard>
  );
};
