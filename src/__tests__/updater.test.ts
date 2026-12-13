import { describe, expect, it } from 'vitest';
import {
  compareSemver,
  detectAssetPlatform,
  parseGitHubReleasePayload,
  selectAssetForPlatform,
  type ReleaseAsset,
} from '../engine/updater/githubUpdater';

describe('GitHub Releases Updater & 3-Platform Asset Matcher', () => {
  it('compares semver versions including v-prefix, multi-digit components, and prereleases', () => {
    expect(compareSemver('v1.0.1', '1.0.0')).toBeGreaterThan(0);
    expect(compareSemver('1.10.0', '1.2.0')).toBeGreaterThan(0);
    expect(compareSemver('v1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('1.0.0-beta.1', '1.0.0')).toBeLessThan(0);
    expect(compareSemver('0.9.9', '1.0.0')).toBeLessThan(0);
  });

  it('classifies Windows, macOS, and Linux installers while ignoring blockmaps and metadata', () => {
    expect(detectAssetPlatform('AtomLens-Setup-1.1.0-win-x64.exe')).toBe('win32');
    expect(detectAssetPlatform('AtomLens-1.1.0-mac-arm64.dmg')).toBe('darwin');
    expect(detectAssetPlatform('AtomLens-1.1.0-mac-x64.zip')).toBe('darwin');
    expect(detectAssetPlatform('AtomLens-1.1.0-linux-x86_64.AppImage')).toBe('linux');
    expect(detectAssetPlatform('AtomLens-1.1.0-linux-amd64.deb')).toBe('linux');
    expect(detectAssetPlatform('AtomLens-Setup-1.1.0-win-x64.exe.blockmap')).toBe('other');
    expect(detectAssetPlatform('latest-mac.yml')).toBe('other');
  });

  it('selects optimal installer matching OS and CPU architecture', () => {
    const assets: ReleaseAsset[] = [
      { name: 'AtomLens-Setup-1.1.0-win-x64.exe', size: 80_000_000, downloadUrl: 'https://github.com/a.exe', platform: 'win32' },
      { name: 'AtomLens-1.1.0-mac-x64.dmg', size: 95_000_000, downloadUrl: 'https://github.com/mac-x64.dmg', platform: 'darwin' },
      { name: 'AtomLens-1.1.0-mac-arm64.dmg', size: 92_000_000, downloadUrl: 'https://github.com/mac-arm64.dmg', platform: 'darwin' },
      { name: 'AtomLens-1.1.0-mac-arm64.zip', size: 90_000_000, downloadUrl: 'https://github.com/mac-arm64.zip', platform: 'darwin' },
      { name: 'AtomLens-1.1.0-linux-amd64.deb', size: 70_000_000, downloadUrl: 'https://github.com/linux.deb', platform: 'linux' },
      { name: 'AtomLens-1.1.0-linux-x86_64.AppImage', size: 98_000_000, downloadUrl: 'https://github.com/linux.AppImage', platform: 'linux' },
    ];

    expect(selectAssetForPlatform(assets, 'win32', 'x64')?.name).toBe('AtomLens-Setup-1.1.0-win-x64.exe');
    expect(selectAssetForPlatform(assets, 'darwin', 'arm64')?.name).toBe('AtomLens-1.1.0-mac-arm64.dmg');
    expect(selectAssetForPlatform(assets, 'darwin', 'x64')?.name).toBe('AtomLens-1.1.0-mac-x64.dmg');
    expect(selectAssetForPlatform(assets, 'linux', 'x64')?.name).toBe('AtomLens-1.1.0-linux-x86_64.AppImage');
  });

  it('parses GitHub release API payloads into actionable update results', () => {
    const raw = {
      tag_name: 'v1.2.0',
      name: 'AtomLens v1.2.0',
      published_at: '2026-12-13T10:00:00Z',
      html_url: 'https://github.com/6m44yq5zq8-create/AtomLens/releases/tag/v1.2.0',
      body: 'Improved 3D solver and Linux/macOS support.',
      assets: [
        { name: 'AtomLens-Setup-1.2.0-win-x64.exe', size: 85_000_000, browser_download_url: 'https://github.com/a.exe' },
        { name: 'AtomLens-1.2.0-mac-arm64.dmg', size: 95_000_000, browser_download_url: 'https://github.com/a.dmg' },
        { name: 'latest.yml', size: 320, browser_download_url: 'https://github.com/latest.yml' },
      ],
    };

    const resUpdate = parseGitHubReleasePayload(raw, '1.0.0', 'darwin', 'arm64');
    expect(resUpdate.status).toBe('update_available');
    expect(resUpdate.hasUpdate).toBe(true);
    expect(resUpdate.matchedAsset?.name).toBe('AtomLens-1.2.0-mac-arm64.dmg');
    expect(resUpdate.release?.assets.length).toBe(2);

    const resCurrent = parseGitHubReleasePayload(raw, '1.2.0', 'win32', 'x64');
    expect(resCurrent.status).toBe('up_to_date');
    expect(resCurrent.hasUpdate).toBe(false);
  });
});
