#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function parseSemver(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(v).trim());
  if (!m) {
    throw new Error(`Invalid semver version "${v}" (expected X.Y.Z)`);
  }
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function nextMinor(v) {
  const [major, minor] = parseSemver(v);
  return `${major}.${minor + 1}.0`;
}

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, relPath), 'utf8'));
}

function writeJson(relPath, obj) {
  fs.writeFileSync(path.join(rootDir, relPath), JSON.stringify(obj, null, 2) + '\n', 'utf8');
}

function updateTextFile(relPath, updater) {
  const fullPath = path.join(rootDir, relPath);
  const before = fs.readFileSync(fullPath, 'utf8');
  const after = updater(before);
  if (after === before) {
    return false;
  }
  fs.writeFileSync(fullPath, after, 'utf8');
  return true;
}

function resolveTargetVersion(argv) {
  const args = argv.slice(2);
  let target = null;
  let fromBase = null;
  let bumpMinor = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--minor') {
      bumpMinor = true;
    } else if (arg === '--from') {
      fromBase = args[++i];
      if (!fromBase) throw new Error('--from requires a version argument');
    } else if (!arg.startsWith('-')) {
      target = arg;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  if (target) {
    parseSemver(target);
    return target;
  }

  const base = fromBase ?? readJson('package.json').version;
  if (bumpMinor) {
    return nextMinor(base);
  }
  throw new Error('Usage: node scripts/bump-version.mjs <X.Y.Z> | --minor [--from <X.Y.Z>]');
}

const nextVersion = resolveTargetVersion(process.argv);

// 1. Root package.json
const rootPkg = readJson('package.json');
rootPkg.version = nextVersion;
writeJson('package.json', rootPkg);

// 2. packages/core/package.json
const corePkg = readJson('packages/core/package.json');
corePkg.version = nextVersion;
writeJson('packages/core/package.json', corePkg);

// 3. apps/chrome-extension/package.json
const extPkg = readJson('apps/chrome-extension/package.json');
extPkg.version = nextVersion;
if (extPkg.dependencies && '@valklens/core' in extPkg.dependencies) {
  extPkg.dependencies['@valklens/core'] = nextVersion;
}
writeJson('apps/chrome-extension/package.json', extPkg);

// 4. apps/chrome-extension/manifest.json (preserve inline array formatting)
updateTextFile('apps/chrome-extension/manifest.json', (src) => {
  const replaced = src.replace(/"version":\s*"[^"]+"/, `"version": "${nextVersion}"`);
  if (replaced === src && !src.includes(`"version": "${nextVersion}"`)) {
    throw new Error('Failed to update version in apps/chrome-extension/manifest.json');
  }
  return replaced;
});

// 5. package-lock.json
const lock = readJson('package-lock.json');
lock.version = nextVersion;
if (lock.packages) {
  if (lock.packages['']) {
    lock.packages[''].version = nextVersion;
  }
  if (lock.packages['packages/core']) {
    lock.packages['packages/core'].version = nextVersion;
  }
  if (lock.packages['apps/chrome-extension']) {
    lock.packages['apps/chrome-extension'].version = nextVersion;
    if (
      lock.packages['apps/chrome-extension'].dependencies &&
      '@valklens/core' in lock.packages['apps/chrome-extension'].dependencies
    ) {
      lock.packages['apps/chrome-extension'].dependencies['@valklens/core'] = nextVersion;
    }
  }
}
writeJson('package-lock.json', lock);

// 6. apps/ios/ValkLensApp/Resources/Info.plist
updateTextFile('apps/ios/ValkLensApp/Resources/Info.plist', (src) => {
  const pattern = /(<key>CFBundleShortVersionString<\/key>\s*<string>)[^<]+(<\/string>)/;
  if (!pattern.test(src)) {
    throw new Error('Failed to find CFBundleShortVersionString in Info.plist');
  }
  return src.replace(pattern, `$1${nextVersion}$2`);
});

// 7. apps/ios/ValkLens.xcodeproj/project.pbxproj
updateTextFile('apps/ios/ValkLens.xcodeproj/project.pbxproj', (src) => {
  const pattern = /(MARKETING_VERSION\s*=\s*)[^;]+(;)/g;
  if (!pattern.test(src)) {
    throw new Error('Failed to find MARKETING_VERSION in project.pbxproj');
  }
  return src.replace(pattern, `$1${nextVersion}$2`);
});

console.log(`Updated ValkLens version to ${nextVersion}`);
