#!/usr/bin/env node
// CLI for playwright-real-profile.
//
//   npx playwright-real-profile open    [--profile Name] [--headless]
//   npx playwright-real-profile attach  [--endpoint ws://127.0.0.1:9222]
//
// "open"   launches Chrome with your real profile under Playwright control
//          and keeps it open until you close the window.
// "attach" connects to an already-running Chrome over CDP and prints its tabs.

import { launchRealChrome } from '../src/index.mjs';
import { attachOverCDP } from '../src/attach.mjs';

function parseFlags(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--headless') flags.headless = true;
    else if (a === '--profile') flags.profile = argv[++i];
    else if (a === '--endpoint') flags.endpoint = argv[++i];
  }
  return flags;
}

const [command, ...rest] = process.argv.slice(2);
const flags = parseFlags(rest);

async function main() {
  switch (command) {
    case 'open': {
      const context = await launchRealChrome({
        profile: flags.profile || 'Default',
        headless: Boolean(flags.headless),
      });
      const page = context.pages()[0] ?? (await context.newPage());
      console.log(
        JSON.stringify({ ok: true, pid: process.pid, url: page.url() })
      );
      await new Promise((resolve) => context.on('close', resolve));
      break;
    }
    case 'attach': {
      const result = await attachOverCDP({ endpoint: flags.endpoint });
      console.log(JSON.stringify(result, null, 2));
      process.exit(result.ok ? 0 : 2);
      break;
    }
    default:
      console.error(
        'Usage: playwright-real-profile <open|attach> [options]\n' +
          '  open    [--profile Name] [--headless]\n' +
          '  attach  [--endpoint ws://127.0.0.1:9222]'
      );
      process.exit(1);
  }
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: String(err?.message || err) }));
  process.exit(1);
});
