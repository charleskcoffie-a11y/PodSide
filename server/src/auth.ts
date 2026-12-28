import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import type { Admin } from '@prisma/client'
import type { RequestHandler } from 'express'
import { prisma } from './db/prisma.js'

const LOGIN_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000
const FILE_LINK_LIFETIME_MS = 12 * 60 * 60 * 1000
const SETUP_WINDOW_MS = 60 * 60 * 1000

// First-time login. It only opens the setup screen, and only for an hour after the server starts.
const INITIAL_USERNAME = 'admin'
const INITIAL_PASSWORD = 'admin'
const setupClosesAt = Date.now() + SETUP_WINDOW_MS

let admin: Admin | null = null

/** Must finish before the server accepts requests. */
export const loadAdmin = async () => {
  admin = await prisma.admin.findUnique({ where: { id: 'admin' } })
}

export const isAdminSetUp = () => admin !== null
export const isSetupOpen = () => admin === null && Date.now() < setupClosesAt
export const isInitialLogin = (email: string, password: string) =>
  email === INITIAL_USERNAME && password === INITIAL_PASSWORD

const hashPassword = (password: string, salt: string) => scryptSync(password, salt, 32)

/** Fails if an admin already exists, even when two setups arrive together. */
export const createAdmin = async (email: string, password: string) => {
  const passwordSalt = randomBytes(16).toString('base64url')
  admin = await prisma.admin.create({
    data: {
      id: 'admin',
      email,
      passwordSalt,
      passwordHash: hashPassword(password, passwordSalt).toString('base64url'),
      signingSecret: randomBytes(32).toString('base64url'),
    },
  })
}

export const isAdminLogin = (email: string, password: string) => {
  if (!admin) {
    return false
  }

  const passwordMatches = timingSafeEqual(
    hashPassword(password, admin.passwordSalt),
    Buffer.from(admin.passwordHash, 'base64url'),
  )
  return passwordMatches && email === admin.email
}

const sign = (secret: string, purpose: 'login' | 'file', value: string) =>
  createHmac('sha256', secret).update(`${purpose}:${value}`).digest('base64url')

const requireSecret = () => {
  if (!admin) {
    throw new Error('Admin login is not set up.')
  }

  return admin.signingSecret
}

const verify = (purpose: 'login' | 'file', value: string, expiresAt: string, signature: string) => {
  if (!admin || !/^\d{1,16}$/.test(expiresAt) || Number(expiresAt) < Date.now()) {
    return false
  }

  const expected = Buffer.from(sign(admin.signingSecret, purpose, value))
  const actual = Buffer.from(signature)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

export const createHostToken = () => {
  const expiresAt = String(Date.now() + LOGIN_LIFETIME_MS)
  return `${expiresAt}.${sign(requireSecret(), 'login', expiresAt)}`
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
  return `${filePath}?expires=${expiresAt}&signature=${sign(requireSecret(), 'file', `${expiresAt}:${filePath}`)}`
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
