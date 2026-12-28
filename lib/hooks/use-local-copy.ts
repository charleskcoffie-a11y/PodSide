'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { RecorderChunk } from './use-chunked-recorder'

export type LocalCopy = { url: string; fileName: string }

const toFileName = (title: string, mimeType: string) => {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}.${pad(now.getMinutes())}`
  const safeTitle = title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
  return `${safeTitle || 'Podside recording'} ${date}.${mimeType.includes('mp4') ? 'mp4' : 'webm'}`
}

const download = ({ url, fileName }: LocalCopy) => {
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
}

/** Collects the recording in the browser and saves it to the computer when it ends. */
export const useLocalCopy = () => {
  const chunksRef = useRef<Blob[]>([])
  const mimeTypeRef = useRef('')
  const urlRef = useRef<string | null>(null)
  const [localCopy, setLocalCopy] = useState<LocalCopy | null>(null)

  const reset = useCallback(() => {
    chunksRef.current = []
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current)
      urlRef.current = null
    }
    setLocalCopy(null)
  }, [])

  const add = useCallback(({ blob, mimeType }: RecorderChunk) => {
    chunksRef.current.push(blob)
    mimeTypeRef.current = mimeType
  }, [])

  const save = useCallback((title: string) => {
    if (chunksRef.current.length === 0) {
      return
    }

    const url = URL.createObjectURL(new Blob(chunksRef.current, { type: mimeTypeRef.current }))
    chunksRef.current = []
    urlRef.current = url
    const copy = { url, fileName: toFileName(title, mimeTypeRef.current) }
    setLocalCopy(copy)
    download(copy)
  }, [])

  useEffect(
    () => () => {
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current)
      }
    },
    [],
  )

  return { localCopy, reset, add, save }
}
