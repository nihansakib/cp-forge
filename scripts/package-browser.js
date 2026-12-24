#!/usr/bin/env node
// Builds the CP Forge Submit browser extension:
//   cp-forge-submit-<version>.zip          Chrome, Edge, Brave, Opera, Vivaldi (browser/ as it is)
//   cp-forge-submit-<version>-firefox.zip  Firefox: its own manifest
//
// browser/manifest.json is Chrome's, because browser/ is the folder people load with
// "Load unpacked". Chrome warns about Firefox's keys there ("'background.scripts' requires
// manifest version of 2 or lower"), so they are added only to the Firefox copy: Firefox
// has no service worker for extensions and runs background.js as a background script.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const BROWSER = path.join(ROOT, 'browser');
const GECKO = { id: 'cp-forge-submit@nihansakib.com', strict_min_version: '128.0' };

function firefoxManifest(manifest) {
  const { service_worker: worker, ...background } = manifest.background;
  return {
    ...manifest,
    background: { ...background, scripts: [worker] },
    browser_specific_settings: { gecko: GECKO },
  };
}

function zip(dir, file) {
  fs.rmSync(file, { force: true });
  execFileSync('zip', ['-q', '-r', '-X', file, '.', '-x', '*.DS_Store'], { cwd: dir, stdio: 'inherit' });
}

function main() {
  const manifest = JSON.parse(fs.readFileSync(path.join(BROWSER, 'manifest.json'), 'utf8'));
  const chrome = path.join(ROOT, `cp-forge-submit-${manifest.version}.zip`);
  zip(BROWSER, chrome);

  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-forge-submit-'));
  try {
    fs.cpSync(BROWSER, copy, { recursive: true });
    fs.writeFileSync(path.join(copy, 'manifest.json'), JSON.stringify(firefoxManifest(manifest), null, 2) + '\n');
    zip(copy, path.join(ROOT, `cp-forge-submit-${manifest.version}-firefox.zip`));
  } finally {
    fs.rmSync(copy, { recursive: true, force: true });
  }
  console.log(`${path.basename(chrome)} and cp-forge-submit-${manifest.version}-firefox.zip`);
}

if (require.main === module) main();
module.exports = { firefoxManifest };
