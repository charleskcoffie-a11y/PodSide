'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { StreamMixer, type StreamMixerLayout } from '@/lib/mixer/stream-mixer'
import { useChunkedRecorder, type RecorderChunk } from './use-chunked-recorder'

export type UseMixedRecorderOptions = {
  localStream: MediaStream | null
  remoteStreams: Map<string, { stream: MediaStream; name: string }> // participantId -> {stream, name}
  localParticipantId: string
  localParticipantName: string
  isHost: boolean
  layout?: StreamMixerLayout
  onChunk?: (chunk: RecorderChunk) => Promise<void> | void
  onStop?: () => Promise<void> | void
}

/**
 * Hook for mixing multiple participant streams and recording the combined output.
 * Only used on the host side.
 */
export const useMixedRecorder = ({
  localStream,
  remoteStreams,
  localParticipantId,
  localParticipantName,
  isHost,
  layout = 'side-by-side',
  onChunk,
  onStop,
}: UseMixedRecorderOptions) => {
  const mixerRef = useRef<StreamMixer | null>(null)
  const [currentLayout, setCurrentLayout] = useState<StreamMixerLayout>(layout)

  // Use the standard chunked recorder for the mixed stream
  const {
    isRecording,
    elapsedSeconds,
    start: startChunkedRecorder,
    stop: stopChunkedRecorder,
  } = useChunkedRecorder({
    onChunk: onChunk || (() => {}),
    onStop: onStop,
  })

  const participants = useMemo(() => {
    const next = new Map<string, { stream: MediaStream; name: string }>()
    if (localStream) {
      next.set(localParticipantId, { stream: localStream, name: localParticipantName })
    }
    for (const [participantId, remote] of remoteStreams.entries()) {
      next.set(participantId, remote)
    }
    return next
  }, [localParticipantId, localParticipantName, localStream, remoteStreams])
  const participantsRef = useRef(participants)
  participantsRef.current = participants

  // Guests may join or leave mid-recording: update the running mixer instead of replacing it
  useEffect(() => {
    mixerRef.current?.syncStreams(participants)
  }, [participants])

  const releaseMixer = useCallback(() => {
    mixerRef.current?.stop()
    mixerRef.current = null
  }, [])

  useEffect(() => releaseMixer, [releaseMixer])

  // Each recording gets its own mixer, so a second recording in the same room works
  const start = useCallback(
    async (chunkIntervalMs: number) => {
      if (!isHost) {
        throw new Error('Only the host can record the mixed stream')
      }

      releaseMixer()
      const mixer = new StreamMixer({ layout: currentLayout })
      mixerRef.current = mixer
      mixer.syncStreams(participantsRef.current)

      try {
        await startChunkedRecorder(await mixer.start(), chunkIntervalMs)
      } catch (error) {
        releaseMixer()
        throw error
      }
    },
    [currentLayout, isHost, releaseMixer, startChunkedRecorder],
  )

  // Stop recording
  const stop = useCallback(() => {
    stopChunkedRecorder()
    releaseMixer()
  }, [releaseMixer, stopChunkedRecorder])

  // Change layout at runtime
  const changeLayout = useCallback((newLayout: StreamMixerLayout) => {
    setCurrentLayout(newLayout)
    if (mixerRef.current) {
      mixerRef.current.setLayout(newLayout)
    }
  }, [])

  // Get RTT from peer connection and set latency buffer
  const setLatencyFromRTT = useCallback(async (rttMs: number) => {
    if (mixerRef.current) {
      await mixerRef.current.measureAndSetLatency(rttMs)
    }
  }, [])

  return {
    mixerReady: isHost,
    isRecording,
    elapsedSeconds,
    start,
    stop,
    changeLayout,
    currentLayout,
    setLatencyFromRTT,
  }
}
