import { useSyncExternalStore } from 'react'

const storageKey = 'podside:host-token'
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

export const getHostToken = () => (typeof window === 'undefined' ? null : window.localStorage.getItem(storageKey))

export const saveHostToken = (token: string) => {
  window.localStorage.setItem(storageKey, token)
  notify()
}

export const clearHostToken = () => {
  window.localStorage.removeItem(storageKey)
  notify()
}

/** fetch for host-only endpoints. A rejected login is cleared, which brings the login form back. */
export const hostFetch = async (url: string, init: RequestInit = {}) => {
  const token = getHostToken()
  const headers = new Headers(init.headers)
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const response = await fetch(url, { ...init, headers })
  if (response.status === 401 && token && getHostToken() === token) {
    clearHostToken()
  }

  return response
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

/** undefined while the page is loading, null when logged out. */
export const useHostToken = () =>
  useSyncExternalStore<string | null | undefined>(subscribe, getHostToken, () => undefined)
