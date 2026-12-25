import { runDesktopCheck } from './lib/run-desktop-check.mjs';
await runDesktopCheck(
  'companion',
  process.argv
    .slice(2)
    .map((flag) => flag.replace(/^--(interactive|close-exit|startup-check)$/, '--companion-$1')),
);
