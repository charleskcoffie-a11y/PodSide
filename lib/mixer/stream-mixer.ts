'use client'

export type StreamMixerLayout = 'side-by-side' | 'framed' | 'speaker-focus'

export type MixerParticipant = {
  stream: MediaStream
  name: string
  /** Second line of the name banner, such as a role */
  subtitle: string
}

export type MixerResolution = '1080p' | '720p'

/** Video bits per second: 1080p is about 2.7 GB per hour, 720p about 1.4 GB. */
export const recordingBitrates: Record<MixerResolution, number> = { '1080p': 6_000_000, '720p': 3_000_000 }

export type MixerSettings = {
  resolution: MixerResolution
  /** Who fills the screen in speaker focus. null follows whoever is talking. */
  focusId: string | null
  layout: StreamMixerLayout
  showNames: boolean
  /** Shown at the top left. Empty hides it. */
  title: string
}

type Source = MixerParticipant & {
  video: HTMLVideoElement
  audioNode: MediaStreamAudioSourceNode | null
  analyser: AnalyserNode | null
}

type Box = { x: number; y: number; width: number; height: number }

// Layouts are measured on a 1280x720 grid and scaled to the chosen resolution
const WIDTH = 1280
const HEIGHT = 720
const FRAME_RATE = 30
const GAP = 24
const TITLE_HEIGHT = 80
const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
const ACCENT = '#8b5cf6'

const SPEAKING_LEVEL_DB = -45
const SPEAKER_LEAD_DB = 6
const SPEAKER_HOLD_MS = 700

/**
 * Timers and animation frames slow down or stop when the host switches tabs, which would freeze
 * the recording. Timers inside a worker keep running.
 */
const startFrameTimer = (onFrame: () => void) => {
  // The worker waits for each frame to finish, so a slow computer skips frames instead of falling behind
  const script = `
    let busy = false
    onmessage = () => { busy = false }
    setInterval(() => { if (!busy) { busy = true; postMessage(0) } }, ${1000 / FRAME_RATE})`
  const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }))
  const worker = new Worker(url)
  URL.revokeObjectURL(url)
  worker.onmessage = () => {
    try {
      onFrame()
    } finally {
      worker.postMessage(0)
    }
  }
  return () => worker.terminate()
}

/**
 * Combines all participants into one picture and one soundtrack. The canvas is drawn all the time,
 * so what the host sees in the preview is exactly what gets recorded.
 */
export class StreamMixer {
  readonly canvas = document.createElement('canvas')
  private readonly ctx: CanvasRenderingContext2D
  private readonly audioContext = new AudioContext()
  private readonly sources = new Map<string, Source>()
  private readonly stopFrameTimer: () => void
  private output: { stream: MediaStream; audio: MediaStreamAudioDestinationNode } | null = null
  private speakerId: string | null = null
  private candidate: { id: string; since: number } | null = null

