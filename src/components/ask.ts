/** What the question box shows: the question, what happens if the answer is yes, and the word on the button that does it. */
export interface Question {
  title: string
  text: string
  action: string
  danger: boolean
}

interface Waiting extends Question {
  answer: (yes: boolean) => void
}

let waiting: Waiting | null = null
const listeners = new Set<() => void>()

function show(next: Waiting | null) {
  waiting = next
  listeners.forEach((tell) => tell())
}

export const currentQuestion = () => waiting
export function onQuestion(tell: () => void) {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}

/** "Sair da equipa? Para voltar, precisas de um convite." is a question, and then what comes of it. */
export function splitQuestion(question: string): { title: string; text: string } {
  const end = question.indexOf('?') + 1
  return end === 0 ? { title: question, text: '' } : { title: question.slice(0, end), text: question.slice(end).trim() }
}

/**
 * Asks before doing something that can't be undone, or that other people will notice. True only when the person taps `action`,
 * the same words as the button that got here. In red, unless nothing is lost.
 */
export function ask(question: string, action: string, { danger = true }: { danger?: boolean } = {}): Promise<boolean> {
  waiting?.answer(false)
  return new Promise((resolve) => {
    show({
      ...splitQuestion(question),
      action,
      danger,
      answer(yes) {
        show(null)
        resolve(yes)
      },
    })
  })
}
