import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extRoot = path.resolve(__dirname, '..');
const distDir = path.join(extRoot, 'dist');

fs.mkdirSync(distDir, { recursive: true });
fs.copyFileSync(path.join(extRoot, 'manifest.json'), path.join(distDir, 'manifest.json'));
console.log('[finalize-dist] Copied manifest.json -> dist/manifest.json');
