/**
 * Validates every catalog icon against @iconify-json/openmoji and writes a tiny subset
 * (only the icons we use) to src/client/icons.generated.json, so the webview bundles its
 * art locally and never calls the Iconify API (Devvit's CSP would block it anyway).
 */
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CATEGORIES, ITEMS } from '../src/shared/items';

interface IconifyJSON {
  width?: number;
  height?: number;
  icons: Record<string, { body: string; width?: number; height?: number }>;
  aliases?: Record<string, { parent: string }>;
}

const require = createRequire(import.meta.url);
const set = require('@iconify-json/openmoji/icons.json') as IconifyJSON;

const problems: string[] = [];
const ids = new Set<string>();
const names = new Set<string>();
const out: Record<string, { body: string; width: number; height: number }> = {};

for (const item of ITEMS) {
  if (ids.has(item.id)) problems.push(`duplicate id ${item.id}`);
  if (names.has(item.name)) problems.push(`duplicate name ${item.name}`);
  ids.add(item.id);
  names.add(item.name);
  const [prefix, name] = item.icon.split(':');
  if (prefix !== 'openmoji' || !name) {
    problems.push(`${item.id}: bad icon ref ${item.icon}`);
    continue;
  }
  const resolved = set.icons[name] ?? (set.aliases?.[name] ? set.icons[set.aliases[name].parent] : undefined);
  if (!resolved) {
    problems.push(`${item.id}: openmoji has no icon "${name}"`);
    continue;
  }
  out[item.icon] = {
    body: resolved.body,
    width: resolved.width ?? set.width ?? 72,
    height: resolved.height ?? set.height ?? 72,
  };
}

const perCat = CATEGORIES.map((c) => [c, ITEMS.filter((i) => i.category === c).length] as const);
for (const [c, n] of perCat) if (n < 20) problems.push(`category ${c} has only ${n} items`);
if (ITEMS.length < 200) problems.push(`only ${ITEMS.length} items`);

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}

const dest = fileURLToPath(new URL('../src/client/icons.generated.json', import.meta.url));
writeFileSync(dest, JSON.stringify(out));
console.log(
  `icons: ${ITEMS.length} items, ${Object.keys(out).length} unique icons bundled (${(JSON.stringify(out).length / 1024).toFixed(0)} KB)`,
);
console.log(perCat.map(([c, n]) => `  ${c}: ${n}`).join('\n'));
