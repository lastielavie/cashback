import { getCookie, removeCookie, setSessionCookie } from './cookies'

const AUTH_COOKIE = 'auth'

type LoginCredentials = {
  username: string
  password: string
}

/**
 * Baca kredensial dari environment.
 * Karena ini pure client (Vite SPA), nama variabel harus diawali VITE_
 * supaya tersedia di bundle: VITE_LOGIN_USERNAME / VITE_LOGIN_PASSWORD.
 */
function getLoginCredentials(): LoginCredentials | null {
  const username = import.meta.env.VITE_LOGIN_USERNAME as string | undefined
  const password = import.meta.env.VITE_LOGIN_PASSWORD as string | undefined
  const cleanUsername = username?.trim()
  if (!cleanUsername || !password) return null
  return { username: cleanUsername, password }
}

export function isLoginConfigured(): boolean {
  return getLoginCredentials() !== null
}

function authenticate(username: string, password: string): boolean {
  const expected = getLoginCredentials()
  if (!expected) return false
  return username.trim() === expected.username && password === expected.password
}

export function isAuthenticated(): boolean {
  return getCookie(AUTH_COOKIE) === '1'
}

export function login(username: string, password: string): boolean {
  if (!authenticate(username, password)) return false
  // Session cookie: otomatis logout saat browser ditutup
  setSessionCookie(AUTH_COOKIE, '1')
  return true
}

export function logout(): void {
  removeCookie(AUTH_COOKIE)
}
