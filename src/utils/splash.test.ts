import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPLASH_VARIANTS,
  getSplashTiming,
  isValidSplashVariant,
  pickRandomSplashVariant,
  resolveSplashVariant,
} from './splash';

test('isValidSplashVariant accepts only supported intro names', () => {
  assert.equal(isValidSplashVariant('ropes'), true);
  assert.equal(isValidSplashVariant('katana'), true);
  assert.equal(isValidSplashVariant('shutter'), true);
  assert.equal(isValidSplashVariant('invalid'), false);
  assert.equal(isValidSplashVariant(null), false);
});

test('pickRandomSplashVariant avoids repeating the previous variant', () => {
  for (const prev of SPLASH_VARIANTS) {
    const pickLow = pickRandomSplashVariant(prev, () => 0);
    const pickHigh = pickRandomSplashVariant(prev, () => 0.99);
    assert.notEqual(pickLow, prev);
    assert.notEqual(pickHigh, prev);
  }
});

test('pickRandomSplashVariant covers all 3 variants across random range', () => {
  assert.equal(pickRandomSplashVariant(null, () => 0.0), 'ropes');
  assert.equal(pickRandomSplashVariant(null, () => 0.5), 'katana');
  assert.equal(pickRandomSplashVariant(null, () => 0.95), 'shutter');
  // Out-of-bounds random values are clamped safely
  assert.equal(pickRandomSplashVariant(null, () => 5), 'shutter');
  assert.equal(pickRandomSplashVariant(null, () => -1), 'ropes');
});

test('resolveSplashVariant honours valid ?intro= override and falls back otherwise', () => {
  assert.equal(resolveSplashVariant('?intro=katana', 'katana'), 'katana');
  assert.equal(resolveSplashVariant('?intro=SHUTTER', 'shutter'), 'shutter');
  assert.equal(resolveSplashVariant('?intro=nope', 'ropes', () => 0), 'katana');
});

test('getSplashTiming keeps all variants within 3-5 seconds and ordered strictly', () => {
  for (const v of SPLASH_VARIANTS) {
    const t = getSplashTiming(v);
    assert.ok(t.doneMs >= 3000 && t.doneMs <= 5000, `${v} doneMs=${t.doneMs}`);
    assert.ok(t.actionMs < t.tensionMs);
    assert.ok(t.tensionMs < t.pullMs);
    assert.ok(t.pullMs < t.doneMs);
  }
});
