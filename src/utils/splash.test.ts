import test from 'node:test';
import assert from 'node:assert/strict';
import {clampSplashProgress, getSplashTiming} from './splash';

test('getSplashTiming keeps 3D intro within 3-5 seconds and strictly ordered', () => {
  const t = getSplashTiming();
  assert.ok(t.doneMs >= 3000 && t.doneMs <= 5000, `doneMs=${t.doneMs}`);
  assert.ok(t.igniteMs > 0);
  assert.ok(t.igniteMs < t.revealMs);
  assert.ok(t.revealMs < t.doneMs);
});

test('clampSplashProgress safely bounds progress between 0 and 1', () => {
  assert.equal(clampSplashProgress(-0.5), 0);
  assert.equal(clampSplashProgress(0.42), 0.42);
  assert.equal(clampSplashProgress(1.8), 1);
  assert.equal(clampSplashProgress(Number.NaN), 0);
});
