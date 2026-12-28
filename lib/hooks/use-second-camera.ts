'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { cameraConstraints } from './use-media-stream'

/** A second camera connected to the host's computer. Picture only: sound comes from the main microphone. */
export const useSecondCamera = () => {
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [deviceId, setDeviceId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const requestRef = useRef(0)

  const release = useCallback(() => {
    requestRef.current += 1
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
  }, [])

  const select = useCallback(
    async (nextDeviceId: string) => {
      release()
      setStream(null)
      setError(null)
      setDeviceId(nextDeviceId)
      if (!nextDeviceId) {
        return
      }

      const request = requestRef.current
      try {
        const media = await navigator.mediaDevices.getUserMedia({ video: cameraConstraints(nextDeviceId) })
        if (request !== requestRef.current) {
          media.getTracks().forEach((track) => track.stop())
          return
        }

        media.getVideoTracks()[0]?.addEventListener('ended', () => {
          if (streamRef.current === media) {
            release()
            setStream(null)
            setDeviceId('')
            setError('The second camera was disconnected.')
          }
        })
        streamRef.current = media
        setStream(media)
      } catch {
        if (request === requestRef.current) {
          setDeviceId('')
          setError('Could not open the second camera. Close other apps using it, or try a different USB port.')
        }
      }
    },
    [release],
  )

  useEffect(() => release, [release])

  return { stream, deviceId, error, select }
}
