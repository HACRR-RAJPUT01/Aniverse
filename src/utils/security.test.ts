import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adminAnimeCreateSchema,
  adminAnimeUpdateSchema,
  buildCspDirectives,
  canRelinkRecreatedAccount,
  checkAdminUserUpdate,
  isDatabaseConnectionError,
  shouldBootstrapAdmin,
  stripUndefinedFields,
} from './security';

test('shouldBootstrapAdmin grants admin role only for verified emails in ADMIN_EMAILS', () => {
  const admins = new Set(['admin@example.com']);
  assert.equal(shouldBootstrapAdmin('admin@example.com', true, admins), true);
  assert.equal(shouldBootstrapAdmin('ADMIN@EXAMPLE.COM', true, admins), true);
  assert.equal(shouldBootstrapAdmin('admin@example.com', false, admins), false);
  assert.equal(shouldBootstrapAdmin('admin@example.com', undefined, admins), false);
  assert.equal(shouldBootstrapAdmin('user@example.com', true, admins), false);
});

test('canRelinkRecreatedAccount allows relinking only for verified emails', () => {
  assert.equal(canRelinkRecreatedAccount(true), true);
  assert.equal(canRelinkRecreatedAccount(false), false);
  assert.equal(canRelinkRecreatedAccount(undefined), false);
  assert.equal(canRelinkRecreatedAccount('true'), false);
});

test('adminAnimeUpdateSchema does not inject defaults for omitted fields (Zod 4 regression)', () => {
  const parsedUpdate = adminAnimeUpdateSchema.safeParse({title: 'Updated Title'});
  assert.equal(parsedUpdate.success, true);
  if (parsedUpdate.success) {
    assert.deepEqual(stripUndefinedFields(parsedUpdate.data), {title: 'Updated Title'});
    assert.equal('isPublished' in stripUndefinedFields(parsedUpdate.data), false);
    assert.equal('isFeatured' in stripUndefinedFields(parsedUpdate.data), false);
    assert.equal('synopsis' in stripUndefinedFields(parsedUpdate.data), false);
    assert.equal('score' in stripUndefinedFields(parsedUpdate.data), false);
  }

  // Create schema still supplies defaults for new entries
  const parsedCreate = adminAnimeCreateSchema.safeParse({title: 'New Title'});
  assert.equal(parsedCreate.success, true);
  if (parsedCreate.success) {
    assert.equal(parsedCreate.data.isPublished, true);
    assert.equal(parsedCreate.data.isFeatured, false);
    assert.equal(parsedCreate.data.mediaType, 'series');
  }
});

test('checkAdminUserUpdate blocks self-suspend, self-demotion, and super_admin demotion', () => {
  assert.equal(
    checkAdminUserUpdate({
      actorId: 1,
      actorRole: 'admin',
      targetId: 1,
      targetRole: 'admin',
      nextSuspended: true,
    }).allowed,
    false,
  );
  assert.equal(
    checkAdminUserUpdate({
      actorId: 1,
      actorRole: 'admin',
      targetId: 1,
      targetRole: 'admin',
      nextRole: 'user',
    }).allowed,
    false,
  );
  assert.equal(
    checkAdminUserUpdate({
      actorId: 1,
      actorRole: 'super_admin',
      targetId: 1,
      targetRole: 'super_admin',
      nextRole: 'admin',
    }).allowed,
    false,
  );
  assert.equal(
    checkAdminUserUpdate({
      actorId: 2,
      actorRole: 'admin',
      targetId: 1,
      targetRole: 'super_admin',
      nextRole: 'user',
    }).allowed,
    false,
  );
  assert.equal(
    checkAdminUserUpdate({
      actorId: 2,
      actorRole: 'admin',
      targetId: 1,
      targetRole: 'super_admin',
      nextSuspended: true,
    }).allowed,
    false,
  );
  assert.equal(
    checkAdminUserUpdate({
      actorId: 1,
      actorRole: 'super_admin',
      targetId: 3,
      targetRole: 'user',
      nextRole: 'moderator',
    }).allowed,
    true,
  );
});

test('isDatabaseConnectionError classifies DB outages cleanly', () => {
  assert.equal(isDatabaseConnectionError({code: 'ECONNREFUSED'}), true);
  assert.equal(isDatabaseConnectionError({code: '57P01'}), true);
  assert.equal(isDatabaseConnectionError({cause: {code: '08006'}}), true);
  assert.equal(isDatabaseConnectionError(new Error('Connection terminated unexpectedly')), true);
  assert.equal(isDatabaseConnectionError(new Error('Firebase ID token has expired')), false);
});

test('buildCspDirectives locks frame-ancestors and scripts in production', () => {
  const prod = buildCspDirectives({isProduction: true, allowPreviewIframe: false});
  assert.deepEqual(prod.frameAncestors, ["'self'"]);
  assert.deepEqual(prod.objectSrc, ["'none'"]);
  assert.equal(prod.scriptSrc.includes("'unsafe-eval'"), false);
  assert.equal(prod.scriptSrc.includes("'unsafe-inline'"), false);
  assert.equal(prod.connectSrc.includes('ws:'), false);
  assert.deepEqual(prod.upgradeInsecureRequests, []);

  const dev = buildCspDirectives({isProduction: false});
  assert.ok(dev.frameAncestors.includes('https://aistudio.google.com'));
  assert.ok(dev.connectSrc.includes('ws:'));
  assert.equal(dev.upgradeInsecureRequests, null);
});
