import { createHmac, scryptSync, timingSafeEqual } from 'node:crypto'
import type { RequestHandler } from 'express'
import { appConfig } from './config.js'

export const MIN_PASSWORD_LENGTH = 12
const LOGIN_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000
const FILE_LINK_LIFETIME_MS = 12 * 60 * 60 * 1000

export const isLoginConfigured = appConfig.hostPassword.length >= MIN_PASSWORD_LENGTH

// The signing key comes from the password, so changing the password logs everyone out.
const deriveKey = (password: string) => scryptSync(password, 'podside-host-auth-v1', 32)
const signingKey = isLoginConfigured ? deriveKey(appConfig.hostPassword) : null

const sign = (purpose: 'login' | 'file', value: string) =>
  createHmac('sha256', signingKey as Buffer).update(`${purpose}:${value}`).digest('base64url')

const verify = (purpose: 'login' | 'file', value: string, expiresAt: string, signature: string) => {
  if (!signingKey || !/^\d{1,16}$/.test(expiresAt) || Number(expiresAt) < Date.now()) {
    return false
  }

  const expected = Buffer.from(sign(purpose, value))
  const actual = Buffer.from(signature)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

export const isHostPassword = (password: string) =>
  signingKey !== null && timingSafeEqual(deriveKey(password), signingKey)

export const createHostToken = () => {
  const expiresAt = String(Date.now() + LOGIN_LIFETIME_MS)
  return `${expiresAt}.${sign('login', expiresAt)}`
}

export const isHostToken = (token: unknown) => {
  if (typeof token !== 'string') {
    return false
  }

  const [expiresAt = '', signature = ''] = token.split('.')
  return verify('login', expiresAt, expiresAt, signature)
}

export const requireHost: RequestHandler = (req, res, next) => {
  const token = req.headers.authorization?.replace(/^Bearer /, '')
  if (!isHostToken(token)) {
    res.status(401).json({ ok: false, error: 'Please log in as host.' })
    return
  }

  next()
}

/**
 * Video players and download links cannot send a login header, so each file gets its own expiring link.
 * Cloud storage paths are already full URLs and are returned unchanged.
 */
export const toSignedFilePath = <T extends string | null>(filePath: T): T | string => {
  if (!filePath || /^https?:\/\//.test(filePath)) {
    return filePath
  }

  const expiresAt = String(Date.now() + FILE_LINK_LIFETIME_MS)
  return `${filePath}?expires=${expiresAt}&signature=${sign('file', `${expiresAt}:${filePath}`)}`
}

export const requireSignedFile: RequestHandler = (req, res, next) => {
  const expiresAt = String(req.query.expires ?? '')
  const signature = String(req.query.signature ?? '')

  let filePath = ''
  try {
    filePath = decodeURIComponent(req.path).replace(/^\//, '')
  } catch {
    // Malformed paths fail the check below
  }

  if (!filePath || !verify('file', `${expiresAt}:${filePath}`, expiresAt, signature)) {
    res.status(403).json({ ok: false, error: 'This link is invalid or has expired. Open it again from Recordings.' })
    return
  }

  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  next()
}
