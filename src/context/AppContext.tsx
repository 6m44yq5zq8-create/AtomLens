import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import type { MolecularGraph } from '../engine/graph/types';
import type { ReactionResult } from '../engine/reactions/types';
import { parseSubstance } from '../engine/graph/parser';
import { solveReaction } from '../engine/reactions/reactionSolver';

export type WorkspaceTab = 'structure' | 'animation' | 'deduction' | 'lab';
export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'atomlens.theme';

function readStoredThemePreference(): ThemePreference {
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (val === 'system' || val === 'light' || val === 'dark') return val;
  } catch {
    // Ignore storage access errors
  }
  return 'system';
}

function getSystemDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

interface AppContextValue {
  activeTab: WorkspaceTab;
  setActiveTab: (tab: WorkspaceTab) => void;
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setThemePreference: (pref: ThemePreference) => void;

  inspectorOpen: boolean;
  setInspectorOpen: (open: boolean) => void;
  toggleInspector: () => void;

  // Global Core Inspector synchronized state
  selectedSubstance: MolecularGraph;
  selectedAtomId: string | null;
  selectedBondId: string | null;
  selectSubstance: (formulaOrGraph: string | MolecularGraph, switchToStructure?: boolean) => void;
  selectAtom: (atomId: string | null) => void;
  selectBond: (bondId: string | null) => void;

  // Reaction shared between Module 3 (Deduction) and Module 2 (3D Bond Animation)
  activeReaction: ReactionResult;
  setActiveReaction: (rxn: ReactionResult) => void;
  launchReactionAnimation: (rxn: ReactionResult) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('structure');
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>(readStoredThemePreference);
  const [systemIsDark, setSystemIsDark] = useState<boolean>(getSystemDark);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1040 : true
  );

  const [selectedSubstance, setSelectedSubstance] = useState<MolecularGraph>(() => parseSubstance('H2O'));
  const [selectedAtomId, setSelectedAtomId] = useState<string | null>(null);
  const [selectedBondId, setSelectedBondId] = useState<string | null>(null);
  const [activeReaction, setActiveReaction] = useState<ReactionResult>(() =>
    solveReaction(['CH3COOH', 'CH3CH2OH'], { temperature: 'heat', catalyst: 'H2SO4_conc' })
  );

  const resolvedTheme: ResolvedTheme =
    themePreference === 'system' ? (systemIsDark ? 'dark' : 'light') : themePreference;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemIsDark(e.matches);
    setSystemIsDark(mq.matches);
    if (mq.addEventListener) {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolvedTheme);
    document.documentElement.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);

  const setThemePreference = useCallback((pref: ThemePreference) => {
    setThemePreferenceState(pref);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, pref);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const toggleInspector = useCallback(() => {
    setInspectorOpen((v) => !v);
  }, []);

  const selectSubstance = useCallback((formulaOrGraph: string | MolecularGraph, switchToStructure = false) => {
    const graph = typeof formulaOrGraph === 'string' ? parseSubstance(formulaOrGraph) : formulaOrGraph;
    setSelectedSubstance(graph);
    setSelectedAtomId(null);
    setSelectedBondId(null);
    if (switchToStructure) setActiveTab('structure');
  }, []);

  const selectAtom = useCallback((atomId: string | null) => {
    setSelectedAtomId(atomId);
    if (atomId) setSelectedBondId(null);
  }, []);

  const selectBond = useCallback((bondId: string | null) => {
    setSelectedBondId(bondId);
    if (bondId) setSelectedAtomId(null);
  }, []);

  const launchReactionAnimation = useCallback((rxn: ReactionResult) => {
    setActiveReaction(rxn);
    setActiveTab('animation');
  }, []);

  return (
    <AppContext.Provider
      value={{
        activeTab,
        setActiveTab,
        themePreference,
        resolvedTheme,
        setThemePreference,
        inspectorOpen,
        setInspectorOpen,
        toggleInspector,
        selectedSubstance,
        selectedAtomId,
        selectedBondId,
        selectSubstance,
        selectAtom,
        selectBond,
        activeReaction,
        setActiveReaction,
        launchReactionAnimation,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppContext must be used inside AppProvider');
  return ctx;
}
