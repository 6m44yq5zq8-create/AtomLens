const { app, net, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const GITHUB_OWNER = '6m44yq5zq8-create';
const GITHUB_REPO = 'AtomLens';
const RELEASES_API_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
const RELEASES_PAGE_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;

function normalizeVersion(raw) {
  return String(raw || '').trim().replace(/^v/i, '');
}

function compareSemver(aRaw, bRaw) {
  const aNorm = normalizeVersion(aRaw);
  const bNorm = normalizeVersion(bRaw);
  const aParts = aNorm.split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const bParts = bNorm.split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(aParts.length, bParts.length, 3);
  for (let i = 0; i < len; i++) {
    const av = aParts[i] ?? 0;
    const bv = bParts[i] ?? 0;
    if (av !== bv) return av > bv ? 1 : -1;
  }
  const aPre = aNorm.includes('-');
  const bPre = bNorm.includes('-');
  if (aPre && !bPre) return -1;
  if (!aPre && bPre) return 1;
  return 0;
}

function detectAssetPlatform(fileName) {
  const low = fileName.toLowerCase();
  if (low.endsWith('.blockmap') || low.endsWith('.yml') || low.endsWith('.yaml')) return 'other';
  if (low.endsWith('.exe') || low.endsWith('.msi')) return 'win32';
  if (low.endsWith('.dmg') || (low.endsWith('.zip') && (low.includes('mac') || low.includes('darwin')))) return 'darwin';
  if (low.endsWith('.appimage') || low.endsWith('.deb') || low.endsWith('.rpm') || (low.endsWith('.tar.gz') && low.includes('linux'))) {
    return 'linux';
  }
  return 'other';
}

function selectAssetForPlatform(assets, platform, arch) {
  const candidates = assets.filter((a) => a.platform === platform);
  if (candidates.length === 0) return undefined;

  const archKey = String(arch || 'x64').toLowerCase();
  const matchesArch = (name) => {
    const low = name.toLowerCase();
    if (archKey === 'arm64' || archKey === 'aarch64') return low.includes('arm64') || low.includes('aarch64');
    return low.includes('x64') || low.includes('x86_64') || low.includes('amd64');
  };

  if (platform === 'win32') {
    return (
      candidates.find((a) => a.name.toLowerCase().endsWith('.exe') && matchesArch(a.name)) ||
      candidates.find((a) => a.name.toLowerCase().endsWith('.exe')) ||
      candidates[0]
    );
  }

  if (platform === 'darwin') {
    return (
      candidates.find((a) => a.name.toLowerCase().endsWith('.dmg') && matchesArch(a.name)) ||
      candidates.find((a) => a.name.toLowerCase().endsWith('.dmg')) ||
      candidates.find((a) => matchesArch(a.name)) ||
      candidates[0]
    );
  }

  return (
    candidates.find((a) => a.name.toLowerCase().endsWith('.appimage') && matchesArch(a.name)) ||
    candidates.find((a) => a.name.toLowerCase().endsWith('.appimage')) ||
    candidates.find((a) => a.name.toLowerCase().endsWith('.deb') && matchesArch(a.name)) ||
    candidates.find((a) => a.name.toLowerCase().endsWith('.deb')) ||
    candidates[0]
  );
}

function isAllowedGitHubAssetUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return host === 'github.com' || host.endsWith('.githubusercontent.com');
  } catch {
    return false;
  }
}

