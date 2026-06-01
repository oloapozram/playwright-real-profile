// Launch Playwright-controlled Chrome against your REAL profile.
//
// Why this exists: Chrome refuses to enable remote debugging when
// --user-data-dir points directly at the canonical "User Data" directory.
// The workaround is to point Chrome at a junction (Windows) or symlink
// (macOS/Linux) that resolves to the same directory. Chrome does not
// resolve the link back to the canonical path, so debugging is allowed
// while your real cookies, logins and extensions are still loaded.
//
// CAVEAT: Chrome must be FULLY CLOSED before launching, otherwise the new
// process hands off to the existing instance and exits immediately.

import { chromium } from 'playwright';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

/**
 * Resolve the canonical Chrome "User Data" directory for the current OS.
 * @returns {string} absolute path to the Chrome user-data directory
 */
export function getChromeUserDataDir() {
  const home = os.homedir();
  switch (process.platform) {
    case 'win32': {
      const localAppData =
        process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
      return path.join(localAppData, 'Google', 'Chrome', 'User Data');
    }
    case 'darwin':
      return path.join(
        home,
        'Library',
        'Application Support',
        'Google',
        'Chrome'
      );
    default: // linux and others
      return path.join(home, '.config', 'google-chrome');
  }
}

/**
 * Default location for the link shim. Lives next to the user's home dir so
 * it is stable across runs and easy to inspect/delete.
 * @returns {string} absolute path to the shim link
 */
export function getDefaultShimPath() {
  return path.join(os.homedir(), '.playwright-real-profile-link');
}

/**
 * Return true if `linkPath` is a link (junction/symlink) that currently
 * resolves to `target`.
 */
function linkPointsTo(linkPath, target) {
  try {
    const resolved = fs.realpathSync(linkPath);
    return path.resolve(resolved) === path.resolve(target);
  } catch {
    return false;
  }
}

/**
 * Create (or repair) a link shim at `linkPath` pointing at `target`.
 * On Windows a directory junction is used (no admin rights required);
 * on macOS/Linux a directory symlink is used.
 * @returns {string} the link path
 */
export function ensureShim(linkPath, target) {
  if (!fs.existsSync(target)) {
    throw new Error(`Chrome user-data dir not found: ${target}`);
  }

  // Already correct — nothing to do.
  if (linkPointsTo(linkPath, target)) return linkPath;

  // Remove a stale/incorrect link if one exists.
  if (fs.existsSync(linkPath) || isDanglingLink(linkPath)) {
    try {
      fs.rmSync(linkPath, { recursive: true, force: true });
    } catch {
      // best effort; creation below will surface a real error
    }
  }

  if (process.platform === 'win32') {
    // Prefer Node's junction support; fall back to mklink if needed.
    try {
      fs.symlinkSync(target, linkPath, 'junction');
    } catch {
      const res = spawnSync(
        'cmd',
        ['/c', 'mklink', '/J', linkPath, target],
        { windowsHide: true }
      );
      if (res.status !== 0) {
        throw new Error(
          `Failed to create junction ${linkPath} -> ${target}: ` +
            `${res.stderr?.toString() || 'unknown error'}`
        );
      }
    }
  } else {
    fs.symlinkSync(target, linkPath, 'dir');
  }

  return linkPath;
}

/** Detect a symlink/junction whose target no longer exists. */
function isDanglingLink(linkPath) {
  try {
    fs.lstatSync(linkPath);
    return true; // lstat succeeds on the link even if target is gone
  } catch {
    return false;
  }
}

/**
 * Launch Chrome under Playwright control using your real profile.
 *
 * @param {object} [opts]
 * @param {string} [opts.profile='Default']  Chrome profile directory name.
 * @param {boolean} [opts.headless=false]    Run headless.
 * @param {string} [opts.shimPath]           Override the link shim location.
 * @param {string} [opts.userDataDir]        Override the canonical user-data dir.
 * @returns {Promise<import('playwright').BrowserContext>}
 */
export async function launchRealChrome(opts = {}) {
  const {
    profile = 'Default',
    headless = false,
    shimPath = getDefaultShimPath(),
    userDataDir = getChromeUserDataDir(),
  } = opts;

  const shim = ensureShim(shimPath, userDataDir);

  const context = await chromium.launchPersistentContext(shim, {
    channel: 'chrome',
    headless,
    viewport: null,
    chromiumSandbox: true,
    ignoreDefaultArgs: ['--enable-automation', '--no-sandbox'],
    args: [
      headless ? '--headless=new' : '--start-maximized',
      `--profile-directory=${profile}`,
    ],
  });

  return context;
}

// Run directly:  node src/index.mjs
if (import.meta.url === `file://${process.argv[1]}`) {
  const context = await launchRealChrome();
  const page = context.pages()[0] ?? (await context.newPage());
  console.log(
    JSON.stringify({ ok: true, pid: process.pid, url: page.url() })
  );
  await new Promise((resolve) => context.on('close', resolve));
}
