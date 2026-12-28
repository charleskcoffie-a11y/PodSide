export type SaveChunkInput = {
  roomCode: string
  sessionId: string
  participantId: string
  trackType: string
  sequenceNumber: number
  extension: string
  buffer: Buffer
}

export type SaveChunkResult = {
  absolutePath: string
  relativePath: string
  fileName: string
}

export type WriteManifestInput = {
  roomCode: string
  sessionId: string
  manifest: object
}

export type WriteManifestResult = {
  absolutePath: string
  relativePath: string
}

export type WriteCombinedTrackInput = {
  roomCode: string
  sessionId: string
  participantId: string
  trackType: string
  extension: string
  /** Saved chunk paths, in order */
  chunkPaths: string[]
}

export type WriteCombinedTrackResult = {
  sizeBytes: number
  absolutePath: string
  relativePath: string
}

export interface RecordingStorageAdapter {
  saveChunk(input: SaveChunkInput): Promise<SaveChunkResult>
  writeManifest(input: WriteManifestInput): Promise<WriteManifestResult>
  writeCombinedTrack(input: WriteCombinedTrackInput): Promise<WriteCombinedTrackResult>
  deleteRelativeFile(relativePath: string): Promise<void>
  deleteSessionFiles(input: { roomCode: string; sessionId: string }): Promise<void>
}

// TODO: Add S3 adapter implementation with multipart uploads and resumable chunk commits.
