import test from 'node:test'
import assert from 'node:assert/strict'
import { canAccessWorkspace, createAuthStorage, resolveLoginEmail, signInWithIdentifier } from '../src/auth-utils.js'

function memoryStorage() {
  const values = new Map()
  return {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
    has: key => values.has(key),
  }
}

test('staff usernames map to their configured Supabase email identities', () => {
  assert.equal(resolveLoginEmail('staff01'), 'staff01@gmail.com')
  assert.equal(resolveLoginEmail('  STAFF02  '), 'staff02@gmail.com')
})

test('the login request resolves staff usernames while retaining email login for admin', async () => {
  const calls = []
  const client = { auth: { signInWithPassword: async credentials => { calls.push(credentials); return { error: null } } } }
  await signInWithIdentifier(client, 'staff01', '')
  await signInWithIdentifier(client, 'staff02', '')
  await signInWithIdentifier(client, 'admin@example.com', '')
  assert.deepEqual(calls.map(call => call.email), ['staff01@gmail.com', 'staff02@gmail.com', 'admin@example.com'])
})

test('the existing administrator email remains usable', () => {
  assert.equal(resolveLoginEmail('admin@example.com'), 'admin@example.com')
})

test('the protected workspace denies unauthenticated and unknown-role sessions', () => {
  assert.equal(canAccessWorkspace({ demo: false, session: null, role: 'admin', authorized: true }), false)
  assert.equal(canAccessWorkspace({ demo: false, session: {}, role: 'unknown', authorized: true }), false)
  assert.equal(canAccessWorkspace({ demo: false, session: {}, role: 'admin', authorized: false }), false)
  assert.equal(canAccessWorkspace({ demo: false, session: {}, role: 'admin', authorized: true }), true)
  assert.equal(canAccessWorkspace({ demo: false, session: {}, role: 'cashier', authorized: true }), true)
  assert.equal(canAccessWorkspace({ demo: true, session: null, role: 'admin', authorized: false }), true)
})

test('remember me stores the session persistently and clears the tab-only copy', async () => {
  const persistent = memoryStorage()
  const session = memoryStorage()
  const storage = createAuthStorage({ getPreference: () => true, getPersistentStorage: () => persistent, getSessionStorage: () => session })
  await storage.setItem('auth-token', 'persisted-session')
  assert.equal(await storage.getItem('auth-token'), 'persisted-session')
  assert.equal(session.has('auth-token'), false)
})

test('unchecked remember me uses session storage and removes the persistent session', async () => {
  const persistent = memoryStorage()
  const session = memoryStorage()
  persistent.setItem('auth-token', 'old-session')
  const storage = createAuthStorage({ getPreference: () => false, getPersistentStorage: () => persistent, getSessionStorage: () => session })
  await storage.setItem('auth-token', 'tab-session')
  assert.equal(await storage.getItem('auth-token'), 'tab-session')
  assert.equal(persistent.has('auth-token'), false)
})

test('logout removes tokens from both browser storage areas', async () => {
  const persistent = memoryStorage()
  const session = memoryStorage()
  persistent.setItem('auth-token', 'persistent')
  session.setItem('auth-token', 'temporary')
  const storage = createAuthStorage({ getPreference: () => true, getPersistentStorage: () => persistent, getSessionStorage: () => session })
  await storage.removeItem('auth-token')
  assert.equal(persistent.has('auth-token'), false)
  assert.equal(session.has('auth-token'), false)
})
