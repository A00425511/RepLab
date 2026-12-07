import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from '../services/trainingService.js'

// Loads data from a service function and exposes loading/error/reload.
// Re-fetches when `key` changes (use a string describing the loader's inputs)
// or when reload() is called.
export function useApi(loader, key = '', { clearOnChange = false } = {}) {
  const loaderRef = useRef(loader)
  useEffect(() => { loaderRef.current = loader })
  const [state, setState] = useState({ data: null, loading: true, error: '', key: null, tick: -1 })
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let active = true
    loaderRef.current()
      .then((data) => active && setState({ data, loading: false, error: '', key, tick }))
      .catch((e) => active && setState({ data: null, loading: false, error: errorMessage(e, 'Could not load data.'), key, tick }))
    return () => { active = false }
  }, [key, tick])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  // Opt in on pages where displaying the previous filter's results is misleading.
  if (clearOnChange && (state.key !== key || state.tick !== tick)) {
    return { data: null, loading: true, error: '', reload }
  }
  return { data: state.data, loading: state.loading, error: state.error, reload }
}