async function checkForUpdates() {
  const currentVersion = normalizeVersion(app.getVersion());
  const platform = process.platform;
  const arch = process.arch;

  try {
    const res = await net.fetch(RELEASES_API_URL, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `AtomLens/${currentVersion}`,
      },
    });

    if (res.status === 404) {
      return {
        status: 'no_releases',
        currentVersion,
        platform,
        arch,
        hasUpdate: false,
      };
    }

    if (res.status === 403 || res.status === 429) {
      return {
        status: 'error',
        currentVersion,
        platform,
        arch,
        hasUpdate: false,
        errorMessage: 'GitHub API 请求频率受限，请稍后重试或直接访问 Releases 页面。',
      };
    }

    if (!res.ok) {
      return {
        status: 'error',
        currentVersion,
        platform,
        arch,
        hasUpdate: false,
        errorMessage: `检查失败（HTTP ${res.status}）`,
      };
    }

    const raw = await res.json();
    const tagName = raw.tag_name || '';
    const version = normalizeVersion(tagName);
    if (!version) {
      return {
        status: 'no_releases',
        currentVersion,
        platform,
        arch,
        hasUpdate: false,
      };
    }

    const assets = (raw.assets || [])
      .filter((a) => a && a.name && a.browser_download_url)
      .map((a) => ({
        name: a.name,
        size: Number(a.size || 0),
        downloadUrl: a.browser_download_url,
        platform: detectAssetPlatform(a.name),
      }))
      .filter((a) => a.platform !== 'other');

    const release = {
      tagName,
      version,
      name: raw.name || tagName,
      publishedAt: raw.published_at || '',
      htmlUrl: raw.html_url || RELEASES_PAGE_URL,
      notes: String(raw.body || '').trim(),
      assets,
    };

    const hasUpdate = compareSemver(version, currentVersion) > 0;
    const matchedAsset = selectAssetForPlatform(assets, platform, arch);

    return {
      status: hasUpdate ? 'update_available' : 'up_to_date',
      currentVersion,
      platform,
      arch,
      hasUpdate,
      release,
      matchedAsset,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    const friendly =
      !rawMsg || /failed to fetch|net::|network/i.test(rawMsg)
        ? '无法连接 GitHub，请检查网络或代理后重试。'
        : rawMsg;
    return {
      status: 'error',
      currentVersion,
      platform,
      arch,
      hasUpdate: false,
      errorMessage: friendly,
    };
  }
}

function registerUpdaterIpc(ipcMain, getMainWindow) {
  ipcMain.handle('updater:check', async () => {
    return checkForUpdates();
  });

  ipcMain.handle('updater:download', async (_event, { assetUrl, fileName }) => {
    if (!isAllowedGitHubAssetUrl(assetUrl)) {
      throw new Error('仅允许从 GitHub 官方发布源下载安装包');
    }
    const safeName = path.basename(String(fileName || 'AtomLens-Update'));
    const downloadsDir = app.getPath('downloads');
    const destPath = path.join(downloadsDir, safeName);
    const partPath = `${destPath}.part`;

    const res = await net.fetch(assetUrl, {
      headers: { 'User-Agent': `AtomLens/${app.getVersion()}` },
    });
    if (!res.ok || !res.body) {
      throw new Error(`下载失败（HTTP ${res.status}）`);
    }

    const totalBytes = parseInt(res.headers.get('content-length') || '0', 10) || 0;
    const reader = res.body.getReader();
    const outStream = fs.createWriteStream(partPath);
    let receivedBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          await new Promise((resolve, reject) => {
            outStream.write(Buffer.from(value), (err) => (err ? reject(err) : resolve()));
          });
          receivedBytes += value.byteLength;
          const win = getMainWindow();
          if (win && !win.isDestroyed()) {
            const percent = totalBytes > 0 ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100)) : 0;
            win.webContents.send('updater:progress', {
              fileName: safeName,
              receivedBytes,
              totalBytes,
              percent,
            });
          }
        }
      }
      await new Promise((resolve) => outStream.end(resolve));
      fs.renameSync(partPath, destPath);

      if (process.platform === 'linux' && safeName.toLowerCase().endsWith('.appimage')) {
        fs.chmodSync(destPath, 0o755);
      }
      return { filePath: destPath, fileName: safeName };
    } catch (err) {
      outStream.destroy();
      try {
        if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
      } catch {
        // Ignore cleanup failure
      }
      throw err;
    }
  });

  ipcMain.handle('updater:install', async (_event, filePath) => {
    const resolved = path.resolve(String(filePath || ''));
    const downloadsDir = path.resolve(app.getPath('downloads'));
    if (!resolved.startsWith(downloadsDir + path.sep) || !fs.existsSync(resolved)) {
      throw new Error('更新文件不存在或路径无效');
    }

    if (process.platform === 'win32' && resolved.toLowerCase().endsWith('.exe')) {
      const child = spawn(resolved, [], { detached: true, stdio: 'ignore' });
      child.unref();
      setTimeout(() => app.quit(), 350);
      return { launched: true, quitting: true };
    }

    const openErr = await shell.openPath(resolved);
    if (openErr) {
      throw new Error(openErr);
    }
    return { launched: true, quitting: false };
  });

  ipcMain.handle('updater:reveal', (_event, filePath) => {
    const resolved = path.resolve(String(filePath || ''));
    if (fs.existsSync(resolved)) {
      shell.showItemInFolder(resolved);
      return true;
    }
    return false;
  });
}

module.exports = { registerUpdaterIpc };
