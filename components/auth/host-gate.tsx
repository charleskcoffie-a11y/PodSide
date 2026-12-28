'use client'

import { type FormEvent, type ReactNode, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { login, setUpAdmin } from '@/lib/api-client'
import { saveHostToken, useHostToken } from '@/lib/auth'

const HostLoginForm = () => {
  const [isSetup, setIsSetup] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async () => {
    if (isSetup) {
      if (password !== confirmation) {
        throw new Error('The two passwords do not match.')
      }

      saveHostToken((await setUpAdmin(email, password)).token)
      return
    }

    const response = await login(email, password)
    if (response.setupRequired) {
      setIsSetup(true)
      setEmail('')
      setPassword('')
    } else if (response.token) {
      saveHostToken(response.token)
    }
  }

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setLoading(true)
    setError('')

    try {
      await submit()
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : 'Could not log in')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="mx-auto max-w-xl rounded-2xl border border-white/10 bg-slate-900/70 p-6 shadow-glass">
      <h2 className="text-xl font-semibold text-white">{isSetup ? 'Set up your admin login' : 'Host login'}</h2>
      <p className="mt-1 text-sm text-slate-300">
        {isSetup
          ? 'Enter your email and choose a password. You will use these from now on, and admin / admin will stop working.'
          : 'Only the host needs to log in. Guests join with their invite link.'}
      </p>

      <form key={isSetup ? 'setup' : 'login'} className="mt-5 space-y-4" onSubmit={onSubmit}>
        <label className="block">
          Email
          <input
            type={isSetup ? 'email' : 'text'}
            autoComplete="username"
            autoCapitalize="none"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>

        <label className="block">
          {isSetup ? 'New password (at least 12 characters)' : 'Password'}
          <input
            type="password"
            autoComplete={isSetup ? 'new-password' : 'current-password'}
            minLength={isSetup ? 12 : undefined}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>

        {isSetup ? (
          <label className="block">
            Repeat new password
            <input
              type="password"
              autoComplete="new-password"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              required
            />
          </label>
        ) : null}

        {error ? <p role="alert" className="text-sm text-rose-300">{error}</p> : null}

        <Button type="submit" disabled={loading}>
          {loading ? 'Please wait...' : isSetup ? 'Save and log in' : 'Log in'}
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
