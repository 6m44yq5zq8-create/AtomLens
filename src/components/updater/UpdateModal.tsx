import React, { useEffect } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  RefreshCw,
  X,
} from 'lucide-react';
import { LiquidGlassCard } from '../ui/LiquidGlassCard';
import { useAppContext } from '../../context/AppContext';
import {
  formatBytes,
  formatPlatformLabel,
  GITHUB_RELEASES_PAGE,
} from '../../engine/updater/githubUpdater';

export const UpdateModal: React.FC = () => {
  const {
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
  } = useAppContext();

  // Trigger a check automatically when opening dialog for the first time
  useEffect(() => {
    if (updateModalOpen && !updateResult && !checkingUpdate) {
      checkForUpdates();
    }
  }, [updateModalOpen, updateResult, checkingUpdate, checkForUpdates]);

  useEffect(() => {
    if (!updateModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setUpdateModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [updateModalOpen, setUpdateModalOpen]);

  if (!updateModalOpen) return null;

  const release = updateResult?.release;
  const matched = updateResult?.matchedAsset;
  const releasePageUrl = release?.htmlUrl || GITHUB_RELEASES_PAGE;

  return (
    <div
      className="glass-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="软件更新"
      onClick={() => setUpdateModalOpen(false)}
    >
      <LiquidGlassCard
        variant="elevated"
        className="glass-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="glass-modal__header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 14, fontWeight: 650 }}>检查更新</span>
            <span className="pill-tag mono" style={{ fontSize: 11 }}>
              v{appVersion}
            </span>
          </div>
          <button
            type="button"
            className="glass-btn"
            style={{ padding: '4px 6px' }}
            onClick={() => setUpdateModalOpen(false)}
            aria-label="关闭"
          >
            <X size={13} />
          </button>
        </div>

        <div className="glass-modal__body">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--ink-secondary)' }}>
            <span>运行环境：{formatPlatformLabel(runtimePlatform, runtimeArch)}</span>
            <button
              type="button"
              className="glass-btn"
              style={{ padding: '4px 9px', fontSize: 11.5 }}
              disabled={checkingUpdate || Boolean(downloadProgress)}
              onClick={checkForUpdates}
            >
              <RefreshCw size={12} />
              <span>{checkingUpdate ? '检查中…' : '重新检查'}</span>
            </button>
          </div>

          {checkingUpdate && (
            <div className="inspector-tip-item" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <RefreshCw size={14} color="var(--accent)" />
              <span>正在从 GitHub 获取版本信息…</span>
            </div>
          )}

          {!checkingUpdate && updateResult?.status === 'no_releases' && (
            <div className="inspector-tip-item" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span>GitHub 仓库暂无已发布的 Release。</span>
              <button
                type="button"
                className="glass-btn"
                style={{ padding: '4px 8px', fontSize: 11.5 }}
                onClick={() => openReleasePage(GITHUB_RELEASES_PAGE)}
              >
                <ExternalLink size={12} />
                <span>Releases</span>
              </button>
            </div>
          )}

          {!checkingUpdate && updateResult?.status === 'up_to_date' && release && (
            <div className="inspector-tip-item" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderLeft: '2px solid var(--status-ok)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <CheckCircle2 size={14} color="var(--status-ok)" />
                <span>当前已是最新版本（v{release.version}）</span>
              </span>
              <button
                type="button"
                className="glass-btn"
                style={{ padding: '4px 8px', fontSize: 11.5 }}
                onClick={() => openReleasePage(releasePageUrl)}
              >
                <ExternalLink size={12} />
                <span>Release</span>
              </button>
            </div>
          )}

          {!checkingUpdate && updateResult?.status === 'error' && (
            <div className="inspector-tip-item" style={{ display: 'flex', flexDirection: 'column', gap: 6, borderLeft: '2px solid var(--status-err)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--status-err)' }}>
                <AlertCircle size={14} />
                <span>{updateResult.errorMessage || '检查更新失败'}</span>
              </span>
              <div>
                <button
                  type="button"
                  className="glass-btn"
                  style={{ padding: '4px 8px', fontSize: 11.5 }}
                  onClick={() => openReleasePage(GITHUB_RELEASES_PAGE)}
                >
                  <ExternalLink size={12} />
                  <span>打开 GitHub Releases</span>
                </button>
              </div>
            </div>
          )}

          {!checkingUpdate && updateResult?.status === 'update_available' && release && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="inspector-focus-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 650, color: 'var(--accent)' }}>
                    发现新版本 {release.tagName}
                  </span>
                  {release.publishedAt && (
                    <span className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                      {release.publishedAt.slice(0, 10)}
                    </span>
                  )}
                </div>

                {matched && (
                  <div className="mono" style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>
                    匹配安装包：{matched.name}（{formatBytes(matched.size)}）
                  </div>
                )}

                {release.notes && (
                  <div
                    style={{
                      maxHeight: 130,
                      overflowY: 'auto',
                      fontSize: 11.5,
                      lineHeight: 1.5,
                      color: 'var(--ink-secondary)',
                      whiteSpace: 'pre-wrap',
                      paddingTop: 4,
                      borderTop: '0.5px solid var(--hairline)',
                    }}
                  >
                    {release.notes}
                  </div>
                )}
              </div>

              {downloadProgress && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }} className="mono">
                    <span>正在下载 {downloadProgress.fileName}</span>
                    <span>
                      {downloadProgress.percent}% · {formatBytes(downloadProgress.receivedBytes)}
                      {downloadProgress.totalBytes > 0 ? ` / ${formatBytes(downloadProgress.totalBytes)}` : ''}
                    </span>
                  </div>
                  <div className="glass-progress-track">
                    <div className="glass-progress-fill" style={{ width: `${downloadProgress.percent}%` }} />
                  </div>
                </div>
              )}

              {downloadError && (
                <div className="inspector-tip-item" style={{ borderLeft: '2px solid var(--status-err)', color: 'var(--status-err)' }}>
                  {downloadError}
                </div>
              )}

              {downloadedFile ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <button
                    type="button"
                    className="glass-btn glass-btn--primary"
                    onClick={installOrOpenDownloadedUpdate}
                  >
                    <Download size={13} />
                    <span>
                      {runtimePlatform === 'darwin'
                        ? '打开 DMG 映像'
                        : runtimePlatform === 'win32'
                        ? '运行安装程序'
                        : '打开安装包'}
                    </span>
                  </button>
                  <button type="button" className="glass-btn" onClick={revealDownloadedUpdate}>
                    <FolderOpen size={13} />
                    <span>打开所在文件夹</span>
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {matched && !downloadProgress && (
                    <button
                      type="button"
                      className="glass-btn glass-btn--primary"
                      onClick={startDownloadUpdate}
                    >
                      <Download size={13} />
                      <span>{isDesktopApp ? '下载安装包' : '下载对应安装包'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="glass-btn"
                    onClick={() => openReleasePage(releasePageUrl)}
                  >
                    <ExternalLink size={13} />
                    <span>前往 GitHub Release</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {release && release.assets.length > 0 && (
            <div style={{ borderTop: '0.5px solid var(--hairline)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>本版本全部平台安装包</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 120, overflowY: 'auto' }}>
                {release.assets.map((asset) => (
                  <button
                    key={asset.name}
                    type="button"
                    className="catalog-item"
                    style={{ padding: '4px 8px', fontSize: 11.5 }}
                    onClick={() => openReleasePage(asset.downloadUrl)}
                  >
                    <span className="mono" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {asset.name}
                    </span>
                    <span className="mono" style={{ fontSize: 10.5, color: 'var(--ink-muted)', flexShrink: 0 }}>
                      {formatBytes(asset.size)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: 'var(--ink-secondary)', cursor: 'pointer', paddingTop: 2 }}>
            <input
              type="checkbox"
              checked={autoCheckUpdate}
              onChange={(e) => setAutoCheckUpdate(e.target.checked)}
              style={{ accentColor: 'var(--accent)' }}
            />
            <span>桌面端启动时自动检查 GitHub 更新</span>
          </label>
        </div>
      </LiquidGlassCard>
    </div>
  );
};
