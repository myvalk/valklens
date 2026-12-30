import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '../..');
const distDir = path.join(extRoot, 'dist');

function readModuleFile(relPath) {
  const candidates = [
    path.join(extRoot, 'node_modules', relPath),
    path.join(repoRoot, 'node_modules', relPath),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return fs.readFileSync(c, 'utf8').replace(/\r\n/g, '\n').trim();
    }
  }
  return null;
}

function getPkgVersion(pkgName) {
  const raw = readModuleFile(`${pkgName}/package.json`);
  if (!raw) return 'unknown';
  try {
    return JSON.parse(raw).version || 'unknown';
  } catch {
    return 'unknown';
  }
}

const RUNTIME_LICENSES = [
  {
    name: 'chessground (Lichess Interactive Chessboard)',
    pkg: 'chessground',
    license: 'GPL-3.0-or-later',
    homepage: 'https://github.com/lichess-org/chessground',
    file: 'chessground/LICENSE',
  },
  {
    name: 'stockfish (Stockfish 19 Lite WASM Engine)',
    pkg: 'stockfish',
    license: 'GPL-3.0',
    homepage: 'https://github.com/nmrugg/stockfish.js | https://github.com/official-stockfish/Stockfish',
    note: 'Distributed under the GNU General Public License v3.0 (full license text included in LICENSE).',
  },
  {
    name: '@scoriiu/fenshot (including chess-tiles-v2.onnx)',
    pkg: '@scoriiu/fenshot',
    license: 'MIT',
    homepage: 'https://github.com/scoriiu/fenshot',
    file: '@scoriiu/fenshot/LICENSE',
  },
  {
    name: 'onnxruntime-web',
    pkg: 'onnxruntime-web',
    license: 'MIT',
    homepage: 'https://github.com/microsoft/onnxruntime',
    fallbackText:
      'MIT License\n\nCopyright (c) Microsoft Corporation.\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.',
  },
  {
    name: 'chess.js',
    pkg: 'chess.js',
    license: 'BSD-2-Clause',
    homepage: 'https://github.com/jhlywa/chess.js',
    file: 'chess.js/LICENSE',
  },
  {
    name: 'react & react-dom',
    pkg: 'react',
    license: 'MIT',
    homepage: 'https://react.dev',
    file: 'react/LICENSE',
  },
  {
    name: 'lucide-react',
    pkg: 'lucide-react',
    license: 'ISC',
    homepage: 'https://lucide.dev',
    file: 'lucide-react/LICENSE',
  },
  {
    name: '@fontsource/fraunces (Fraunces Font)',
    pkg: '@fontsource/fraunces',
    license: 'SIL Open Font License 1.1 (OFL-1.1)',
    homepage: 'https://github.com/undercasetype/Fraunces',
    file: '@fontsource/fraunces/LICENSE',
  },
  {
    name: '@fontsource/plus-jakarta-sans (Plus Jakarta Sans Font)',
    pkg: '@fontsource/plus-jakarta-sans',
    license: 'SIL Open Font License 1.1 (OFL-1.1)',
    homepage: 'https://github.com/tokotype/PlusJakartaSans',
    file: '@fontsource/plus-jakarta-sans/LICENSE',
  },
  {
    name: '@fontsource/jetbrains-mono (JetBrains Mono Font)',
    pkg: '@fontsource/jetbrains-mono',
    license: 'SIL Open Font License 1.1 (OFL-1.1)',
    homepage: 'https://github.com/JetBrains/JetBrainsMono',
    file: '@fontsource/jetbrains-mono/LICENSE',
  },
];

function buildThirdPartyNotices() {
  const sections = [
    '================================================================================',
    'ValkLens — Third-Party Software & Font Licenses',
    '================================================================================',
    '',
    'ValkLens is licensed under the GNU General Public License v3.0 (see LICENSE).',
    'Complete corresponding source code: https://github.com/myvalk/valklens',
    '',
    'ValkLens bundles the following third-party open-source components and fonts:',
    '',
  ];

  for (const item of RUNTIME_LICENSES) {
    const version = getPkgVersion(item.pkg);
    const licenseText =
      item.note ||
      (item.file ? readModuleFile(item.file) : null) ||
      item.fallbackText ||
      '(See LICENSE)';

    sections.push('--------------------------------------------------------------------------------');
    sections.push(`Component: ${item.name}`);
    sections.push(`Version:   ${version}`);
    sections.push(`License:   ${item.license}`);
    sections.push(`Source:    ${item.homepage}`);
    sections.push('--------------------------------------------------------------------------------');
    sections.push('');
    sections.push(licenseText);
    sections.push('');
  }

  return `${sections.join('\n').trim()}\n`;
}

fs.mkdirSync(distDir, { recursive: true });
fs.copyFileSync(path.join(extRoot, 'manifest.json'), path.join(distDir, 'manifest.json'));

const licenseSrc = path.join(repoRoot, 'LICENSE');
if (fs.existsSync(licenseSrc)) {
  fs.copyFileSync(licenseSrc, path.join(distDir, 'LICENSE'));
}

const privacySrc = path.join(repoRoot, 'PRIVACY.md');
if (fs.existsSync(privacySrc)) {
  fs.copyFileSync(privacySrc, path.join(distDir, 'PRIVACY.md'));
}

const notices = buildThirdPartyNotices();
fs.writeFileSync(path.join(repoRoot, 'THIRD_PARTY_LICENSES.txt'), notices);
fs.writeFileSync(path.join(distDir, 'THIRD_PARTY_LICENSES.txt'), notices);

console.log(
  '[finalize-dist] Copied manifest.json, LICENSE (GPL-3.0), PRIVACY.md, and generated THIRD_PARTY_LICENSES.txt'
);
