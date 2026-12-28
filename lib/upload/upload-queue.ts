import { hostFetch } from '../auth'
import type { ChunkUploadPayload } from '../types'
import {
  deleteChunkRecord,
  listChunkRecords,
  persistChunkRecord,
  type PersistedChunkRecord,
} from './indexeddb'

const UPLOAD_TIMEOUT_MS = 180_000

/** Errors that trying again cannot fix, such as a deleted recording */
class PermanentUploadError extends Error {}

/** The saved copy only matters after a refresh, so a full disk must not stop the upload itself. */
const tryPersist = async (record: PersistedChunkRecord) => {
  try {
    await persistChunkRecord(record)
  } catch (error) {
    console.warn('Could not save a recording piece on this computer. It is still being uploaded.', error)
  }
}

const wait = (delayMs: number) => new Promise((resolve) => setTimeout(resolve, delayMs))

export type QueueState = {
  pendingChunks: number
  pendingBytes: number
  uploadedChunks: number
  failedChunks: number
  retrying: boolean
  lastError: string | null
}

type QueueOptions = {
  serverUrl: string
  roomId: string
  sessionId: string
  participantId: string
  trackType: string
  onStateChange?: (state: QueueState) => void
}

const toQueueId = (payload: ChunkUploadPayload) =>
  `${payload.sessionId}:${payload.participantId}:${payload.trackType}:${payload.sequenceNumber}`

const parseErrorMessage = async (response: Response) => {
  try {
    const payload = (await response.json()) as { error?: string }
    return payload.error ?? `Upload failed with status ${response.status}`
  } catch {
    return `Upload failed with status ${response.status}`
  }
}

export class ChunkUploadQueue {
  private queue: PersistedChunkRecord[] = []
  private processing = false
  private pendingAdds = 0
  private paused = false
  private permanentError: PermanentUploadError | null = null
  private state: QueueState = {
    pendingChunks: 0,
    pendingBytes: 0,
    uploadedChunks: 0,
    failedChunks: 0,
    retrying: false,
    lastError: null,
  }

  constructor(private readonly options: QueueOptions) {}

  async hydrate() {
    // Counted so nothing is finished before leftover pieces have been found
    this.pendingAdds += 1
    try {
      this.queue = await this.loadRecords()
    } finally {
      this.pendingAdds -= 1
    }

    this.updatePendingState()
    this.kick()
  }

  private loadRecords() {
    return listChunkRecords({
      roomId: this.options.roomId,
      sessionId: this.options.sessionId,
      participantId: this.options.participantId,
      trackType: this.options.trackType,
    })
  }

  getState() {
    return this.state
  }

  hasPendingChunks() {
    return this.queue.length > 0 || this.processing || this.pendingAdds > 0
  }

  pause() {
    this.paused = true
    this.state.retrying = false
    this.emit()
  }

  resume() {
    this.paused = false
    this.kick()
  }

  async addChunk(payload: ChunkUploadPayload) {
    const record: PersistedChunkRecord = {
      id: toQueueId(payload),
      roomId: payload.roomId,
      sessionId: payload.sessionId,
      participantId: payload.participantId,
      participantName: payload.participantName,
      role: payload.role,
      trackType: payload.trackType,
      sequenceNumber: payload.sequenceNumber,
      timestamp: payload.timestamp,
      mimeType: payload.mimeType,
      chunkBlob: payload.chunkBlob,
      attempts: 0,
      createdAt: Date.now(),
    }

    // Counted so flushAndWait cannot finish while the last chunk is still being saved.
    this.pendingAdds += 1
    try {
      await tryPersist(record)
      this.queue.push(record)
    } finally {
      this.pendingAdds -= 1
    }
    this.queue.sort((first, second) => first.sequenceNumber - second.sequenceNumber)

    this.updatePendingState()
    this.kick()
  }

  /** Waits as long as it takes: a long recording on a slow connection can need hours. */
  async flushAndWait() {
    while (this.hasPendingChunks()) {
      if (this.permanentError) {
        throw this.permanentError
      }

      if (!this.paused && navigator.onLine) {
        this.kick()
      }

      await wait(250)
    }
  }

  private emit() {
    this.options.onStateChange?.({ ...this.state })
  }

  private updatePendingState() {
    this.state.pendingChunks = this.queue.length
    this.state.pendingBytes = this.queue.reduce((sum, record) => sum + record.chunkBlob.size, 0)
    this.emit()
  }

  private async kick() {
    if (this.processing || this.paused || this.permanentError || !navigator.onLine) {
      return
    }

    this.processing = true

    try {
      while (!this.paused && this.queue.length > 0 && navigator.onLine) {
        const current = this.queue[0]
        const uploaded = await this.uploadWithRetry(current)

        if (!uploaded) {
          break
        }

        this.queue.shift()
        await deleteChunkRecord(current.id).catch(() => {
          // Sent again after a refresh at worst
        })
        this.state.uploadedChunks += 1
        this.state.retrying = false
        this.state.lastError = null
        this.updatePendingState()
      }
    } finally {
      this.processing = false
      this.emit()
    }
  }

  private async uploadWithRetry(record: PersistedChunkRecord) {
    let attempts = record.attempts

    while (!this.paused && navigator.onLine) {
      try {
        const formData = new FormData()
        formData.append('chunk', record.chunkBlob, `chunk-${record.sequenceNumber}.webm`)
        formData.append('roomId', record.roomId)
        formData.append('sessionId', record.sessionId)
        formData.append('participantId', record.participantId)
        formData.append('participantName', record.participantName)
        formData.append('role', record.role)
        formData.append('trackType', record.trackType)
        formData.append('sequenceNumber', String(record.sequenceNumber))
        formData.append('timestamp', String(record.timestamp))
        formData.append('mimeType', record.mimeType)
        // If an earlier try arrived but its reply got lost, send the same piece again
        formData.append('replaceExisting', 'true')

        const response = await hostFetch(`${this.options.serverUrl}/api/uploads/chunk`, {
          method: 'POST',
          body: formData,
          signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
        })

        if (!response.ok) {
          const message = await parseErrorMessage(response)
          throw [400, 404, 413].includes(response.status) ? new PermanentUploadError(message) : new Error(message)
        }

        return true
      } catch (error) {
        attempts += 1
        record.attempts = attempts
        await tryPersist(record)

        this.state.failedChunks += 1
        this.state.retrying = true
        this.state.lastError = error instanceof Error ? error.message : 'Upload error'
        this.emit()

        if (error instanceof PermanentUploadError) {
          this.permanentError = error
          return false
        }

        const delay = Math.min(1000 * 2 ** Math.min(attempts, 6), 30000)
        await wait(delay)
      }
    }

    return false
  }
}
