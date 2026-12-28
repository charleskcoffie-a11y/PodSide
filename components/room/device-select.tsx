export const selectClass =
  'mt-2 w-full rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-sm text-slate-100 disabled:opacity-60'

type Props = {
  label: string
  devices: MediaDeviceInfo[]
  value: string
  onChange: (deviceId: string) => void
  disabled?: boolean
  /** Shown when there is nothing to choose, or as the "no device" choice */
  emptyLabel?: string
  allowNone?: boolean
}

export const DeviceSelect = ({
  label,
  devices,
  value,
  onChange,
  disabled = false,
  emptyLabel = 'Enable camera and mic first',
  allowNone = false,
}: Props) => (
  <label className="block">
    {label}
    <select
      aria-label={label}
      className={selectClass}
      value={value}
      disabled={disabled || devices.length === 0}
      onChange={(event) => onChange(event.target.value)}
    >
      {allowNone || devices.length === 0 ? <option value="">{emptyLabel}</option> : null}
      {devices.map((device, index) => (
        <option key={device.deviceId} value={device.deviceId}>
          {device.label || `${label} ${index + 1}`}
        </option>
      ))}
    </select>
  </label>
)
