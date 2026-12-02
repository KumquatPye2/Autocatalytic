import { readFile, readdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const html = await readFile(path.join(root, 'index.html'), 'utf8');
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
assert.equal(new Set(ids).size, ids.length, 'HTML IDs must be unique');
for (const match of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
  const reference = match[1];
  if (reference.startsWith('https:')) continue;
  assert.ok(reference.startsWith('./'), `Asset must be subpath-safe: ${reference}`);
  await stat(path.resolve(root, reference));
}
for (const match of html.matchAll(/(?:href="#|for="|aria-describedby=")([^"]+)"/g))
  for (const id of match[1].split(' ')) assert.ok(ids.includes(id), `Missing HTML target: ${id}`);
const app = await readFile(path.join(root, 'js/app.js'), 'utf8');
for (const match of app.matchAll(/\$\('([^']+)'\)/g)) assert.ok(ids.includes(match[1]), `Missing application element: ${match[1]}`);
const walk = async directory => {
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const filename = path.join(directory, item.name);
    if (item.isDirectory()) await walk(filename);
    else {
      assert.ok(!/\.(dll|pdb|cs|csproj|user|config|pubxml|ps1)$/i.test(item.name), `Legacy or private file in public output: ${filename}`);
      if (item.name.endsWith('.js')) {
        const text = await readFile(filename, 'utf8');
        for (const match of text.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) {
          assert.ok(match[1].startsWith('./'), 'Runtime imports must be local');
          await stat(path.resolve(path.dirname(filename), match[1]));
        }
        assert.ok(!/https?:\/\/|localhost|127\.0\.0\.1|fetch\(|XMLHttpRequest/.test(text), `Runtime has an external or server dependency: ${filename}`);
      }
    }
  }
};
await walk(root);
console.log('Static site checks passed: references, IDs, subpath-safe assets, local imports, and clean public output.');
