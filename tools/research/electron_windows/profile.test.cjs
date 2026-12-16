const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openProfile } = require('./profile.cjs');
const { certificateAllowed } = require('./policy.cjs');

test('profiles require a research marker and cannot escape through names or junctions', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'issue880-'));
  try {
    const base = path.join(root, 'profiles');
    const profile = openProfile(base, 'comparison');
    assert.equal(openProfile(base, 'comparison'), profile);
    for (const name of ['', '../production', 'C:\\production', 'nested/profile', '.', 'a'.repeat(49)]) {
      assert.throws(() => openProfile(base, name));
    }
    fs.mkdirSync(path.join(base, 'unknown'));
    fs.writeFileSync(path.join(base, 'unknown', 'settings.json'), 'preserve');
    assert.throws(() => openProfile(base, 'unknown'));
    assert.equal(fs.readFileSync(path.join(base, 'unknown', 'settings.json'), 'utf8'), 'preserve');
    const outside = path.join(root, 'outside'); fs.mkdirSync(outside);
    fs.symlinkSync(outside, path.join(base, 'escape'), process.platform === 'win32' ? 'junction' : 'dir');
    assert.throws(() => openProfile(base, 'escape'));
    fs.unlinkSync(path.join(base, 'escape'));
  } finally {
    const absolute = fs.realpathSync(root);
    assert.equal(path.dirname(absolute), fs.realpathSync(os.tmpdir()));
    assert.ok(path.basename(absolute).startsWith('issue880-'));
    fs.rmSync(absolute, { recursive: true });
  }
});

test('certificate exception is pinned to the exact owned TLS origin and leaf', () => {
  const pin = 'a'.repeat(64), origin = 'https://localhost:4910';
  assert.equal(certificateAllowed(origin + '/app', pin, pin, origin), true);
  for (const [url, actual, expected] of [
    ['https://localhost:4911', pin, pin], ['https://evil.invalid', pin, pin],
    [origin, 'b'.repeat(64), pin], [origin, pin, ''], [origin, undefined, pin],
  ]) assert.equal(certificateAllowed(url, actual, expected, origin), false);
});
