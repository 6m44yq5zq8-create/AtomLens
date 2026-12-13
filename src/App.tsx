import React, { useEffect } from 'react';
import { AppProvider, useAppContext } from './context/AppContext';
import { TopNavBar } from './components/layout/TopNavBar';
import { CoreInspector } from './components/inspector/CoreInspector';
import { UpdateModal } from './components/updater/UpdateModal';
import { StructureStudioView } from './modules/StructureStudioView';
import { BondAnimationView } from './modules/BondAnimationView';
import { ReactionDeductionView } from './modules/ReactionDeductionView';
import { VirtualLabView } from './modules/VirtualLabView';

const WorkspaceShell: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    inspectorOpen,
    setInspectorOpen,
    toggleInspector,
    selectAtom,
    selectBond,
  } = useAppContext();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '1') setActiveTab('structure');
      else if (e.key === '2') setActiveTab('animation');
      else if (e.key === '3') setActiveTab('deduction');
      else if (e.key === '4') setActiveTab('lab');
      else if (e.key === 'i' || e.key === 'I') toggleInspector();
      else if (e.key === 'Escape') {
        selectAtom(null);
        selectBond(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setActiveTab, toggleInspector, selectAtom, selectBond]);

  return (
    <div className="app-shell">
      <TopNavBar />
      <main className="workspace-grid">
        <div className="workspace-main">
          {activeTab === 'structure' && <StructureStudioView />}
          {activeTab === 'animation' && <BondAnimationView />}
          {activeTab === 'deduction' && <ReactionDeductionView />}
          {activeTab === 'lab' && <VirtualLabView />}
        </div>
        {inspectorOpen && (
          <>
            <div className="inspector-drawer-backdrop" onClick={() => setInspectorOpen(false)} />
            <CoreInspector />
          </>
        )}
      </main>
      <UpdateModal />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <AppProvider>
      <WorkspaceShell />
    </AppProvider>
  );
};

export default App;
