import { useId, useState, type ReactNode } from 'react'
import { ErrorText } from './ui'

/** What goes on the field that an error is about, and the error itself to put right under it. */
export function useField(error: string | false | null | undefined) {
  const id = useId()
  return {
    input: error ? { 'aria-invalid': true, 'aria-describedby': id } : {},
    error: error ? <ErrorText id={id}>{error}</ErrorText> : null,
  }
}

/** The words over a field. */
export const labelClass = 'flex min-w-0 flex-col gap-2 text-sm font-semibold text-soft'

/** A field with its label over it, and what's wrong with it under it. */
export function Field({ label, error, className = '', children }: { label: ReactNode; error?: string | false | null; className?: string; children: (input: ReturnType<typeof useField>['input']) => ReactNode }) {
  const field = useField(error)
  return (
    <div className={`flex min-w-0 flex-col gap-2 ${className}`}>
      <label className={labelClass}>
        {label}
        {children(field.input)}
      </label>
      {field.error}
    </div>
  )
}

/** After a form is refused: takes the person to the first field that's wrong, once it's marked. */
export function focusWrong(form: HTMLFormElement) {
  setTimeout(() => {
    const field = form.querySelector<HTMLElement>('[aria-invalid="true"]')
    field?.scrollIntoView({ block: 'center' })
    field?.focus({ preventScroll: true })
  })
}

/** The one thing a form was refused for: in which field, and why. */
export function useFormError<At extends string | number>() {
  const [error, setError] = useState<{ at: At; text: string } | null>(null)
  return {
    of: (at: At) => (error?.at === at ? error.text : null),
    refuse(form: HTMLFormElement, at: At, text: string) {
      setError({ at, text })
      focusWrong(form)
    },
    clear: () => setError(null),
  }
}
