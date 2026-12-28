'use client'

import { type FormEvent, type ReactNode, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { login } from '@/lib/api-client'
import { saveHostToken, useHostToken } from '@/lib/auth'

const HostLoginForm = () => {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setLoading(true)
    setError('')

    try {
      saveHostToken((await login(password)).token)
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Could not log in')
      setLoading(false)
    }
  }

  return (
    <section className="mx-auto max-w-xl rounded-2xl border border-white/10 bg-slate-900/70 p-6 shadow-glass">
      <h2 className="text-xl font-semibold text-white">Host login</h2>
      <p className="mt-1 text-sm text-slate-300">
        Only the host needs to log in. Guests join with their invite link.
      </p>

      <form className="mt-5 space-y-4" onSubmit={onSubmit}>
        <label className="block">
          Host password
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>

        {error ? <p role="alert" className="text-sm text-rose-300">{error}</p> : null}

        <Button type="submit" disabled={loading}>
          {loading ? 'Logging in...' : 'Log in'}
        </Button>
      </form>
    </section>
  )
}

type HostGateProps = {
  children: ReactNode
  /** Keep the page running if the login ends, so an active recording is not lost. */
  keepMounted?: boolean
}

export const HostGate = ({ children, keepMounted = false }: HostGateProps) => {
  const token = useHostToken()
  const [wasAdmitted, setWasAdmitted] = useState(false)

  useEffect(() => {
    if (token) {
      setWasAdmitted(true)
    }
  }, [token])

  if (token === undefined) {
    return <p className="text-sm text-slate-300">Loading...</p>
  }

  const showChildren = Boolean(token) || (keepMounted && wasAdmitted)

  return (
    <>
      {token ? null : <div key="login" className={showChildren ? 'mb-4' : undefined}><HostLoginForm /></div>}
      {showChildren ? <div key="content">{children}</div> : null}
    </>
  )
}
