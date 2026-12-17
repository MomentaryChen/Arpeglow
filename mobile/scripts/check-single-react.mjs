// Checks that an exported bundle contains exactly one copy of react (and of react-native).
// Usage: pnpm --filter ./mobile check:single-react   (exports an Android bundle with source maps to dist/)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] ?? 'dist';
const maps = [];
const walk = (d) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.map')) maps.push(p);
  }
};
walk(dir);
if (maps.length === 0) {
  console.error(`no source maps under ${dir}`);
  process.exit(2);
}
let failed = false;
for (const m of maps) {
  const { sources } = JSON.parse(readFileSync(m, 'utf8'));
  for (const pkg of ['react', 'react-native']) {
    const roots = new Set();
    for (const s of sources) {
      const norm = s.replaceAll('\\', '/');
      const i = norm.lastIndexOf(`node_modules/${pkg}/`);
      if (i >= 0) roots.add(norm.slice(0, i + `node_modules/${pkg}`.length));
    }
    console.log(`${m}: ${pkg} → ${[...roots].join(', ') || '(none)'}`);
    if (roots.size !== 1) failed = true;
  }
}
if (failed) {
  console.error('FAIL: expected exactly one copy of react and react-native per bundle');
  process.exit(1);
}
console.log('OK: one react and one react-native per bundle');