  constructor(private settings: MixerSettings) {
    const ctx = this.canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Could not get canvas 2D context')
    }
    this.ctx = ctx
    this.applyResolution()
    this.stopFrameTimer = startFrameTimer(() => this.drawFrame())
  }

  setSettings(settings: MixerSettings) {
    this.settings = settings
    this.applyResolution()
  }

  private applyResolution() {
    const height = this.settings.resolution === '1080p' ? 1080 : 720
    // Changing the size mid-recording could break the file
    if (this.canvas.height !== height && !this.output) {
      this.canvas.width = (height * 16) / 9
      this.canvas.height = height
    }
  }

  /** Match the mix to the given participants, without interrupting the output. */
  syncParticipants(participants: Map<string, MixerParticipant>) {
    for (const [id, source] of [...this.sources]) {
      if (participants.get(id)?.stream !== source.stream) {
        this.removeSource(id)
      }
    }

    for (const [id, participant] of participants) {
      const existing = this.sources.get(id)
      if (existing) {
        existing.name = participant.name
        existing.subtitle = participant.subtitle
      } else {
        this.addSource(id, participant)
      }
    }
  }

  /** Start a new output for recording. */
  async startOutput() {
    this.stopOutput()
    if (this.audioContext.state === 'suspended') {
      await this.audioContext.resume()
    }

    const audio = this.audioContext.createMediaStreamDestination()
    for (const source of this.sources.values()) {
      source.audioNode?.connect(audio)
    }

    const stream = new MediaStream([
      ...this.canvas.captureStream(FRAME_RATE).getVideoTracks(),
      ...audio.stream.getAudioTracks(),
    ])
    this.output = { stream, audio }
    return stream
  }

  /** End the recording output. The preview carries on. */
  stopOutput() {
    if (!this.output) {
      return
    }

    for (const source of this.sources.values()) {
      source.audioNode?.disconnect(this.output.audio)
    }
    this.output.stream.getTracks().forEach((track) => track.stop())
    this.output = null
    this.applyResolution()
  }

  dispose() {
    this.stopOutput()
    this.stopFrameTimer()
    for (const id of [...this.sources.keys()]) {
      this.removeSource(id)
    }
    void this.audioContext.close()
  }

  private addSource(id: string, participant: MixerParticipant) {
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.autoplay = true
    video.srcObject = participant.stream
    void video.play().catch(() => {
      // Autoplay starts it once the stream has data
    })

    let audioNode: MediaStreamAudioSourceNode | null = null
    let analyser: AnalyserNode | null = null
    if (participant.stream.getAudioTracks().length > 0) {
      audioNode = this.audioContext.createMediaStreamSource(participant.stream)
      analyser = this.audioContext.createAnalyser()
      analyser.fftSize = 1024
      audioNode.connect(analyser)

      // Someone who joins mid-recording is heard right away
      if (this.output) {
        audioNode.connect(this.output.audio)
      }
      void this.audioContext.resume().catch(() => {
        // startOutput tries again from the host's click
      })
    }

    this.sources.set(id, { ...participant, video, audioNode, analyser })
  }

  private removeSource(id: string) {
    const source = this.sources.get(id)
    if (!source) {
      return
    }

    source.audioNode?.disconnect()
    source.video.srcObject = null
    this.sources.delete(id)
  }

  private levelOf(source: Source) {
    if (!source.analyser) {
      return -Infinity
    }

    const samples = new Float32Array(source.analyser.fftSize)
    source.analyser.getFloatTimeDomainData(samples)
    const energy = samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length
    return 10 * Math.log10(energy)
  }

  /** Switch only after someone has been clearly the loudest for a moment, so a cough does not cut the shot. */
  private updateSpeaker() {
    if (!this.speakerId || !this.sources.has(this.speakerId)) {
      this.speakerId = this.sources.keys().next().value ?? null
    }

    const current = this.speakerId ? this.sources.get(this.speakerId) : undefined
    if (!current) {
      return
    }

    const threshold = Math.max(SPEAKING_LEVEL_DB, this.levelOf(current) + SPEAKER_LEAD_DB)
    const loudest = [...this.sources]
      .filter(([id]) => id !== this.speakerId)
      .map(([id, source]) => ({ id, level: this.levelOf(source) }))
      .sort((first, second) => second.level - first.level)[0]

    if (!loudest || loudest.level < threshold) {
      this.candidate = null
      return
    }

    const now = performance.now()
    if (this.candidate?.id !== loudest.id) {
      this.candidate = { id: loudest.id, since: now }
    } else if (now - this.candidate.since >= SPEAKER_HOLD_MS) {
      this.speakerId = loudest.id
      this.candidate = null
    }
  }

  private drawFrame() {
    const { ctx } = this
    const scale = this.canvas.height / HEIGHT
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.imageSmoothingQuality = 'high'
    ctx.fillStyle = '#0b0f1a'
    ctx.fillRect(0, 0, WIDTH, HEIGHT)

    this.updateSpeaker()
    const sources = [...this.sources.values()]

    if (this.settings.layout === 'speaker-focus') {
      this.drawSpeakerFocus(sources)
    } else if (this.settings.layout === 'framed') {
      this.drawFramed(sources)
    } else {
      const width = WIDTH / Math.max(1, sources.length)
      sources.forEach((source, index) => this.drawSource(source, { x: index * width, y: 0, width, height: HEIGHT }))
    }

    this.drawTitle()
  }

  /** Everyone in a widescreen frame with a margin around it: up to two per row. */
  private drawFramed(sources: Source[]) {
    const columns = Math.min(2, Math.max(1, sources.length))
    const rows = Math.max(1, Math.ceil(sources.length / columns))
    // The title gets its own strip, so it never covers a face
    const header = this.settings.title.trim() ? TITLE_HEIGHT : 0
    const availableHeight = HEIGHT - header
    const width = Math.min(
      (WIDTH - GAP * (columns + 1)) / columns,
      (((availableHeight - GAP * (rows + 1)) / rows) * 16) / 9,
    )
    const height = (width * 9) / 16
    const top = header + (availableHeight - height * rows - GAP * (rows - 1)) / 2

    sources.forEach((source, index) => {
      const row = Math.floor(index / columns)
      const inRow = Math.min(columns, sources.length - row * columns)
      const left = (WIDTH - width * inRow - GAP * (inRow - 1)) / 2
      const box = { x: left + (index % columns) * (width + GAP), y: top + row * (height + GAP), width, height }
      this.drawSource(source, box, 14)
    })
  }

  private drawSpeakerFocus(sources: Source[]) {
    const { focusId } = this.settings
    const chosen = focusId ? this.sources.get(focusId) : undefined
    const speaker = chosen || (this.speakerId && this.sources.get(this.speakerId)) || sources[0]
    if (!speaker) {
      return
    }

    this.drawSource(speaker, { x: 0, y: 0, width: WIDTH, height: HEIGHT })

    const width = WIDTH / 4
    const height = (width * 9) / 16
    sources
      .filter((source) => source !== speaker)
      .forEach((source, index) => {
        const box = { x: WIDTH - width - GAP, y: GAP + index * (height + GAP), width, height }
        this.drawSource(source, box, 10)
        this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)'
        this.ctx.lineWidth = 2
        this.ctx.beginPath()
        this.ctx.roundRect(box.x, box.y, box.width, box.height, 10)
        this.ctx.stroke()
      })
  }

  /** Fill the box without stretching: the picture is cropped evenly instead. */
  private drawSource(source: Source, box: Box, radius = 0) {
    const { ctx } = this
    const { video } = source

    ctx.save()
    ctx.beginPath()
    ctx.roundRect(box.x, box.y, box.width, box.height, radius)
    ctx.clip()
    ctx.fillStyle = '#1e293b'
    ctx.fillRect(box.x, box.y, box.width, box.height)

    if (video.readyState >= video.HAVE_CURRENT_DATA && video.videoWidth > 0) {
      const scale = Math.max(box.width / video.videoWidth, box.height / video.videoHeight)
      const cropWidth = box.width / scale
      const cropHeight = box.height / scale
      ctx.drawImage(
        video,
        (video.videoWidth - cropWidth) / 2,
        (video.videoHeight - cropHeight) / 2,
        cropWidth,
        cropHeight,
        box.x,
        box.y,
        box.width,
        box.height,
      )
    }

    if (this.settings.showNames) {
      this.drawNameBanner(source, box)
    }
    ctx.restore()
  }

  private drawNameBanner({ name, subtitle }: Source, box: Box) {
    const isSmall = box.width < 400
    const nameSize = isSmall ? 17 : 30
    const subtitleSize = isSmall ? 13 : 20
    const padding = isSmall ? 8 : 16
    const margin = isSmall ? 8 : 28

    this.drawBanner(
      [
        { text: name, font: `700 ${nameSize}px ${FONT}`, size: nameSize, color: '#ffffff' },
        { text: subtitle, font: `500 ${subtitleSize}px ${FONT}`, size: subtitleSize, color: '#ddd6fe' },
      ],
      { x: box.x + margin, bottom: box.y + box.height - margin, maxWidth: box.width - margin * 2, padding },
    )
  }

  private drawTitle() {
    const size = 30
    const padding = 14
    this.drawBanner([{ text: this.settings.title, font: `700 ${size}px ${FONT}`, size, color: '#ffffff' }], {
      x: GAP,
      bottom: GAP + Math.round(size * 1.3) + padding * 2,
      // Leaves room for the small picture in speaker focus
      maxWidth: this.settings.layout === 'speaker-focus' ? WIDTH * 0.7 : WIDTH - GAP * 2,
      padding,
    })
  }

  private drawBanner(
    lines: { text: string; font: string; size: number; color: string }[],
    { x, bottom, maxWidth, padding }: { x: number; bottom: number; maxWidth: number; padding: number },
  ) {
    const { ctx } = this
    const accentWidth = 6
    const textWidth = maxWidth - padding * 2 - accentWidth

    const fitted = lines
      .filter((line) => line.text.trim())
      .map((line) => {
        ctx.font = line.font
        const text = this.fitText(line.text.trim(), textWidth)
        return { ...line, text, width: ctx.measureText(text).width, height: Math.round(line.size * 1.3) }
      })
    if (fitted.length === 0) {
      return
    }

    const width = Math.max(...fitted.map((line) => line.width)) + padding * 2 + accentWidth
    const height = fitted.reduce((sum, line) => sum + line.height, 0) + padding * 2
    const top = bottom - height

    ctx.save()
    ctx.beginPath()
    ctx.roundRect(x, top, width, height, 8)
    ctx.clip()
    ctx.fillStyle = 'rgba(11, 15, 26, 0.82)'
    ctx.fillRect(x, top, width, height)
    ctx.fillStyle = ACCENT
    ctx.fillRect(x, top, accentWidth, height)

    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    let y = top + padding
    for (const line of fitted) {
      ctx.font = line.font
      ctx.fillStyle = line.color
      ctx.fillText(line.text, x + accentWidth + padding, y + line.height / 2)
      y += line.height
    }
    ctx.restore()
  }

  private fitText(text: string, maxWidth: number) {
    if (this.ctx.measureText(text).width <= maxWidth) {
      return text
    }

    const characters = [...text]
    while (characters.length > 0 && this.ctx.measureText(`${characters.join('')}…`).width > maxWidth) {
      characters.pop()
    }
    return `${characters.join('').trimEnd()}…`
  }
}
