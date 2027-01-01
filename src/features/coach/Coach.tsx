import { lazy, useEffect, useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { IconClose, IconWhistle } from '@/components/icons'
import { LazyPart } from '@/components/LazyPart'
import { useCoachStatus } from '@/data/queries'
import { savedSession } from '@/lib/supabase'
import { forget } from './chat'
import { useCloseCoach, useIsCoachOpen } from './open'

// Marked as pure so that the demo, which has no Coach, leaves it out of its files.
const CoachPanel = /* @__PURE__ */ lazy(() => import('./CoachPanel'))

/** The Coach, over whatever screen is open: all of it on phones, and a panel on the right on computers. */
export function Coach({ userId }: { userId: string }) {
  const open = useIsCoachOpen()
  const on = useCoachStatus().data?.on
  // Signing out also ends the conversation. Only looking at a tournament's public page doesn't.
  useEffect(() => () => void (savedSession() || forget()), [])
  return open && on ? <Dialog userId={userId} /> : null
}

function Dialog({ userId }: { userId: string }) {
  const { t } = useTranslation()
  const back = useCloseCoach()
  const ref = useRef<HTMLDialogElement>(null)
  const leaving = useRef(false)
  /** Once, however many times it's tapped: each one would go back another screen. */
  function close() {
    if (!leaving.current) back()
    leaving.current = true
  }

  // Before it leaves the page, and not after: a window that's already gone can't give the focus back.
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    // The screen behind stays where it is.
    document.documentElement.style.overflow = 'hidden'
    // A phone's keyboard covers the bottom of the page without making it smaller, and the box to write in is there.
    const view = window.visualViewport
    const fit = () => {
      dialog.style.setProperty('--height', `${view!.height}px`)
      dialog.style.setProperty('--top', `${view!.offsetTop}px`)
    }
    fit()
    view?.addEventListener('resize', fit)
    view?.addEventListener('scroll', fit)
    return () => {
      view?.removeEventListener('resize', fit)
      view?.removeEventListener('scroll', fit)
      document.documentElement.style.overflow = ''
      // Gives the focus back to the button that opened it.
      dialog.close()
    }
  }, [])

  return (
    <dialog
      ref={ref}
      aria-labelledby="coach"
      // Escape: closes it through the history, as the phone's back button does.
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      // A second Escape closes it whatever we say.
      onClose={() => ref.current?.open || close()}
      onClick={(event) => event.target === ref.current && close()}
      className="fixed inset-x-0 top-[var(--top)] m-0 h-[var(--height)] max-h-none w-full max-w-none border-0 bg-bg p-0 text-ink outline-none backdrop:bg-black/60 lg:left-auto lg:right-0 lg:w-[440px] lg:border-l lg:border-line"
    >
      <div className="flex h-full flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
        <header className="flex items-center gap-2.5 border-b border-line px-4 py-2">
          <span className="text-accent">
            <IconWhistle size={24} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="coach" className="m-0 text-base font-semibold leading-tight">
              {t('coach.name')}
            </h2>
            <p className="m-0 text-xs text-muted">{t('coach.isAi')}</p>
          </div>
          <button type="button" onClick={close} aria-label={t('coach.close')} className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-soft hover:bg-surface hover:text-ink">
            <IconClose />
          </button>
        </header>
        <div className="flex min-h-0 flex-1 flex-col">
          <LazyPart loading={t('app.loading')} failed={t('app.loadError')}>
            {() => <CoachPanel userId={userId} />}
          </LazyPart>
        </div>
      </div>
    </dialog>
  )
}
