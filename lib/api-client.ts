import { hostFetch } from './auth'
import { appConfig } from './config'
import type { SessionDetail, SessionSummary } from './types'

type JsonResponse<T> = {
  ok: boolean
  error?: string
} & T

const asJson = async <T>(response: Response): Promise<T> => {
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null
    throw new Error(payload?.error ?? `Request failed with ${response.status}`)
  }

  return (await response.json()) as T
}

export const login = async (email: string, password: string) =>
  asJson<JsonResponse<{ token?: string; setupRequired?: boolean }>>(
    await fetch(`${appConfig.serverUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }),
  )

export const setUpAdmin = async (email: string, password: string) =>
  asJson<JsonResponse<{ token: string }>>(
    await fetch(`${appConfig.serverUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }),
  )

export const createRoom = async (roomCode?: string) => {
  return asJson<
    JsonResponse<{
      room: {
        roomId: string
        code: string
      }
    }>
  >(
    await hostFetch(`${appConfig.serverUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode }),
    }),
  )
}

export const getRoom = async (roomId: string) => {
  return asJson<
    JsonResponse<{
      room: {
        id: string
        roomId: string
        code: string
        status: string
      }
    }>
  >(await fetch(`${appConfig.serverUrl}/api/rooms/${roomId}`))
}

export const startSession = async (payload: {
  roomId: string
  hostParticipantId: string
  hostName: string
  title?: string
}) => {
  return asJson<
    JsonResponse<{
      session: {
        id: string
        roomId: string
        status: string
      }
    }>
  >(
    await hostFetch(`${appConfig.serverUrl}/api/sessions/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  )
}

export const deleteSession = async (sessionId: string) =>
  asJson<JsonResponse<object>>(
    await hostFetch(`${appConfig.serverUrl}/api/sessions/${sessionId}`, { method: 'DELETE' }),
  )

export const completeSession = async (sessionId: string, title?: string) => {
  return asJson<
    JsonResponse<{
      session: {
        id: string
        roomId: string
        status: string
        manifestPath: string | null
      }
    }>
  >(
    await hostFetch(`${appConfig.serverUrl}/api/sessions/${sessionId}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    }),
  )
}

export const listSessions = async () => {
  return asJson<JsonResponse<{ sessions: SessionSummary[] }>>(
    await hostFetch(`${appConfig.serverUrl}/api/sessions`, { cache: 'no-store' }),
  )
}

export const getSession = async (sessionId: string) => {
  return asJson<JsonResponse<{ session: SessionDetail }>>(
    await hostFetch(`${appConfig.serverUrl}/api/sessions/${sessionId}`, { cache: 'no-store' }),
  )
}

export const finalizeTrackUpload = async (payload: {
  roomId: string
  sessionId: string
  participantId: string
  trackType: string
}) => {
  return asJson<
    JsonResponse<{
      manifestPath: string
      sessionStatus: string
      finalFilePath: string
    }>
  >(
    await hostFetch(`${appConfig.serverUrl}/api/uploads/finalize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  )
}
