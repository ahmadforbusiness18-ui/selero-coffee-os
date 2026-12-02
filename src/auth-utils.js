const staffLoginEmails = Object.freeze({
  staff01: 'staff01@gmail.com',
  staff02: 'staff02@gmail.com',
})

export function resolveLoginEmail(identifier) {
  const cleaned = String(identifier ?? '').trim()
  return staffLoginEmails[cleaned.toLowerCase()] ?? cleaned
}

export function canAccessWorkspace({ demo, session, role, authorized }) {
  return Boolean(demo || (session && authorized && (role === 'admin' || role === 'cashier')))
}

export function signInWithIdentifier(client, identifier, password) {
  return client.auth.signInWithPassword({ email: resolveLoginEmail(identifier), password })
}

export function createAuthStorage({ getPreference, getPersistentStorage, getSessionStorage }) {
  return {
    async getItem(key) {
      try {
        const storage = getPreference() === false ? getSessionStorage() : getPersistentStorage()
        return storage.getItem(key)
      } catch { return null }
    },
    async setItem(key, value) {
      try {
        const persistent = getPersistentStorage()
        const session = getSessionStorage()
        if (getPreference() === false) {
          session.setItem(key, value)
          persistent.removeItem(key)
        } else {
          persistent.setItem(key, value)
          session.removeItem(key)
        }
      } catch { /* Storage can be unavailable in restricted browser contexts. */ }
    },
    async removeItem(key) {
      try {
        getPersistentStorage().removeItem(key)
        getSessionStorage().removeItem(key)
      } catch { /* Ignore storage cleanup errors. */ }
    },
  }
}
