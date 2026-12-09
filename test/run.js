import fs from 'node:fs/promises';
import path from 'node:path';
import {run} from 'node:test';
import {spec} from 'node:test/reporters';

const cwd = path.resolve(import.meta.dirname, '..');
let files = await Array.fromAsync(fs.glob('test/*.test.js', {cwd}));

// `using` is only supported in node 24+
// using.test.js can't even be parsed in node 22.
const m = process.version.match(/^v(?<major>\d+)/);
if (m && (parseInt(m.groups.major, 10) < 24)) {
  files = files.filter(f => !f.match(/using\./));
}

run({cwd, files})
  .on('test:fail', () => {
    process.exitCode = 1;
  })
  .compose(spec)
  .pipe(process.stdout);
