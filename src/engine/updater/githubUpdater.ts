export const GITHUB_OWNER = '6m44yq5zq8-create';
export const GITHUB_REPO = 'AtomLens';
export const GITHUB_RELEASES_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
export const GITHUB_RELEASES_PAGE = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;

export type RuntimePlatform = 'win32' | 'darwin' | 'linux' | 'web';

export interface ReleaseAsset {
  name: string;
  size: number;
  downloadUrl: string;
  platform: Exclude<RuntimePlatform, 'web'> | 'other';
}

export interface ReleaseInfo {
  tagName: string;
  version: string;
  name: string;
  publishedAt: string;
  htmlUrl: string;
  notes: string;
  assets: ReleaseAsset[];
}

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'update_available'
  | 'no_releases'
  | 'error';

export interface UpdateCheckResult {
  status: UpdateStatus;
  currentVersion: string;
  platform: RuntimePlatform;
  arch: string;
  hasUpdate: boolean;
  release?: ReleaseInfo;
  matchedAsset?: ReleaseAsset;
  errorMessage?: string;
}

export interface DownloadProgress {
  fileName: string;
  receivedBytes: number;
  totalBytes: number;
  percent: number;
}

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^v/i, '');
}

/**
 * Compares two semver strings (returns >0 if a > b, <0 if a < b, 0 if equal).
 */
