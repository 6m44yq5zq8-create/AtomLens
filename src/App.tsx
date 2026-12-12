import React from 'react';
import { AppProvider, useAppContext } from './context/AppContext';
import { TopNavBar } from './components/layout/TopNavBar';
import { CoreInspector } from './components/inspector/CoreInspector';
import { StructureStudioView } from './modules/StructureStudioView';
import { BondAnimationView } from './modules/BondAnimationView';
import { ReactionDeductionView } from './modules/ReactionDeductionView';
import { VirtualLabView } from './modules/VirtualLabView';

const WorkspaceShell: React.FC = () => {
  const { activeTab } = useAppContext();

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
        <CoreInspector />
      </main>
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
