'use client'

import { useEffect, useRef } from 'react'
import { DeviceSelect, selectClass } from '@/components/room/device-select'
import { SoundMeter } from '@/components/room/sound-meter'
import type { MixerResolution, StreamMixerLayout } from '@/lib/mixer/stream-mixer'

export type FocusChoice = 'auto' | 'host' | 'second' | 'guest'

export type StudioSettings = {
  resolution: MixerResolution
  focus: FocusChoice
  secondName: string
  secondSubtitle: string
  layout: StreamMixerLayout
  showNames: boolean
  hostSubtitle: string
  guestSubtitle: string
  title: string
  showTitle: boolean
  saveLocalCopy: boolean
}

const layouts: { value: StreamMixerLayout; label: string }[] = [
  { value: 'side-by-side', label: 'Side by side' },
  { value: 'framed', label: 'Framed' },
  { value: 'speaker-focus', label: 'Speaker focus' },
]

type Props = {
  canvas: HTMLCanvasElement | null
  settings: StudioSettings
  onChange: (changes: Partial<StudioSettings>) => void
  isRecording: boolean
  cameras: MediaDeviceInfo[]
  mainCameraId: string
  onMainCameraChange: (deviceId: string) => void
  microphones: MediaDeviceInfo[]
  microphoneId: string
  onMicrophoneChange: (deviceId: string) => void
  /** The main camera and microphone cannot change once the guest may be receiving them */
  areMainDevicesLocked: boolean
  secondCameraId: string
  secondCameraError: string | null
  onSecondCameraChange: (deviceId: string) => void
  localStream: MediaStream | null
  guestStream: MediaStream | null
}

const focusChoices: { value: FocusChoice; label: string }[] = [
  { value: 'auto', label: 'Whoever is talking' },
  { value: 'host', label: 'Main camera' },
  { value: 'second', label: 'Second camera' },
  { value: 'guest', label: 'Guest' },
]

