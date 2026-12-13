import React, { useMemo, useState } from 'react';
import { Eye, Box, Compass, Tag, RotateCcw, Plus, X } from 'lucide-react';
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

function catalogFormulaDisplay(entry: CatalogEntry): string {
  if (!entry.crystalKey) return entry.notation;
  if (entry.crystalKey === 'diamond' || entry.crystalKey === 'graphite') return 'C';
  if (entry.crystalKey === 'ice') return 'H2O';
  return entry.crystalKey;
}

export const StructureStudioView: React.FC = () => {
  const {
    resolvedTheme,
    selectedSubstance,
    selectedAtomId,
    selectedBondId,
    selectSubstance,
    selectAtom,
    selectBond,
  } = useAppContext();

  const [filter, setFilter] = useState<CatFilter>('all');
  const [queryInput, setQueryInput] = useState('');
  const [showOrbitals, setShowOrbitals] = useState(true);
  const [showDipole, setShowDipole] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [showUnitCell, setShowUnitCell] = useState(true);
  const [supercellSize, setSupercellSize] = useState<1 | 2>(1);
  const [resetSignal, setResetSignal] = useState(0);

  const filteredCatalog = useMemo(() => {
    const q = queryInput.trim().toLowerCase();
    return SUBSTANCE_CATALOG.filter((c) => {
      if (filter !== 'all' && c.category !== filter) return false;
      if (!q) return true;
      return (
        c.labelZh.toLowerCase().includes(q) ||
        c.notation.toLowerCase().includes(q) ||
        (c.crystalKey && c.crystalKey.toLowerCase().includes(q))
      );
    });
  }, [filter, queryInput]);

  const trimmedQuery = queryInput.trim();
  const hasExactCatalogMatch = useMemo(() => {
    if (!trimmedQuery) return true;
    const low = trimmedQuery.toLowerCase();
    return SUBSTANCE_CATALOG.some(
      (c) => c.notation.toLowerCase() === low || (c.crystalKey && c.crystalKey.toLowerCase() === low)
    );
  }, [trimmedQuery]);

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmedQuery) return;
    selectSubstance(trimmedQuery, false);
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
      {/* Left Substance Filter & Custom Builder */}
      <LiquidGlassCard className="left-drawer">
        <form onSubmit={handleCustomSubmit} style={{ position: 'relative', display: 'flex', gap: 5 }}>
          <input
            type="text"
            className="glass-input"
            style={{ paddingRight: queryInput ? 24 : 10, paddingTop: 6, paddingBottom: 6, fontSize: 12.5 }}
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder="筛选或输入分子式 / SMILES"
            aria-label="筛选物质列表或输入任意化学式/SMILES"
          />
          {queryInput && (
            <button
              type="button"
              onClick={() => setQueryInput('')}
              aria-label="清空"
              style={{
                position: 'absolute',
                right: 7,
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                color: 'var(--ink-muted)',
                cursor: 'pointer',
                padding: 2,
                display: 'flex',
              }}
            >
              <X size={12} />
            </button>
          )}
        </form>

        <SegmentedControl
          options={FILTER_OPTS}
          value={filter}
          onChange={setFilter}
          className="segmented-control--full"
        />

        <div className="left-drawer__list">
          {trimmedQuery && !hasExactCatalogMatch && (
            <button
              type="button"
              className="catalog-item catalog-item--active"
              onClick={() => selectSubstance(trimmedQuery, false)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Plus size={13} />
                构建
              </span>
              <FormulaText formula={trimmedQuery} className="mono" />
            </button>
          )}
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
                <span className="mono" style={{ fontSize: 11.5, opacity: 0.78 }}>
                  <FormulaText formula={catalogFormulaDisplay(entry)} />
                </span>
              </button>
            );
          })}
          {filteredCatalog.length === 0 && !trimmedQuery && (
            <div style={{ fontSize: 12, color: 'var(--ink-muted)', padding: '12px 6px', textAlign: 'center' }}>
              无匹配项
            </div>
          )}
        </div>
      </LiquidGlassCard>

      {/* Main 3D Molecular & Crystal Viewport */}
      <LiquidGlassCard className="stage-canvas-wrap">
        <Molecule3DCanvas
          graph={selectedSubstance}
          resolvedTheme={resolvedTheme}
          resetSignal={resetSignal}
          selectedAtomId={selectedAtomId}
          selectedBondId={selectedBondId}
          showOrbitals={showOrbitals}
          showDipole={showDipole}
          showLabels={showLabels}
          showUnitCell={showUnitCell}
          onSelectAtom={selectAtom}
          onSelectBond={selectBond}
        />

        {/* Top-Left VSEPR / Crystal Overlay */}
        <div className="stage-hud-top">
          <LiquidGlassCard variant="elevated" style={{ padding: '9px 13px', borderRadius: 'var(--radius-md)', maxWidth: 340 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
              <span style={{ fontSize: 15.5, fontWeight: 700 }}>
                <FormulaText formula={selectedSubstance.displayFormula || selectedSubstance.formula} />
              </span>
              <span className="pill-tag pill-tag--accent mono">{selectedSubstance.vseprNotation}</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
              {selectedSubstance.geometryNameZh}
            </div>
            {selectedSubstance.delocalizedSystems.length > 0 && (
              <div style={{ fontSize: 11, color: 'var(--accent)', marginTop: 3 }} className="mono">
                离域 π 键：{selectedSubstance.delocalizedSystems.join(', ')}
              </div>
            )}

            {selectedSubstance.crystalSpec && (
              <div style={{ marginTop: 7, paddingTop: 7, borderTop: '0.5px solid var(--hairline)' }}>
                <div style={{ fontSize: 11, fontWeight: 650, color: 'var(--accent)', marginBottom: 4 }}>
                  均摊法
                </div>
                {selectedSubstance.crystalSpec.unitCellContributions.map((uc, idx) => (
                  <div key={idx} style={{ fontSize: 11, color: 'var(--ink-secondary)', marginBottom: 2 }} className="tabular">
                    <span className="mono" style={{ fontWeight: 650 }}>{uc.element}</span>：{uc.positionTypeZh} = <span className="mono">{uc.shareFraction} = {uc.netAtoms}</span>
                  </div>
                ))}
              </div>
            )}
          </LiquidGlassCard>
        </div>

        {/* Bottom Centered Floating Toolbar */}
        <LiquidGlassCard variant="elevated" className="stage-toolbar-bottom">
          {!selectedSubstance.crystalSpec ? (
            <>
              <button
                type="button"
                className={`glass-btn ${showOrbitals ? 'glass-btn--active' : ''}`}
                style={{ padding: '5px 9px', fontSize: 11.5 }}
                onClick={() => setShowOrbitals((v) => !v)}
              >
                <Eye size={13} />
                <span>轨道云</span>
              </button>
              <button
                type="button"
                className={`glass-btn ${showDipole ? 'glass-btn--active' : ''}`}
                style={{ padding: '5px 9px', fontSize: 11.5 }}
                onClick={() => setShowDipole((v) => !v)}
              >
                <Compass size={13} />
                <span>偶极矩</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className={`glass-btn ${supercellSize === 1 ? 'glass-btn--active' : ''}`}
                style={{ padding: '5px 8px', fontSize: 11.5 }}
                onClick={() => handleToggleSupercell(1)}
              >
                <span className="mono">1×1×1</span>
              </button>
              <button
                type="button"
                className={`glass-btn ${supercellSize === 2 ? 'glass-btn--active' : ''}`}
                style={{ padding: '5px 8px', fontSize: 11.5 }}
                onClick={() => handleToggleSupercell(2)}
              >
                <span className="mono">2×2×2</span>
              </button>
              <button
                type="button"
                className={`glass-btn ${showUnitCell ? 'glass-btn--active' : ''}`}
                style={{ padding: '5px 9px', fontSize: 11.5 }}
                onClick={() => setShowUnitCell((v) => !v)}
              >
                <Box size={13} />
                <span>晶胞框</span>
              </button>
            </>
          )}

          <button
            type="button"
            className={`glass-btn ${showLabels ? 'glass-btn--active' : ''}`}
            style={{ padding: '5px 9px', fontSize: 11.5 }}
            onClick={() => setShowLabels((v) => !v)}
          >
            <Tag size={13} />
            <span>标签</span>
          </button>

          <button
            type="button"
            className="glass-btn"
            style={{ padding: '5px 9px', fontSize: 11.5 }}
            onClick={() => setResetSignal((s) => s + 1)}
            title="重置视角（双击画布也可重置）"
          >
            <RotateCcw size={13} />
            <span>重置视角</span>
          </button>
        </LiquidGlassCard>
      </LiquidGlassCard>
    </div>
  );
};
