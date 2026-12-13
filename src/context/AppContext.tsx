import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import type { MolecularGraph } from '../engine/graph/types';
import type { ReactionResult } from '../engine/reactions/types';
import { parseSubstance } from '../engine/graph/parser';
import { solveReaction } from '../engine/reactions/reactionSolver';
import {
  checkGitHubReleaseWeb,
  detectBrowserRuntime,
  type DownloadProgress,
  type RuntimePlatform,
  type UpdateCheckResult,
} from '../engine/updater/githubUpdater';

export type WorkspaceTab = 'structure' | 'animation' | 'deduction' | 'lab';
export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'atomlens.theme';
const AUTO_UPDATE_STORAGE_KEY = 'atomlens.autoCheckUpdate';

function readStoredThemePreference(): ThemePreference {
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (val === 'system' || val === 'light' || val === 'dark') return val;
  } catch {
    // Ignore storage access errors
  }
  return 'system';
}

function readStoredAutoUpdate(): boolean {
  try {
    const val = window.localStorage.getItem(AUTO_UPDATE_STORAGE_KEY);
    if (val === 'false') return false;
  } catch {
    // Ignore storage errors
  }
  return true;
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

  // Updater & Runtime state
  appVersion: string;
  runtimePlatform: RuntimePlatform;
  runtimeArch: string;
  isDesktopApp: boolean;
  updateModalOpen: boolean;
  setUpdateModalOpen: (open: boolean) => void;
  autoCheckUpdate: boolean;
  setAutoCheckUpdate: (enabled: boolean) => void;
  updateResult: UpdateCheckResult | null;
  checkingUpdate: boolean;
  downloadProgress: DownloadProgress | null;
  downloadedFile: { filePath: string; fileName: string } | null;
  downloadError: string | null;
  checkForUpdates: () => Promise<void>;
  startDownloadUpdate: () => Promise<void>;
  installOrOpenDownloadedUpdate: () => Promise<void>;
  revealDownloadedUpdate: () => Promise<void>;
  openReleasePage: (url: string) => void;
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

  // Runtime & Updater state
  const isDesktopApp = typeof window !== 'undefined' && Boolean(window.atomlensDesktop?.isElectron);
  const initialRuntime = detectBrowserRuntime();
  const [appVersion, setAppVersion] = useState<string>(() =>
    typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0'
  );
  const [runtimePlatform, setRuntimePlatform] = useState<RuntimePlatform>(initialRuntime.platform);
  const [runtimeArch, setRuntimeArch] = useState<string>(initialRuntime.arch);

  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [autoCheckUpdate, setAutoCheckUpdateState] = useState<boolean>(readStoredAutoUpdate);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [downloadedFile, setDownloadedFile] = useState<{ filePath: string; fileName: string } | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const autoCheckedRef = useRef(false);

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

  // Desktop platform class (for macOS traffic-light clearance) + runtime info + progress subscription
  useEffect(() => {
    const bridge = window.atomlensDesktop;
    if (!bridge?.isElectron) return;
    if (bridge.platform === 'darwin') {
      document.documentElement.classList.add('platform-darwin');
    }
    bridge.getRuntimeInfo().then((info) => {
      setAppVersion(info.appVersion);
      setRuntimePlatform(info.platform);
      setRuntimeArch(info.arch);
    }).catch(() => {});

    const unsubProgress = bridge.onUpdateProgress((p) => {
      setDownloadProgress(p);
    });
    const unsubOpen = bridge.onOpenUpdateDialog(() => {
      setUpdateModalOpen(true);
    });
    return () => {
      unsubProgress();
      unsubOpen();
      document.documentElement.classList.remove('platform-darwin');
    };
  }, []);

  const setThemePreference = useCallback((pref: ThemePreference) => {
    setThemePreferenceState(pref);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, pref);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const setAutoCheckUpdate = useCallback((enabled: boolean) => {
    setAutoCheckUpdateState(enabled);
    try {
      window.localStorage.setItem(AUTO_UPDATE_STORAGE_KEY, String(enabled));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const checkForUpdates = useCallback(async () => {
    setCheckingUpdate(true);
    setDownloadError(null);
    try {
      const bridge = window.atomlensDesktop;
      const result = bridge?.isElectron
        ? await bridge.checkForUpdates()
        : await checkGitHubReleaseWeb(appVersion);
      setUpdateResult(result);
    } catch (err) {
      setUpdateResult({
        status: 'error',
        currentVersion: appVersion,
        platform: runtimePlatform,
        arch: runtimeArch,
        hasUpdate: false,
        errorMessage: err instanceof Error ? err.message : '检查更新失败',
      });
    } finally {
      setCheckingUpdate(false);
    }
  }, [appVersion, runtimePlatform, runtimeArch]);

  // Silent startup check in packaged desktop app (or web) when enabled
  useEffect(() => {
    if (!autoCheckUpdate || autoCheckedRef.current) return;
    // Skip automated silent network fetch on localhost dev/test unless in packaged Electron or explicit action
    if (!isDesktopApp) return;
    autoCheckedRef.current = true;
    const timer = window.setTimeout(() => {
      checkForUpdates();
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [autoCheckUpdate, isDesktopApp, checkForUpdates]);

  const openReleasePage = useCallback((url: string) => {
    const bridge = window.atomlensDesktop;
    if (bridge?.isElectron) {
      bridge.openExternal(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }, []);

  const startDownloadUpdate = useCallback(async () => {
    const asset = updateResult?.matchedAsset;
    if (!asset) return;
    const bridge = window.atomlensDesktop;
    if (!bridge?.isElectron) {
      openReleasePage(asset.downloadUrl);
      return;
    }
    setDownloadError(null);
    setDownloadedFile(null);
    setDownloadProgress({ fileName: asset.name, receivedBytes: 0, totalBytes: asset.size, percent: 0 });
    try {
      const res = await bridge.downloadUpdate(asset.downloadUrl, asset.name);
      setDownloadedFile(res);
      setDownloadProgress(null);
    } catch (err) {
      setDownloadProgress(null);
      setDownloadError(err instanceof Error ? err.message : '下载失败');
    }
  }, [updateResult, openReleasePage]);

  const installOrOpenDownloadedUpdate = useCallback(async () => {
    if (!downloadedFile || !window.atomlensDesktop?.isElectron) return;
    try {
      await window.atomlensDesktop.installOrOpenUpdate(downloadedFile.filePath);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : '无法打开安装程序');
    }
  }, [downloadedFile]);

  const revealDownloadedUpdate = useCallback(async () => {
    if (!downloadedFile || !window.atomlensDesktop?.isElectron) return;
    await window.atomlensDesktop.revealInFolder(downloadedFile.filePath);
  }, [downloadedFile]);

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
        appVersion,
        runtimePlatform,
        runtimeArch,
        isDesktopApp,
        updateModalOpen,
        setUpdateModalOpen,
        autoCheckUpdate,
        setAutoCheckUpdate,
        updateResult,
        checkingUpdate,
        downloadProgress,
        downloadedFile,
        downloadError,
        checkForUpdates,
        startDownloadUpdate,
        installOrOpenDownloadedUpdate,
        revealDownloadedUpdate,
        openReleasePage,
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
