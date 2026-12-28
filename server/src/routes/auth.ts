import { Router } from 'express'
import { z } from 'zod'
import { MIN_PASSWORD_LENGTH, createHostToken, isHostPassword, isLoginConfigured } from '../auth.js'

const MAX_ATTEMPTS = 10
const WINDOW_MS = 15 * 60 * 1000

const loginSchema = z.object({ password: z.string().min(1).max(200) })
const attempts = new Map<string, { count: number; resetAt: number }>()

const router = Router()

router.post('/auth/login', (req, res) => {
  if (!isLoginConfigured) {
    res.status(503).json({
      ok: false,
      error: `Host login is not set up. Set HOST_PASSWORD (at least ${MIN_PASSWORD_LENGTH} characters) on the server and restart it.`,
    })
    return
  }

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
  if (!parsed.success || !isHostPassword(parsed.data.password)) {
    entry.count += 1
    attempts.set(address, entry)
    res.status(401).json({ ok: false, error: 'Wrong password.' })
    return
  }

  attempts.delete(address)
  res.json({ ok: true, token: createHostToken() })
})

export default router
