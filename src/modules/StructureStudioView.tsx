import React, { useMemo, useState } from 'react';
import { Eye, Box, Compass, Tag, Search } from 'lucide-react';
import { LiquidGlassCard } from '../components/ui/LiquidGlassCard';
import { FormulaText } from '../components/ui/FormulaText';
import { SegmentedControl, type SegmentedOption } from '../components/ui/SegmentedControl';
import { Molecule3DCanvas } from '../components/three/Molecule3DCanvas';
import { useAppContext } from '../context/AppContext';
import { SUBSTANCE_CATALOG, type CatalogEntry } from '../engine/data/catalog';
import { buildCrystalGraph } from '../engine/geometry/crystalBuilder';

type CatFilter = 'all' | CatalogEntry['category'];

const FILTER_OPTS: SegmentedOption<CatFilter>[] = [
  { value: 'all', label: '全部' },
  { value: 'inorganic_molecule', label: '无机' },
  { value: 'polyatomic_ion', label: '离子' },
  { value: 'organic', label: '有机' },
  { value: 'crystal', label: '晶体' },
];

export const StructureStudioView: React.FC = () => {
  const {
    selectedSubstance,
    selectedAtomId,
    selectedBondId,
    selectSubstance,
    selectAtom,
    selectBond,
  } = useAppContext();

  const [filter, setFilter] = useState<CatFilter>('all');
  const [customInput, setCustomInput] = useState('');
  const [showOrbitals, setShowOrbitals] = useState(true);
  const [showDipole, setShowDipole] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [showUnitCell, setShowUnitCell] = useState(true);
  const [supercellSize, setSupercellSize] = useState<1 | 2>(1);

  const filteredCatalog = useMemo(() => {
    if (filter === 'all') return SUBSTANCE_CATALOG;
    return SUBSTANCE_CATALOG.filter((c) => c.category === filter);
  }, [filter]);

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customInput.trim()) return;
    selectSubstance(customInput.trim(), false);
  };

  const handleSelectEntry = (entry: CatalogEntry) => {
    if (entry.crystalKey) {
      selectSubstance(buildCrystalGraph(entry.crystalKey, supercellSize), false);
    } else {
      selectSubstance(entry.notation, false);
    }
  };

  const handleToggleSupercell = (size: 1 | 2) => {
    setSupercellSize(size);
    if (selectedSubstance.crystalSpec) {
      selectSubstance(buildCrystalGraph(selectedSubstance.crystalSpec.crystalKey, size), false);
    }
  };

  return (
    <div className="module-stage">
      {/* Left Substance Browser Drawer */}
      <LiquidGlassCard className="left-drawer">
        <form onSubmit={handleCustomSubmit} style={{ display: 'flex', gap: 6 }}>
          <input
            type="text"
            className="glass-input"
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            placeholder="任意分子式 / SMILES..."
            aria-label="输入任意化学式或SMILES构造3D模型"
          />
          <button type="submit" className="glass-btn glass-btn--primary" title="实时构型求解">
            <Search size={13} />
          </button>
        </form>

        <SegmentedControl options={FILTER_OPTS} value={filter} onChange={setFilter} />

        <div className="left-drawer__list">
          {filteredCatalog.map((entry) => {
            const isActive =
              selectedSubstance.rawInput === entry.notation ||
              (entry.crystalKey && selectedSubstance.crystalSpec?.crystalKey === entry.crystalKey);
            return (
              <button
                key={entry.notation}
                type="button"
                className={`catalog-item ${isActive ? 'catalog-item--active' : ''}`}
                onClick={() => handleSelectEntry(entry)}
              >
                <span>{entry.labelZh}</span>
                <span className="mono" style={{ fontSize: 10.5, opacity: 0.72 }}>
                  {entry.category === 'crystal' ? '晶胞' : entry.category === 'polyatomic_ion' ? '离子' : ''}
                </span>
              </button>
            );
          })}
        </div>
      </LiquidGlassCard>

      {/* Main 3D Molecular & Crystal Viewport */}
      <LiquidGlassCard className="stage-canvas-wrap">
        <Molecule3DCanvas
          graph={selectedSubstance}
          selectedAtomId={selectedAtomId}
          selectedBondId={selectedBondId}
          showOrbitals={showOrbitals}
          showDipole={showDipole}
          showLabels={showLabels}
          showUnitCell={showUnitCell}
          onSelectAtom={selectAtom}
          onSelectBond={selectBond}
        />

        {/* Top-Left VSEPR / Crystal Telemetry Overlay */}
        <div className="stage-overlay-tl">
          <LiquidGlassCard variant="elevated" style={{ padding: '10px 14px', borderRadius: 'var(--radius-md)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span style={{ fontSize: 16, fontWeight: 700 }}>
                <FormulaText formula={selectedSubstance.displayFormula || selectedSubstance.formula} />
              </span>
              <span className="pill-tag pill-tag--accent mono">{selectedSubstance.vseprNotation}</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
              {selectedSubstance.geometryNameZh}
            </div>
            {selectedSubstance.delocalizedSystems.length > 0 && (
              <div style={{ fontSize: 11, color: 'var(--accent)', marginTop: 4 }} className="mono">
                离域体系: {selectedSubstance.delocalizedSystems.join(', ')}
              </div>
            )}

            {selectedSubstance.crystalSpec && (
              <div style={{ marginTop: 8, paddingTop: 8, borderTop: '0.5px solid var(--hairline)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <span style={{ fontSize: 11, fontWeight: 650, color: 'var(--accent)' }}>晶胞均摊法推导</span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className={`glass-btn ${supercellSize === 1 ? 'glass-btn--active' : ''}`}
                      style={{ padding: '2px 7px', fontSize: 10.5 }}
                      onClick={() => handleToggleSupercell(1)}
                    >
                      1×1×1
                    </button>
                    <button
                      type="button"
                      className={`glass-btn ${supercellSize === 2 ? 'glass-btn--active' : ''}`}
                      style={{ padding: '2px 7px', fontSize: 10.5 }}
                      onClick={() => handleToggleSupercell(2)}
                    >
                      2×2×2
                    </button>
                  </div>
                </div>
                {selectedSubstance.crystalSpec.unitCellContributions.map((uc, idx) => (
                  <div key={idx} style={{ fontSize: 11, color: 'var(--ink-secondary)', marginBottom: 3 }} className="tabular">
                    <span className="mono" style={{ fontWeight: 650 }}>{uc.element}</span>：{uc.positionTypeZh} = <span className="mono">{uc.shareFraction} = {uc.netAtoms}</span>
                  </div>
                ))}
              </div>
            )}
          </LiquidGlassCard>
        </div>

        {/* Top-Right Display Toggles */}
        <div className="stage-overlay-tr">
          <LiquidGlassCard variant="elevated" style={{ padding: 8, borderRadius: 'var(--radius-md)', display: 'flex', flexDirection: 'column', gap: 5 }}>
            {!selectedSubstance.crystalSpec ? (
              <>
                <button
                  type="button"
                  className={`glass-btn ${showOrbitals ? 'glass-btn--active' : ''}`}
                  onClick={() => setShowOrbitals((v) => !v)}
                  style={{ justifyContent: 'flex-start' }}
                >
                  <Eye size={13} />
                  <span>孤对电子与 π 轨道云</span>
                </button>
                <button
                  type="button"
                  className={`glass-btn ${showDipole ? 'glass-btn--active' : ''}`}
                  onClick={() => setShowDipole((v) => !v)}
                  style={{ justifyContent: 'flex-start' }}
                >
                  <Compass size={13} />
                  <span>分子极性偶极矢</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                className={`glass-btn ${showUnitCell ? 'glass-btn--active' : ''}`}
                onClick={() => setShowUnitCell((v) => !v)}
                style={{ justifyContent: 'flex-start' }}
              >
                <Box size={13} />
                <span>显示晶胞边界框</span>
              </button>
            )}
            <button
              type="button"
              className={`glass-btn ${showLabels ? 'glass-btn--active' : ''}`}
              onClick={() => setShowLabels((v) => !v)}
              style={{ justifyContent: 'flex-start' }}
            >
              <Tag size={13} />
              <span>原子元素符号标签</span>
            </button>
          </LiquidGlassCard>
        </div>

        {/* Bottom Interactive Hint */}
        <div className="stage-overlay-bl">
          <LiquidGlassCard variant="subtle" style={{ padding: '6px 12px', fontSize: 11.5, color: 'var(--ink-secondary)' }}>
            VSEPR 球面排斥力实时求解 · 左键拖拽旋转 · 滚轮缩放 · 点击任意原子或化学键实时刷新右侧档案
          </LiquidGlassCard>
        </div>
      </LiquidGlassCard>
    </div>
  );
};
