'use client'

import { clearHostToken, useHostToken } from '@/lib/auth'

export const LogoutButton = () =>
  useHostToken() ? (
    <button type="button" onClick={clearHostToken}>
      Log out
    </button>
  ) : null
