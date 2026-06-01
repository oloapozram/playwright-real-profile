// Attach to an already-running Chrome over the DevTools (CDP) endpoint.
//
// Supports either:
//   * legacy --remote-debugging-port=9222 (HTTP discovery at /json/version)
//   * Chrome 132+ in-browser "Allow remote debugging" toggle
//     (chrome://inspect/#remote-debugging — direct WS, no /json/* discovery)
//
// Chrome 132+ note: when launching with a debugging port you generally also
// need --remote-allow-origins=* (or a specific origin) or Chrome will reject
// the WebSocket upgrade. See scripts/start-chrome-with-cdp.ps1.

import { chromium } from 'playwright';

/**
 * Connect to a running Chrome over CDP and report its open pages.
 *
 * @param {object} [opts]
 * @param {string} [opts.endpoint]  CDP endpoint. Defaults to the CDP_URL env
 *   var, then ws://127.0.0.1:9222. Accepts ws:// or http:// forms.
 * @param {boolean} [opts.close=true]  Disconnect after inspecting.
 * @returns {Promise<{ok: true, endpoint: string, contexts: number,
 *   pages: Array<{i:number,url:string,title:string}>} |
 *   {ok: false, endpoint: string, error: string}>}
 */
export async function attachOverCDP(opts = {}) {
  const endpoint =
    opts.endpoint || process.env.CDP_URL || 'ws://127.0.0.1:9222';
  const close = opts.close !== false;

  let browser;
  try {
    browser = await chromium.connectOverCDP(endpoint);
  } catch (e) {
    return { ok: false, endpoint, error: String(e?.message || e) };
  }

  try {
    const context = browser.contexts()[0];
    const pages = context ? context.pages() : [];
    const summary = [];
    for (let i = 0; i < pages.length; i++) {
      let title = '';
      try {
        title = await pages[i].title();
      } catch {
        // page may be navigating; title is best-effort
      }
      summary.push({ i, url: pages[i].url(), title });
    }
    return {
      ok: true,
      endpoint,
      contexts: browser.contexts().length,
      pages: summary,
    };
  } finally {
    if (close) {
      try {
        await browser.close();
      } catch {
        // already gone
      }
    }
  }
}

// Run directly:  node src/attach.mjs
if (import.meta.url === `file://${process.argv[1]}`) {
  const result = await attachOverCDP();
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 2);
}
