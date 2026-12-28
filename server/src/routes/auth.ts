import { Router } from 'express'
import { z } from 'zod'
import {
  createAdmin,
  createHostToken,
  isAdminLogin,
  isAdminSetUp,
  isInitialLogin,
  isSetupOpen,
} from '../auth.js'

const MIN_PASSWORD_LENGTH = 12
const SETUP_CLOSED = 'Setup has closed. Restart the server, then log in again within one hour.'
const MAX_ATTEMPTS = 10
const WINDOW_MS = 15 * 60 * 1000

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1).max(254),
  password: z.string().min(1).max(200),
})
const setupSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).email('Enter a valid email address.'),
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters for the password.`)
    .max(200, 'Use at most 200 characters for the password.'),
})
const attempts = new Map<string, { count: number; resetAt: number }>()

const router = Router()

router.post('/auth/login', (req, res) => {
  const now = Date.now()
  for (const [address, entry] of attempts) {
    if (entry.resetAt <= now) {
      attempts.delete(address)
    }
  }

  const address = req.ip ?? 'unknown'
  const entry = attempts.get(address) ?? { count: 0, resetAt: now + WINDOW_MS }
  if (entry.count >= MAX_ATTEMPTS) {
    res.status(429).json({ ok: false, error: 'Too many attempts. Try again in 15 minutes.' })
    return
  }

  const parsed = loginSchema.safeParse(req.body ?? {})
  if (parsed.success && !isAdminSetUp() && isInitialLogin(parsed.data.email, parsed.data.password)) {
    if (!isSetupOpen()) {
      res.status(403).json({ ok: false, error: SETUP_CLOSED })
      return
    }

    res.json({ ok: true, setupRequired: true })
    return
  }

  if (!parsed.success || !isAdminLogin(parsed.data.email, parsed.data.password)) {
    entry.count += 1
    attempts.set(address, entry)
    res.status(401).json({ ok: false, error: 'Wrong email or password.' })
    return
  }

  attempts.delete(address)
  res.json({ ok: true, token: createHostToken() })
})

router.post('/auth/setup', async (req, res) => {
  if (isAdminSetUp()) {
    res.status(409).json({ ok: false, error: 'The admin login is already set up.' })
    return
  }

  if (!isSetupOpen()) {
    res.status(403).json({ ok: false, error: SETUP_CLOSED })
    return
  }

  const parsed = setupSchema.safeParse(req.body ?? {})
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid setup details.' })
    return
  }

  try {
    await createAdmin(parsed.data.email, parsed.data.password)
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') {
      res.status(409).json({ ok: false, error: 'The admin login is already set up.' })
      return
    }

    throw error
  }

  res.status(201).json({ ok: true, token: createHostToken() })
})

export default router
