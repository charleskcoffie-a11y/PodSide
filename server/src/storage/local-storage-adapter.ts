import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { sanitizeSegment } from '../utils/identifiers.js'
import {
  type RecordingStorageAdapter,
  type WriteCombinedTrackInput,
  type WriteCombinedTrackResult,
  type SaveChunkInput,
  type SaveChunkResult,
  type WriteManifestInput,
  type WriteManifestResult,
} from './storage-adapter.js'

const toPosix = (value: string) => value.replace(/\\/g, '/')

export class LocalRecordingStorageAdapter implements RecordingStorageAdapter {
  constructor(private readonly baseDirectory: string) {}

  async saveChunk(input: SaveChunkInput): Promise<SaveChunkResult> {
    const folder = path.join(
      this.baseDirectory,
      sanitizeSegment(input.roomCode),
      sanitizeSegment(input.sessionId),
      sanitizeSegment(input.participantId),
      sanitizeSegment(input.trackType),
    )

    await mkdir(folder, { recursive: true })

    const fileName = `chunk-${String(input.sequenceNumber).padStart(5, '0')}${input.extension}`
    const absolutePath = path.join(folder, fileName)
    await writeFile(absolutePath, input.buffer)

    return {
      absolutePath,
      relativePath: toPosix(path.relative(this.baseDirectory, absolutePath)),
      fileName,
    }
  }

  async writeManifest(input: WriteManifestInput): Promise<WriteManifestResult> {
    const folder = path.join(
      this.baseDirectory,
      sanitizeSegment(input.roomCode),
      sanitizeSegment(input.sessionId),
    )

    await mkdir(folder, { recursive: true })

    const absolutePath = path.join(folder, 'manifest.json')
    await writeFile(absolutePath, JSON.stringify(input.manifest, null, 2), 'utf-8')

    return {
      absolutePath,
      relativePath: toPosix(path.relative(this.baseDirectory, absolutePath)),
    }
  }

  async writeCombinedTrack(input: WriteCombinedTrackInput): Promise<WriteCombinedTrackResult> {
    const folder = path.join(
      this.baseDirectory,
      sanitizeSegment(input.roomCode),
      sanitizeSegment(input.sessionId),
      sanitizeSegment(input.participantId),
      sanitizeSegment(input.trackType),
    )

    await mkdir(folder, { recursive: true })

    const absolutePath = path.join(folder, `final-raw${input.extension}`)
    const partialPath = `${absolutePath}.partial`

    // Copied piece by piece: a long recording can be larger than the server's memory
    await rm(partialPath, { force: true })
    for (const chunkPath of input.chunkPaths) {
      await pipeline(
        createReadStream(path.join(this.baseDirectory, chunkPath)),
        createWriteStream(partialPath, { flags: 'a' }),
      )
    }
    await rename(partialPath, absolutePath)

    return {
      sizeBytes: (await stat(absolutePath)).size,
      absolutePath,
      relativePath: toPosix(path.relative(this.baseDirectory, absolutePath)),
    }
  }

  async deleteRelativeFile(relativePath: string): Promise<void> {
    const absolutePath = path.join(this.baseDirectory, relativePath)
    await rm(absolutePath, { force: true })
  }

  async deleteSessionFiles({ roomCode, sessionId }: { roomCode: string; sessionId: string }): Promise<void> {
    const folder = path.join(this.baseDirectory, sanitizeSegment(roomCode), sanitizeSegment(sessionId))
    // Never remove anything above a single session's folder
    if (path.relative(this.baseDirectory, folder).split(path.sep).length !== 2) {
      throw new Error('Invalid recording folder.')
    }

    await rm(folder, { recursive: true, force: true })
  }
}
