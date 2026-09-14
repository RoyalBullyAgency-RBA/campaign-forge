import assert from 'node:assert/strict';
import { readFile, readdir, access } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';

// js-yaml is already installed with this repository's ESLint dependencies.
const { load } = createRequire(import.meta.url)('js-yaml');
const root = fileURLToPath(new URL('..', import.meta.url));
const skills = join(root, '.agents', 'skills');
let count = 0;
for (const entry of await readdir(skills, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const dir = join(skills, entry.name);
  const body = await readFile(join(dir, 'SKILL.md'), 'utf8');
  const match = body.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  assert(match, `${entry.name}: missing frontmatter`);
  const data = load(match[1]);
  assert.equal(data.name, entry.name);
  assert.match(data.name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert(data.name.length <= 64);
  assert(typeof data.description === 'string' && data.description.length > 0);
  assert(data.description.length <= 1024 && !/[<>]/.test(data.description));
  for (const key of Object.keys(data)) {
    assert(['name', 'description', 'license', 'allowed-tools', 'metadata'].includes(key),
      `${entry.name}: unexpected frontmatter key ${key}`);
  }
  const ui = load(await readFile(join(dir, 'agents', 'openai.yaml'), 'utf8'));
  assert.equal(ui.policy?.allow_implicit_invocation === false,
    data.metadata?.invocation === 'explicit', `${entry.name}: invocation policy drift`);
  // Local Markdown resource links must resolve from the containing file.
  async function checkLinks(folder) {
    for (const item of await readdir(folder, { withFileTypes: true })) {
      const path = join(folder, item.name);
      if (item.isDirectory()) { await checkLinks(path); continue; }
      if (!item.name.endsWith('.md')) continue;
      const text = (await readFile(path, 'utf8')).replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm, '');
      for (const link of text.matchAll(/\]\(([^\s)]+)\)/g)) {
        const target = link[1].split('#')[0];
        if (!target || /^(?:[a-z]+:|\/)/i.test(target) || /[<>]/.test(target)) continue;
        // Check file resources, not conceptual/example links in templates.
        if (/^(?:\.\.?\/)?[\w./-]+\.(?:md|sh|yaml)$/.test(target)) {
          await access(resolve(folder, target)).catch(() => {
            throw new Error(`${path}: missing linked resource ${target}`);
          });
        }
      }
    }
  }
  await checkLinks(dir);
  count++;
}
console.log(`Validated ${count} skills: frontmatter, invocation policy, and resource links.`);
