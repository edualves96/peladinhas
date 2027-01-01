import { useEffect, useMemo, useState } from 'react'

// The Coach's answers, written out word by word. The whole answer is already here: only what shows grows.

/** Between one word and the next, in milliseconds. */
const WORD = 45
/** No answer takes longer than this, however long it is. */
const LONGEST = 4000

/** With the spaces and the line breaks after each word. */
export const wordsOf = (text: string) => text.match(/\S+\s*/g) ?? []
export const paceOf = (words: number) => Math.min(WORD, LONGEST / Math.max(words, 1))
/** The first one shows at once. */
export const wordsBy = (elapsed: number, words: number) => Math.min(words, Math.floor(elapsed / paceOf(words)) + 1)

/**
 * As much of the text as there should be by now. It goes by the time, and not by how often it's drawn: closing The Coach
 * halfway and opening it again doesn't start over. `last`: when something comes after it, it's all there.
 */
export function useWritten(text: string, since: number, last: boolean): { shown: string; done: boolean } {
  const words = useMemo(() => wordsOf(text), [text])
  const [count, setCount] = useState(() => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? words.length : wordsBy(performance.now() - since, words.length)))
  const done = !last || count >= words.length
  useEffect(() => {
    if (done) return
    const timer = setInterval(() => setCount(wordsBy(performance.now() - since, words.length)), paceOf(words.length))
    return () => clearInterval(timer)
  }, [done, since, words.length])
  return { shown: done ? text : words.slice(0, count).join('').trimEnd(), done }
}
