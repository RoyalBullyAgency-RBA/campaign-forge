import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

test('exports all skills, preserves policies, reruns, and protects user files', async () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const fixture = await mkdtemp(join(tmpdir(), 'agent-skill-export-'));
  try {
    await mkdir(join(fixture, 'scripts'));
    await cp(join(root, 'scripts/export-claude-skills.mjs'), join(fixture, 'scripts/export-claude-skills.mjs'));
    await cp(join(root, '.agents'), join(fixture, '.agents'), { recursive: true });
    const run = () => spawnSync(process.execPath, [join(fixture, 'scripts/export-claude-skills.mjs')], { encoding: 'utf8' });
    const first = run();
    assert.equal(first.status, 0, first.stderr);
    const names = await readdir(join(fixture, '.agents/skills'));
    assert.equal((await readdir(join(fixture, '.claude/skills'))).length, names.length);
    for (const name of names) {
      const source = await readFile(join(fixture, '.agents/skills', name, 'SKILL.md'), 'utf8');
      const output = await readFile(join(fixture, '.claude/skills', name, 'SKILL.md'), 'utf8');
      assert(output.includes(`.agents/skills/${name}/SKILL.md`));
      assert.equal(output.includes('disable-model-invocation: true'), source.includes('invocation: explicit'));
    }
    assert((await readFile(join(fixture, 'CLAUDE.md'), 'utf8')).includes('@AGENTS.md'));
    assert.equal(run().status, 0);
    await writeFile(join(fixture, 'CLAUDE.md'), 'User-owned instructions');
    assert.notEqual(run().status, 0);
    assert.equal(await readFile(join(fixture, 'CLAUDE.md'), 'utf8'), 'User-owned instructions');
  } finally {
    // Only the exact directory returned by mkdtemp is removed.
    await rm(fixture, { recursive: true, force: true });
  }
});
