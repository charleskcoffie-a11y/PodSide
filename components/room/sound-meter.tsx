'use client'

import { useEffect, useRef, useState } from 'react'

const QUIET_DB = -55
const QUIET_WARNING_MS = 4000

type Props = {
  label: string
  stream: MediaStream | null
}

/** Shows how loud a microphone is, and warns when nothing is coming through. */
export const SoundMeter = ({ label, stream }: Props) => {
  const barRef = useRef<HTMLDivElement | null>(null)
  const [isQuiet, setIsQuiet] = useState(false)
  const hasSound = Boolean(stream?.getAudioTracks().length)

  useEffect(() => {
    setIsQuiet(false)
    if (!stream || !hasSound) {
      return
    }

    const audioContext = new AudioContext()
    const source = audioContext.createMediaStreamSource(stream)
    const analyser = audioContext.createAnalyser()
    analyser.fftSize = 2048
    source.connect(analyser)
    void audioContext.resume().catch(() => {
      // Starts with the next click on the page
    })

    const samples = new Float32Array(analyser.fftSize)
    let lastHeardAt = performance.now()
    const timer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(samples)
      const energy = samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length
      const level = 10 * Math.log10(energy)

      if (barRef.current) {
        barRef.current.style.width = `${Math.min(100, Math.max(0, ((level + 60) / 60) * 100))}%`
        barRef.current.style.backgroundColor = level > -8 ? '#fb7185' : '#34d399'
      }

      if (level > QUIET_DB) {
        lastHeardAt = performance.now()
      }
      setIsQuiet(performance.now() - lastHeardAt > QUIET_WARNING_MS)
    }, 80)

    return () => {
      window.clearInterval(timer)
      source.disconnect()
      void audioContext.close()
    }
  }, [hasSound, stream])

  return (
    <div className="text-sm">
      <p className="font-medium text-slate-200">{label}</p>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-800">
        {hasSound ? <div ref={barRef} className="h-full rounded-full" style={{ width: 0 }} /> : null}
      </div>
      <p className={`mt-1 text-xs ${isQuiet ? 'text-amber-300' : 'text-slate-400'}`}>
        {!hasSound
          ? 'Not connected'
          : isQuiet
            ? 'No sound. Say something, and check the right microphone is chosen and not muted.'
            : 'Red means too loud'}
      </p>
    </div>
  )
}
