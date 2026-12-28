'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { StreamMixer, recordingBitrates, type MixerParticipant, type MixerSettings } from '@/lib/mixer/stream-mixer'
import { useChunkedRecorder, type RecorderChunk } from './use-chunked-recorder'

export type UseMixedRecorderOptions = {
  isHost: boolean
  /** Everyone in the mix, in display order. Keep the same Map between changes. */
  participants: Map<string, MixerParticipant>
  settings: MixerSettings
  onChunk: (chunk: RecorderChunk) => Promise<void> | void
  onStop?: () => Promise<void> | void
}

/** Mixes all participants into one video in the host's browser, for both the preview and the recording. */
export const useMixedRecorder = ({ isHost, participants, settings, onChunk, onStop }: UseMixedRecorderOptions) => {
  const mixerRef = useRef<StreamMixer | null>(null)
  const [previewCanvas, setPreviewCanvas] = useState<HTMLCanvasElement | null>(null)
  const latestRef = useRef({ participants, settings })
  latestRef.current = { participants, settings }

  const { isRecording, elapsedSeconds, start: startRecorder, stop: stopRecorder } = useChunkedRecorder({
    onChunk,
    onStop,
  })

  const ensureMixer = useCallback(() => {
    if (!mixerRef.current) {
      mixerRef.current = new StreamMixer(latestRef.current.settings)
      setPreviewCanvas(mixerRef.current.canvas)
    }

    mixerRef.current.syncParticipants(latestRef.current.participants)
    return mixerRef.current
  }, [])

  // The preview starts with the first camera and stays until the host leaves the page
  useEffect(() => {
    if (isHost && (participants.size > 0 || mixerRef.current)) {
      ensureMixer()
    }
  }, [ensureMixer, isHost, participants])

  useEffect(() => {
    mixerRef.current?.setSettings(settings)
  }, [settings])

  useEffect(
    () => () => {
      mixerRef.current?.dispose()
      mixerRef.current = null
    },
    [],
  )

  const start = useCallback(
    async (chunkIntervalMs: number) => {
      if (!isHost) {
        throw new Error('Only the host can record the mixed stream')
      }

      const mixer = ensureMixer()
      try {
        await startRecorder(await mixer.startOutput(), chunkIntervalMs, recordingBitrates[latestRef.current.settings.resolution])
      } catch (error) {
        mixer.stopOutput()
        throw error
      }
    },
    [ensureMixer, isHost, startRecorder],
  )

  const stop = useCallback(() => {
    stopRecorder()
    mixerRef.current?.stopOutput()
  }, [stopRecorder])

  return { previewCanvas, isRecording, elapsedSeconds, start, stop }
}
