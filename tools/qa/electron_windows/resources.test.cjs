const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resourceDelta, minimizeOwned } = require('./resources.cjs');

test('one busy core on20 logical CPUs is5percent, not100percent', () => {
  const before = [{ pid: 1, start: 'owned', cpu100ns: 100, working: 0, private: 0 }];
  const after = [{ pid: 1, start: 'owned', cpu100ns: 100000100, working: 104857600, private: 52428800 }];
  const value = resourceDelta(before, after, 10, 20);
  assert.equal(value.cpu_percent_normalized, 5);
  assert.equal(value.working_set_mib_sum, 100);
  assert.equal(value.private_mib_sum, 50);
});

test('reused PID does not inherit prior process CPU and invalid intervals fail', () => {
  const before = [{ pid: 1, start: 'old', cpu100ns: 100 }];
  const after = [{ pid: 1, start: 'new', cpu100ns: 999999, working: 0, private: 0 }];
  assert.equal(resourceDelta(before, after, 1, 20).cpu_percent_normalized, 0);
  assert.throws(() => resourceDelta(before, after, 0, 20));
  assert.throws(() => resourceDelta(before, after, 1, 0));
});


test('native window control rejects invalid IDs before any OS call', async () => {
  for (const pid of [0, -1, 'other']) {
    await assert.rejects(() => minimizeOwned(pid, 'Q:/owned.exe'), { message: 'Owned process ID required' });
  }
});
