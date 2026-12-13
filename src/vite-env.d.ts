/// <reference types="vite/client" />

import type { DownloadProgress, RuntimePlatform, UpdateCheckResult } from './engine/updater/githubUpdater';

declare global {
  const __APP_VERSION__: string;

  interface AtomLensDesktopBridge {
    isElectron: boolean;
    platform: Exclude<RuntimePlatform, 'web'>;
    arch: string;
    getRuntimeInfo: () => Promise<{
      isElectron: boolean;
      platform: Exclude<RuntimePlatform, 'web'>;
      arch: string;
      appVersion: string;
    }>;
    checkForUpdates: () => Promise<UpdateCheckResult>;
    downloadUpdate: (assetUrl: string, fileName: string) => Promise<{ filePath: string; fileName: string }>;
    installOrOpenUpdate: (filePath: string) => Promise<{ launched: boolean; quitting: boolean }>;
    revealInFolder: (filePath: string) => Promise<boolean>;
    openExternal: (url: string) => Promise<void | boolean>;
    onUpdateProgress: (cb: (progress: DownloadProgress) => void) => () => void;
    onOpenUpdateDialog: (cb: () => void) => () => void;
  }

  interface Window {
    atomlensDesktop?: AtomLensDesktopBridge;
  }
}

export {};
