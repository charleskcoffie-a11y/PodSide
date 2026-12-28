'use client'

import { useEffect, useState } from 'react'

/** Cameras on this computer. Browsers only name them once camera access is allowed. */
export const useCameraList = (hasAccess: boolean) => {
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([])

  useEffect(() => {
    if (!hasAccess) {
      return
    }

    const refresh = async () => {
      const devices = await navigator.mediaDevices.enumerateDevices()
      setCameras(devices.filter((device) => device.kind === 'videoinput' && device.deviceId))
    }

    void refresh()
    const onChange = () => void refresh()
    navigator.mediaDevices.addEventListener('devicechange', onChange)
    return () => navigator.mediaDevices.removeEventListener('devicechange', onChange)
  }, [hasAccess])

  return cameras
}
