import React, { useMemo } from 'react';
import { Atom, FlaskConical, BookOpen, Crosshair, Link2, Box } from 'lucide-react';
import { LiquidGlassCard } from '../ui/LiquidGlassCard';
import { FormulaText } from '../ui/FormulaText';
import { useAppContext } from '../../context/AppContext';
import { generateSubstanceProfile } from '../../engine/inspector/substanceProfiler';
import { getElementData } from '../../engine/data/elements';

export const CoreInspector: React.FC = () => {
  const {
    activeTab,
    selectedSubstance,
    selectedAtomId,
    selectedBondId,
    selectSubstance,
    selectAtom,
    selectBond,
  } = useAppContext();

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

  const showSecondaryName =
    profile.iupacName &&
    profile.iupacName !== profile.formula &&
    profile.iupacName !== profile.nameZh &&
    profile.iupacName !== selectedSubstance.rawInput;

  return (
    <LiquidGlassCard variant="elevated" className="core-inspector core-inspector--drawer" aria-label="物质详情">
      <div className="core-inspector__header">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--ink-primary)' }}>
            <FormulaText formula={profile.formula} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            {activeTab !== 'structure' && (
              <button
                type="button"
                className="glass-btn"
                style={{ padding: '2px 7px', fontSize: 11 }}
                onClick={() => selectSubstance(selectedSubstance, true)}
                title="查看三维结构"
              >
                <Box size={11} />
                <span>3D</span>
              </button>
            )}
            <span className="pill-tag pill-tag--accent tabular">
              {profile.molarMass.toFixed(2)} g/mol
            </span>
          </div>
        </div>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-secondary)' }}>
          {profile.nameZh}
        </div>
        {showSecondaryName && (
          <div style={{ fontSize: 11, color: 'var(--ink-muted)' }} className="mono">
            {profile.iupacName}
          </div>
        )}
      </div>

      <div className="core-inspector__body">
        {focusedAtom && (
          <div className="inspector-focus-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 12, fontWeight: 650, color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: 5 }}>
                <Crosshair size={13} />
                {focusedAtom.element}（{getElementData(focusedAtom.element).nameZh}）
              </span>
              <button type="button" className="glass-btn" style={{ padding: '2px 6px', fontSize: 10.5 }} onClick={() => selectAtom(null)}>
                清除
              </button>
            </div>
            <div className="inspector-kv-grid" style={{ fontSize: 11.5 }}>
              <span className="inspector-kv-key">化合价</span>
              <span className="inspector-kv-val mono">{focusedAtom.oxidationState > 0 ? `+${focusedAtom.oxidationState}` : focusedAtom.oxidationState}</span>
              <span className="inspector-kv-key">杂化</span>
              <span className="inspector-kv-val mono">{focusedAtom.hybridization === 'none' ? '未杂化' : focusedAtom.hybridization}</span>
              <span className="inspector-kv-key">孤对电子</span>
              <span className="inspector-kv-val mono">{focusedAtom.valenceElectrons} 价电子 / {focusedAtom.lonePairs} 对孤对</span>
              <span className="inspector-kv-key">成键</span>
              <span className="inspector-kv-val mono">σ {focusedAtom.sigmaBonds} · π {focusedAtom.piBonds} · 空间数 {focusedAtom.stericNumber}</span>
              <span className="inspector-kv-key">电负性</span>
              <span className="inspector-kv-val mono">{getElementData(focusedAtom.element).electronegativity}（δq {focusedAtom.partialCharge}）</span>
            </div>
          </div>
        )}

        {focusedBond && focusedBondEndpoints && (
          <div className="inspector-focus-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 12, fontWeight: 650, color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: 5 }}>
                <Link2 size={13} />
                {focusedBondEndpoints.fromA?.element}—{focusedBondEndpoints.toA?.element} 键
              </span>
              <button type="button" className="glass-btn" style={{ padding: '2px 6px', fontSize: 10.5 }} onClick={() => selectBond(null)}>
                清除
              </button>
            </div>
            <div className="inspector-kv-grid" style={{ fontSize: 11.5 }}>
              <span className="inspector-kv-key">键级</span>
              <span className="inspector-kv-val mono">
                {focusedBond.order === 1 ? '1（单键）' : focusedBond.order === 1.5 ? '1.5（离域键）' : focusedBond.order === 2 ? '2（双键）' : '3（三键）'}
              </span>
              <span className="inspector-kv-key">键参数</span>
              <span className="inspector-kv-val mono">{focusedBond.lengthPm} pm · {focusedBond.energyKjMol} kJ/mol</span>
              <span className="inspector-kv-key">极性</span>
              <span className="inspector-kv-val mono">
                ΔEN = {focusedBond.polarityDeltaEN}（{focusedBond.dipoleDirection === 'nonpolar' ? '非极性' : '极性'}）
              </span>
              {focusedBond.delocalizedPiLabel && (
                <>
                  <span className="inspector-kv-key">离域键</span>
                  <span className="inspector-kv-val mono">{focusedBond.delocalizedPiLabel}</span>
                </>
              )}
            </div>
          </div>
        )}

        <section className="inspector-section">
          <div className="inspector-section__title">
            <Atom size={13} />
            <span>结构</span>
          </div>
          <div className="inspector-kv-grid">
            <span className="inspector-kv-key">构型</span>
            <span className="inspector-kv-val">
              <span className="mono" style={{ fontWeight: 600, marginRight: 5 }}>{profile.vseprNotation}</span>
              {profile.geometryNameZh}
            </span>
            <span className="inspector-kv-key">杂化</span>
            <span className="inspector-kv-val mono">{profile.centralHybridization}</span>
            <span className="inspector-kv-key">键角</span>
            <span className="inspector-kv-val tabular">{profile.bondAngleSummary}</span>
            <span className="inspector-kv-key">极性</span>
            <span className="inspector-kv-val">{profile.polarityZh}</span>
            <span className="inspector-kv-key">晶体</span>
            <span className="inspector-kv-val">{profile.crystalTypeZh}</span>
            <span className="inspector-kv-key">作用力</span>
            <span className="inspector-kv-val">{profile.intermolecularForcesZh.join('、')}</span>
            <span className="inspector-kv-key">成键</span>
            <span className="inspector-kv-val mono">{profile.bondCountsSummary}</span>
          </div>

          {selectedSubstance.functionalGroups.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 2 }}>
              {selectedSubstance.functionalGroups.map((fg, i) => (
                <span key={`${fg.type}_${i}`} className="pill-tag pill-tag--accent">
                  {fg.nameZh}
                </span>
              ))}
            </div>
          )}
        </section>

        <hr className="hairline-divider" />

        <section className="inspector-section">
          <div className="inspector-section__title">
            <FlaskConical size={13} />
            <span>性质与检验</span>
          </div>
          <div className="inspector-kv-grid">
            <span className="inspector-kv-key">外观</span>
            <span className="inspector-kv-val">{profile.roomStateAndColorZh}</span>
            <span className="inspector-kv-key">溶解性</span>
            <span className="inspector-kv-val">{profile.solubilityZh}</span>
            <span className="inspector-kv-key">酸碱氧化</span>
            <span className="inspector-kv-val">{profile.acidBaseAndRedoxZh}</span>
          </div>
          {profile.labPhenomenaAndTestsZh.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 2 }}>
              {profile.labPhenomenaAndTestsZh.map((t, idx) => (
                <div key={idx} className="inspector-tip-item">
                  {t}
                </div>
              ))}
            </div>
          )}
        </section>

        {profile.examTipsZh.length > 0 && (
          <>
            <hr className="hairline-divider" />
            <section className="inspector-section">
              <div className="inspector-section__title">
                <BookOpen size={13} />
                <span>考点提示</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {profile.examTipsZh.map((tip, idx) => (
                  <div key={idx} className="inspector-tip-item" style={{ borderLeft: '2px solid var(--accent)' }}>
                    {tip}
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </LiquidGlassCard>
  );
};
