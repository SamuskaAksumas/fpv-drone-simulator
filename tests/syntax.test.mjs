import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sources = (dir) =>
  fs
    .readdirSync(path.join(root, dir))
    .filter((f) => /\.m?js$/.test(f))
    .map((f) => path.join(root, dir, f));

export const tests = {
  'every script parses'() {
    for (const file of ['game/js', 'game/dev', 'tools'].flatMap(sources)) {
      const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
      assert.strictEqual(r.status, 0, r.stderr);
    }
  },

  'every local import exists'() {
    for (const file of ['game/js', 'game/dev', 'tools'].flatMap(sources)) {
      for (const [, spec] of fs.readFileSync(file, 'utf8').matchAll(/from '(\.[^']+)'/g)) {
        assert.ok(
          fs.existsSync(path.join(path.dirname(file), spec)),
          `${path.basename(file)} imports ${spec}`,
        );
      }
    }
  },
};
