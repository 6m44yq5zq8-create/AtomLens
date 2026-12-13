import React, { useState } from 'react';
import { Atom, GitBranch, FlaskConical, PlayCircle, Search, Sun, Monitor, Moon, PanelRight, Download, X } from 'lucide-react';
import { LiquidGlassCard } from '../ui/LiquidGlassCard';
import { SegmentedControl, type SegmentedOption } from '../ui/SegmentedControl';
import { useAppContext, type ThemePreference, type WorkspaceTab } from '../../context/AppContext';

const TAB_OPTIONS: SegmentedOption<WorkspaceTab>[] = [
  { value: 'structure', label: '结构', icon: <Atom size={14} /> },
  { value: 'animation', label: '反应动画', icon: <PlayCircle size={14} /> },
  { value: 'deduction', label: '反应推演', icon: <GitBranch size={14} /> },
  { value: 'lab', label: '实验台', icon: <FlaskConical size={14} /> },
];

const THEME_OPTIONS: SegmentedOption<ThemePreference>[] = [
  { value: 'light', label: '', icon: <Sun size={13} /> },
  { value: 'system', label: '', icon: <Monitor size={13} /> },
  { value: 'dark', label: '', icon: <Moon size={13} /> },
];

export const TopNavBar: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    themePreference,
    setThemePreference,
    inspectorOpen,
    toggleInspector,
    selectSubstance,
    appVersion,
    updateResult,
    setUpdateModalOpen,
  } = useAppContext();
  const [query, setQuery] = useState('');

  const handleQuickInspect = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    selectSubstance(query.trim(), false);
  };

  return (
    <LiquidGlassCard variant="elevated" className="top-nav">
      <div className="brand-lockup">
        <svg width="24" height="24" viewBox="0 0 28 28" fill="none" aria-hidden="true">
          <polygon
            points="14,2.5 24,8.2 24,19.8 14,25.5 4,19.8 4,8.2"
            stroke="var(--accent)"
            strokeWidth="1.7"
            fill="var(--accent-tint)"
          />
          <circle cx="14" cy="14" r="5" stroke="var(--accent)" strokeWidth="1.4" />
          <circle cx="14" cy="14" r="1.9" fill="var(--accent)" />
        </svg>
        <h1 className="brand-title">AtomLens</h1>
      </div>

      <SegmentedControl options={TAB_OPTIONS} value={activeTab} onChange={setActiveTab} />

      <div className="top-nav__actions">
        <form onSubmit={handleQuickInspect} className="top-nav__search">
          <input
            type="text"
            className="glass-input"
            style={{ paddingRight: query ? 26 : 10, paddingTop: 5, paddingBottom: 5, fontSize: 12.5 }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="分子式 / SMILES..."
            aria-label="检视化学式或 SMILES"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="清空"
              style={{
                position: 'absolute',
                right: 34,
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
          <button type="submit" className="glass-btn" style={{ padding: '5px 8px' }} title="检视物质">
            <Search size={13} />
          </button>
        </form>

        <div title="主题：浅色 / 跟随系统 / 深色" aria-label="主题切换">
          <SegmentedControl
            options={THEME_OPTIONS}
            value={themePreference}
            onChange={setThemePreference}
            className="segmented-control--compact"
          />
        </div>

        <button
          type="button"
          className="glass-btn"
          style={{ position: 'relative', padding: '5px 8px' }}
          onClick={() => setUpdateModalOpen(true)}
          title={`检查更新 (v${appVersion})`}
          aria-label="检查更新"
        >
          <Download size={14} />
          {updateResult?.hasUpdate && <span className="top-nav__dot" aria-hidden="true" />}
        </button>

        <button
          type="button"
          className={`glass-btn ${inspectorOpen ? 'glass-btn--active' : ''}`}
          style={{ padding: '5px 8px' }}
          onClick={toggleInspector}
          title={inspectorOpen ? '收起详情面板 (I)' : '展开详情面板 (I)'}
          aria-label="切换详情面板"
        >
          <PanelRight size={14} />
        </button>
      </div>
    </LiquidGlassCard>
  );
};
