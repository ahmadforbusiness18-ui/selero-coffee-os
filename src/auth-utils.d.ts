export function resolveLoginEmail(identifier: string): string
export function canAccessWorkspace(options: { demo: boolean; session: unknown; role: string; authorized: boolean }): boolean
export function signInWithIdentifier<T>(client: { auth: { signInWithPassword: (credentials: { email: string; password: string }) => Promise<T> } }, identifier: string, password: string): Promise<T>
export function createAuthStorage(options: {
  getPreference: () => boolean
  getPersistentStorage: () => Storage
  getSessionStorage: () => Storage
}): {
  getItem: (key: string) => Promise<string | null>
  setItem: (key: string, value: string) => Promise<void>
  removeItem: (key: string) => Promise<void>
}
