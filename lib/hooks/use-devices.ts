'use client'

import { useEffect, useState } from 'react'

type Devices = { cameras: MediaDeviceInfo[]; microphones: MediaDeviceInfo[] }

/** Cameras and microphones on this computer. Browsers only name them once access is allowed. */
export const useDevices = (hasAccess: boolean) => {
  const [devices, setDevices] = useState<Devices>({ cameras: [], microphones: [] })

  useEffect(() => {
    if (!hasAccess) {
      return
    }

    const refresh = async () => {
      const found = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.deviceId)
      setDevices({
        cameras: found.filter((device) => device.kind === 'videoinput'),
        // "communications" is Windows' duplicate entry for one of the other microphones
        microphones: found.filter((device) => device.kind === 'audioinput' && device.deviceId !== 'communications'),
      })
    }

    void refresh()
    const onChange = () => void refresh()
    navigator.mediaDevices.addEventListener('devicechange', onChange)
    return () => navigator.mediaDevices.removeEventListener('devicechange', onChange)
  }, [hasAccess])

  return devices
}
