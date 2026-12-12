import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import type { MolecularGraph } from '../engine/graph/types';
import type { ReactionResult } from '../engine/reactions/types';
import { parseSubstance } from '../engine/graph/parser';
import { solveReaction } from '../engine/reactions/reactionSolver';

export type WorkspaceTab = 'structure' | 'animation' | 'deduction' | 'lab';
export type ThemeMode = 'light' | 'dark';

interface AppContextValue {
  activeTab: WorkspaceTab;
  setActiveTab: (tab: WorkspaceTab) => void;
  theme: ThemeMode;
  toggleTheme: () => void;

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
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [selectedSubstance, setSelectedSubstance] = useState<MolecularGraph>(() => parseSubstance('H2O'));
  const [selectedAtomId, setSelectedAtomId] = useState<string | null>(null);
  const [selectedBondId, setSelectedBondId] = useState<string | null>(null);
  const [activeReaction, setActiveReaction] = useState<ReactionResult>(() =>
    solveReaction(['CH3COOH', 'CH3CH2OH'], { temperature: 'heat', catalyst: 'H2SO4_conc' })
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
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
        theme,
        toggleTheme,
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
