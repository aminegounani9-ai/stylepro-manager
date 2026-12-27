import { useCallback, useEffect, useState } from 'react'
import { featureError, isMissingFeature } from './lib/featureErrors'

/** Loads a panel's data, and tells "the database update is missing" apart from a real failure. */
export function useFeatureData<T>(load: () => Promise<T>, initial: T) {
  const [data, setData] = useState<T>(initial)
  const [loading, setLoading] = useState(true)
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState('')
  const reload = useCallback(async () => {
    setLoading(true)
    try {
      setData(await load())
      setMissing(false)
      setError('')
    } catch (cause) {
      setMissing(isMissingFeature(cause))
      setError(featureError(cause, 'Chargement impossible.'))
    } finally { setLoading(false) }
  }, [load])
  useEffect(() => {
    const timer = window.setTimeout(() => { void reload() }, 0)
    return () => window.clearTimeout(timer)
  }, [reload])
  return { data, loading, missing, error, setError, reload }
}
