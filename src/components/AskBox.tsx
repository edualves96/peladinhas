import { useRouterState } from '@tanstack/react-router'
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { currentQuestion, onQuestion } from './ask'
import { PrimaryButton, SecondaryButton } from './ui'

/** Where the questions of ask() appear. Once in the app, in RootLayout. */
export function AskBox() {
  const question = useSyncExternalStore(onQuestion, currentQuestion)
  const path = useRouterState({ select: (s) => s.location.href })
  // The phone's back button leaves the screen, and its question with it.
  useEffect(() => () => currentQuestion()?.answer(false), [path])
  return question && <Box key={question.title} question={question} />
}

function Box({ question: { title, text, action, danger, answer } }: { question: NonNullable<ReturnType<typeof currentQuestion>> }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDialogElement>(null)

  // Before it leaves the page, and not after: a window that's already gone can't give the focus back.
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby="pergunta"
      aria-describedby={text ? 'pergunta-texto' : undefined}
      onCancel={() => answer(false)}
      onClick={(event) => event.target === ref.current && answer(false)}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border border-line bg-surface p-0 text-ink backdrop:bg-black/70"
    >
      <div className="flex flex-col gap-4 p-4">
        <div className="flex flex-col gap-2">
          <h2 id="pergunta" className="m-0 text-balance break-words text-base font-semibold">
            {title}
          </h2>
          {text && (
            <p id="pergunta-texto" className="m-0 break-words text-sm text-soft">
              {text}
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <SecondaryButton type="button" onClick={() => answer(false)}>
            {t('common.back')}
          </SecondaryButton>
          <PrimaryButton type="button" onClick={() => answer(true)} className={danger ? 'bg-danger! hover:bg-danger-hover!' : ''}>
            {action}
          </PrimaryButton>
        </div>
      </div>
    </dialog>
  )
}