export function compareSemver(aRaw: string, bRaw: string): number {
  const aClean = normalizeVersion(aRaw).split('-')[0];
  const bClean = normalizeVersion(bRaw).split('-')[0];
  const aParts = aClean.split('.').map((n) => parseInt(n, 10) || 0);
  const bParts = bClean.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(aParts.length, bParts.length, 3);
  for (let i = 0; i < len; i++) {
    const av = aParts[i] ?? 0;
    const bv = bParts[i] ?? 0;
    if (av !== bv) return av > bv ? 1 : -1;
  }
  // Pre-release has lower precedence than release of same core version
  const aHasPre = normalizeVersion(aRaw).includes('-');
  const bHasPre = normalizeVersion(bRaw).includes('-');
  if (aHasPre && !bHasPre) return -1;
  if (!aHasPre && bHasPre) return 1;
  return 0;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function detectAssetPlatform(fileName: string): ReleaseAsset['platform'] {
  const low = fileName.toLowerCase();
  if (low.endsWith('.blockmap') || low.endsWith('.yml') || low.endsWith('.yaml')) return 'other';
  if (low.endsWith('.exe') || low.endsWith('.msi')) return 'win32';
  if (low.endsWith('.dmg') || (low.endsWith('.zip') && (low.includes('mac') || low.includes('darwin')))) return 'darwin';
  if (low.endsWith('.appimage') || low.endsWith('.deb') || low.endsWith('.rpm') || (low.endsWith('.tar.gz') && low.includes('linux'))) {
    return 'linux';
  }
  return 'other';
}

export function selectAssetForPlatform(
  assets: ReleaseAsset[],
  platform: RuntimePlatform,
  arch = 'x64'
): ReleaseAsset | undefined {
  if (platform === 'web') return undefined;
  const candidates = assets.filter((a) => a.platform === platform);
  if (candidates.length === 0) return undefined;

  const archKey = arch.toLowerCase();
  const matchesArch = (name: string) => {
    const low = name.toLowerCase();
    if (archKey === 'arm64' || archKey === 'aarch64') return low.includes('arm64') || low.includes('aarch64');
    return low.includes('x64') || low.includes('x86_64') || low.includes('amd64');
  };

  if (platform === 'win32') {
    return (
      candidates.find((a) => a.name.toLowerCase().endsWith('.exe') && matchesArch(a.name)) ??
      candidates.find((a) => a.name.toLowerCase().endsWith('.exe')) ??
      candidates[0]
    );
  }

  if (platform === 'darwin') {
    return (
      candidates.find((a) => a.name.toLowerCase().endsWith('.dmg') && matchesArch(a.name)) ??
      candidates.find((a) => a.name.toLowerCase().endsWith('.dmg')) ??
      candidates.find((a) => matchesArch(a.name)) ??
      candidates[0]
    );
  }

  // Linux: prefer AppImage then deb matching arch
  return (
    candidates.find((a) => a.name.toLowerCase().endsWith('.appimage') && matchesArch(a.name)) ??
    candidates.find((a) => a.name.toLowerCase().endsWith('.appimage')) ??
    candidates.find((a) => a.name.toLowerCase().endsWith('.deb') && matchesArch(a.name)) ??
    candidates.find((a) => a.name.toLowerCase().endsWith('.deb')) ??
    candidates[0]
  );
}

export interface RawGitHubRelease {
  tag_name?: string;
  name?: string;
  body?: string;
  published_at?: string;
  html_url?: string;
  assets?: Array<{
    name?: string;
    size?: number;
    browser_download_url?: string;
  }>;
}

export function parseGitHubReleasePayload(
  raw: RawGitHubRelease,
  currentVersion: string,
  platform: RuntimePlatform,
  arch: string
): UpdateCheckResult {
  const tagName = raw.tag_name ?? '';
  const version = normalizeVersion(tagName);
  if (!version) {
    return {
      status: 'no_releases',
      currentVersion: normalizeVersion(currentVersion),
      platform,
      arch,
      hasUpdate: false,
    };
  }

  const assets: ReleaseAsset[] = (raw.assets ?? [])
    .filter((a) => Boolean(a.name && a.browser_download_url))
    .map((a) => {
      const name = a.name!;
      return {
        name,
        size: Number(a.size ?? 0),
        downloadUrl: a.browser_download_url!,
        platform: detectAssetPlatform(name),
      };
    })
    .filter((a) => a.platform !== 'other');

  const release: ReleaseInfo = {
    tagName,
    version,
    name: raw.name || tagName,
    publishedAt: raw.published_at || '',
    htmlUrl: raw.html_url || GITHUB_RELEASES_PAGE,
    notes: (raw.body || '').trim(),
    assets,
  };

  const hasUpdate = compareSemver(version, currentVersion) > 0;
  const browserPrefPlatform: RuntimePlatform =
    platform === 'web' ? detectBrowserRuntime().platform : platform;
  const matchedAsset = selectAssetForPlatform(assets, browserPrefPlatform, arch);

  return {
    status: hasUpdate ? 'update_available' : 'up_to_date',
    currentVersion: normalizeVersion(currentVersion),
    platform,
    arch,
    hasUpdate,
    release,
    matchedAsset,
  };
}

export function detectBrowserRuntime(): { platform: RuntimePlatform; arch: string } {
  if (typeof window !== 'undefined' && window.atomlensDesktop?.isElectron) {
    return {
      platform: window.atomlensDesktop.platform,
      arch: window.atomlensDesktop.arch,
    };
  }
  if (typeof navigator === 'undefined') {
    return { platform: 'web', arch: 'x64' };
  }
  const ua = `${navigator.userAgent} ${navigator.platform}`.toLowerCase();
  const arch = ua.includes('arm64') || ua.includes('aarch64') ? 'arm64' : 'x64';
  if (ua.includes('win')) return { platform: 'win32', arch };
  if (ua.includes('mac') || ua.includes('darwin')) return { platform: 'darwin', arch };
  if (ua.includes('linux') || ua.includes('x11')) return { platform: 'linux', arch };
  return { platform: 'web', arch };
}

export function formatPlatformLabel(platform: RuntimePlatform, arch: string): string {
  const osLabel =
    platform === 'win32'
      ? 'Windows'
      : platform === 'darwin'
      ? 'macOS'
      : platform === 'linux'
      ? 'Linux'
      : 'Web';
  return `${osLabel} (${arch})`;
}

export async function checkGitHubReleaseWeb(currentVersion: string): Promise<UpdateCheckResult> {
  const { platform, arch } = detectBrowserRuntime();
  try {
    const res = await fetch(GITHUB_RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (res.status === 404) {
      return {
        status: 'no_releases',
        currentVersion: normalizeVersion(currentVersion),
        platform: 'web',
        arch,
        hasUpdate: false,
      };
    }
    if (res.status === 403 || res.status === 429) {
      return {
        status: 'error',
        currentVersion: normalizeVersion(currentVersion),
        platform: 'web',
        arch,
        hasUpdate: false,
        errorMessage: 'GitHub API 请求频率受限，请稍后重试或直接访问 Releases 页面。',
      };
    }
    if (!res.ok) {
      return {
        status: 'error',
        currentVersion: normalizeVersion(currentVersion),
        platform: 'web',
        arch,
        hasUpdate: false,
        errorMessage: `检查失败（HTTP ${res.status}）`,
      };
    }
    const json = (await res.json()) as RawGitHubRelease;
    const parsed = parseGitHubReleasePayload(json, currentVersion, 'web', arch);
    // Keep matchedAsset inferred from browser OS for convenient direct download
    const matched = selectAssetForPlatform(parsed.release?.assets ?? [], platform, arch);
    return { ...parsed, matchedAsset: matched };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    const friendly =
      !rawMsg || /failed to fetch|network/i.test(rawMsg)
        ? '无法连接 GitHub，请检查网络或代理后重试。'
        : rawMsg;
    return {
      status: 'error',
      currentVersion: normalizeVersion(currentVersion),
      platform: 'web',
      arch,
      hasUpdate: false,
      errorMessage: friendly,
    };
  }
}
