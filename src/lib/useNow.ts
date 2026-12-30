import { useEffect, useState } from 'react'

/** The time, every second, for a clock on screen. Whoever uses it is drawn again each second, so keep it small. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return now
}
