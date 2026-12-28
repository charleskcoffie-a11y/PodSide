'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { deleteSession } from '@/lib/api-client'

type Props = {
  sessionId: string
  name: string
  onDeleted: () => void
}

export const DeleteRecordingButton = ({ sessionId, name, onDeleted }: Props) => {
  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState('')

  const onClick = async () => {
    if (!window.confirm(`Delete "${name}" and its files from the server? This cannot be undone.`)) {
      return
    }

    setIsDeleting(true)
    setError('')
    try {
      await deleteSession(sessionId)
      onDeleted()
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Could not delete the recording')
      setIsDeleting(false)
    }
  }

  return (
    <>
      <Button type="button" variant="danger" onClick={() => void onClick()} disabled={isDeleting}>
        {isDeleting ? 'Deleting...' : 'Delete'}
      </Button>
      {error ? <p role="alert" className="w-full text-sm text-rose-300">{error}</p> : null}
    </>
  )
}