export const RecordingPreview = ({
  canvas,
  settings,
  onChange,
  isRecording,
  cameras,
  mainCameraId,
  onMainCameraChange,
  microphones,
  microphoneId,
  onMicrophoneChange,
  areMainDevicesLocked,
  localStream,
  guestStream,
  secondCameraId,
  secondCameraError,
  onSecondCameraChange,
}: Props) => {
  const frameRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!canvas) {
      return
    }

    canvas.className = 'h-full w-full'
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', 'Live preview of the recording')
    frameRef.current?.replaceChildren(canvas)
    return () => canvas.remove()
  }, [canvas])

  const toggles = [
    { key: 'showTitle', label: 'Show title' },
    { key: 'showNames', label: 'Show names' },
    { key: 'saveLocalCopy', label: 'Save a copy to this computer', locked: isRecording },
  ] as const

  return (
    <article className="rounded-2xl border border-white/10 bg-slate-900/70 p-5 shadow-glass">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-white">Recording preview</h2>
        <p className={isRecording ? 'text-sm font-semibold text-rose-300' : 'text-sm text-slate-400'}>
          {isRecording ? '● Recording this picture' : 'Not recording yet'}
        </p>
      </div>

      <div className="mt-3 grid gap-5 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-4 self-start">
          <div className="relative aspect-video overflow-hidden rounded-xl bg-slate-950">
            <div ref={frameRef} className="h-full w-full" />
            {canvas ? null : (
              <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-slate-400">
                Enable your camera to see the preview.
              </p>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <SoundMeter label="Your microphone" stream={localStream} />
            <SoundMeter label="Guest's sound" stream={guestStream} />
          </div>
        </div>

        <div className="space-y-4">
          <fieldset>
            <legend className="text-sm font-medium text-slate-200">Layout</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {layouts.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={settings.layout === value}
                  onClick={() => onChange({ layout: value })}
                  className={`rounded-xl px-3 py-2 text-sm font-medium text-white transition-colors ${
                    settings.layout === value ? 'bg-brand-600' : 'bg-slate-800 hover:bg-slate-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>

          {settings.layout === 'speaker-focus' ? (
            <label className="block">
              Full screen
              <select
                aria-label="Full screen"
                className={selectClass}
                value={settings.focus}
                onChange={(event) => onChange({ focus: event.target.value as FocusChoice })}
              >
                {focusChoices
                  .filter(({ value }) => value !== 'second' || secondCameraId)
                  .map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
              </select>
            </label>
          ) : null}

          <label className="block">
            Episode title
            <input
              value={settings.title}
              onChange={(event) => onChange({ title: event.target.value })}
              placeholder="Shown at the top left"
              maxLength={100}
            />
          </label>
          <label className="block">
            Your role or title
            <input
              value={settings.hostSubtitle}
              onChange={(event) => onChange({ hostSubtitle: event.target.value })}
              placeholder="Shown under your name"
              maxLength={80}
            />
          </label>
          <label className="block">
            Guest&apos;s role or title
            <input
              value={settings.guestSubtitle}
              onChange={(event) => onChange({ guestSubtitle: event.target.value })}
              placeholder="Shown under their name"
              maxLength={80}
            />
          </label>

          {secondCameraId ? (
            <>
              <label className="block">
                Name on second camera
                <input
                  value={settings.secondName}
                  onChange={(event) => onChange({ secondName: event.target.value })}
                  placeholder="Leave empty for no banner"
                  maxLength={80}
                />
              </label>
              <label className="block">
                Second camera role or title
                <input
                  value={settings.secondSubtitle}
                  onChange={(event) => onChange({ secondSubtitle: event.target.value })}
                  placeholder="Shown under that name"
                  maxLength={80}
                />
              </label>
            </>
          ) : null}

          <div className="space-y-2">
            {toggles.map((toggle) => (
              <label key={toggle.key} className="flex items-center gap-2 space-y-0">
                <input
                  type="checkbox"
                  className="h-4 w-4 shrink-0 accent-brand-500"
                  style={{ width: '1rem' }}
                  checked={settings[toggle.key]}
                  disabled={'locked' in toggle && toggle.locked}
                  onChange={(event) => onChange({ [toggle.key]: event.target.checked })}
                />
                {toggle.label}
              </label>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-4 border-t border-white/10 pt-4 sm:grid-cols-2 lg:grid-cols-4">
        <DeviceSelect
          label="Microphone"
          devices={microphones}
          value={microphoneId}
          disabled={areMainDevicesLocked}
          onChange={onMicrophoneChange}
        />
        <DeviceSelect
          label="Main camera"
          devices={cameras.filter((camera) => camera.deviceId !== secondCameraId)}
          value={mainCameraId}
          disabled={areMainDevicesLocked}
          onChange={onMainCameraChange}
        />
        <DeviceSelect
          label="Second camera"
          devices={cameras.filter((camera) => camera.deviceId !== mainCameraId)}
          value={secondCameraId}
          allowNone
          emptyLabel={cameras.length === 1 ? 'Connect another camera' : 'None'}
          onChange={onSecondCameraChange}
        />

        <label className="block">
          Recording quality
          <select
            aria-label="Recording quality"
            className={selectClass}
            value={settings.resolution}
            disabled={isRecording}
            onChange={(event) => onChange({ resolution: event.target.value as MixerResolution })}
          >
            <option value="1080p">1080p (about 2.7 GB per hour)</option>
            <option value="720p">720p (about 1.4 GB per hour)</option>
          </select>
        </label>
      </div>

      {areMainDevicesLocked ? (
        <p className="mt-2 text-xs text-slate-400">To change the microphone or main camera, stop recording and leave the room first.</p>
      ) : null}
      {secondCameraError ? <p className="mt-2 text-sm text-rose-300">{secondCameraError}</p> : null}
    </article>
  )
}
