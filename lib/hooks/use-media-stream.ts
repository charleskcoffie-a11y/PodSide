'use client'

import { useCallback, useRef, useState } from 'react'

/** Asks for 1080p. Cameras that cannot do it give their best instead. */
export const cameraConstraints = (deviceId?: string): MediaTrackConstraints => ({
  ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
  width: { ideal: 1920 },
  height: { ideal: 1080 },
  frameRate: { ideal: 30 },
})

export const useMediaStream = () => {
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [error, setError] = useState<string | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const requestMedia = useCallback(async ({ cameraId, microphoneId }: { cameraId?: string; microphoneId?: string } = {}) => {
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: microphoneId ? { deviceId: { exact: microphoneId } } : true,
        video: cameraConstraints(cameraId),
      })

      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = media
      setStream(media)
      setError(null)
      return media
    } catch {
      setError('Camera/microphone permission was denied or unavailable.')
      return null
    }
  }, [])

  const stopMedia = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    setStream(null)
  }, [])

  return {
    stream,
    error,
    requestMedia,
    stopMedia,
  }
}
