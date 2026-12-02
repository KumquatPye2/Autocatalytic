import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

test('preview serves the public site and modules while excluding source and configuration', async () => {
  const server = spawn(process.execPath, ['scripts/serve.mjs'], { cwd: new URL('../', import.meta.url),
    env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const address = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Preview server did not start')), 5000);
      server.stdout.once('data', data => {
        clearTimeout(timeout);
        const match = data.toString().match(/http:\/\/127\.0\.0\.1:\d+\//);
        if (match) resolve(match[0]); else reject(new Error('No preview URL'));
      });
      server.once('error', error => { clearTimeout(timeout); reject(error); });
    });
    const home = await fetch(address);
    assert.equal(home.status, 200); assert.match(await home.text(), /Simple chemicals/);
    const script = await fetch(new URL('js/model.js', address));
    assert.equal(script.status, 200); assert.match(script.headers.get('content-type'), /javascript/);
    for (const file of ['README.md', 'package.json', '.git/config', 'scripts/capture-legacy.ps1'])
      assert.equal((await fetch(new URL(file, address))).status, 404);
  } finally {
    const exited = once(server, 'exit'); server.kill(); await exited;
  }
});
