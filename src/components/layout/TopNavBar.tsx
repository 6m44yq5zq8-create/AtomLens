import React, { useState } from 'react';
import { Atom, GitBranch, FlaskConical, PlayCircle, Search, Sun, Moon } from 'lucide-react';
import { LiquidGlassCard } from '../ui/LiquidGlassCard';
import { SegmentedControl, type SegmentedOption } from '../ui/SegmentedControl';
import { useAppContext, type WorkspaceTab } from '../../context/AppContext';

const TAB_OPTIONS: SegmentedOption<WorkspaceTab>[] = [
  { value: 'structure', label: '微粒结构与晶体', icon: <Atom size={14} /> },
  { value: 'animation', label: '反应成断键动画', icon: <PlayCircle size={14} /> },
  { value: 'deduction', label: '动态反应推演与图谱', icon: <GitBranch size={14} /> },
  { value: 'lab', label: '虚拟化学实验台', icon: <FlaskConical size={14} /> },
];

export const TopNavBar: React.FC = () => {
  const { activeTab, setActiveTab, theme, toggleTheme, selectSubstance } = useAppContext();
  const [query, setQuery] = useState('');

  const handleQuickInspect = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    selectSubstance(query.trim(), false);
  };

  return (
    <LiquidGlassCard variant="elevated" className="top-nav">
      <div className="brand-lockup">
        <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
          <polygon
            points="14,2.5 24,8.2 24,19.8 14,25.5 4,19.8 4,8.2"
            stroke="var(--accent)"
            strokeWidth="1.6"
            fill="var(--accent-tint)"
          />
          <circle cx="14" cy="14" r="5" stroke="var(--accent)" strokeWidth="1.4" />
          <circle cx="14" cy="14" r="1.8" fill="var(--accent)" />
        </svg>
        <div>
          <h1 className="brand-title">AtomLens</h1>
          <div className="brand-subtitle">计算化学与高中仿真工作台</div>
        </div>
      </div>

      <SegmentedControl options={TAB_OPTIONS} value={activeTab} onChange={setActiveTab} />

      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <form onSubmit={handleQuickInspect} className="top-nav__search">
          <input
            type="text"
            className="glass-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="输入分子式/SMILES 如 CH3COOH"
            aria-label="快速检视化学式或SMILES"
          />
          <button type="submit" className="glass-btn" title="同步到右侧详情面板">
            <Search size={13} />
          </button>
        </form>

        <button
          type="button"
          className="glass-btn"
          onClick={toggleTheme}
          title={theme === 'light' ? '切换至深岩灰精密模式' : '切换至实验室浅雾白模式'}
          aria-label="切换主题模式"
        >
          {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
        </button>
      </div>
    </LiquidGlassCard>
  );
};
