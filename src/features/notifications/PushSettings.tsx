import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Panel } from '@/components/bits'
import { ErrorText, primaryClass, quietLinkClass, secondaryClass } from '@/components/ui'
import { getPushKey, turnOffPush, turnOnPush, usePushState } from '@/lib/push'

/**
 * The button that asks for permission. The key is fetched before the tap, because an iPhone only
 * shows its question if nothing is waited for in between. Never from the saved copy: a device that signs
 * up with an old key would say it's on and get nothing.
 */
function useTurnOn() {
  const key = useQuery({ queryKey: ['push-key'], queryFn: getPushKey, staleTime: 0, meta: { saved: false } })
  return useMutation({ mutationFn: () => turnOnPush(key.data), networkMode: 'always' })
}

function TurnOnButton({ turnOn, className = primaryClass }: { turnOn: ReturnType<typeof useTurnOn>; className?: string }) {
  const { t } = useTranslation()
  return (
    <>
      <button type="button" disabled={turnOn.isPending} onClick={() => turnOn.mutate()} className={className}>
        {t(turnOn.isPending ? 'push.turningOn' : 'push.turnOn')}
      </button>
      {turnOn.isError && <ErrorText>{t(turnOn.error.message === 'push_not_supported' ? 'push.notSupported' : 'push.error')}</ErrorText>}
    </>
  )
}

const note = 'm-0 text-sm text-muted'

/** Notifications on this device: on, off, or what's in the way. For Perfil and the bell. */
export function PushSettings({ hideWhenOn = false }: { hideWhenOn?: boolean }) {
  const state = usePushState()
  if (state === 'checking' || (hideWhenOn && state === 'on')) return null
  return state === 'on' ? <On /> : state === 'off' ? <Off /> : <Blocked state={state} />
}

function Off() {
  const { t } = useTranslation()
  const turnOn = useTurnOn()
  return (
    <Panel as="div">
      <div>
        <div className="text-base font-semibold">{t('push.offTitle')}</div>
        <p className={`${note} mt-1`}>{t('push.why')}</p>
      </div>
      <TurnOnButton turnOn={turnOn} />
    </Panel>
  )
}

function On() {
  const { t } = useTranslation()
  const turnOff = useMutation({ mutationFn: turnOffPush, networkMode: 'always' })
  return (
    <Panel as="div" className="!flex-row items-center">
      <span className="min-w-0 flex-1 text-base">{t('push.on')}</span>
      <button type="button" disabled={turnOff.isPending} onClick={() => turnOff.mutate()} className={`${quietLinkClass} -my-2`}>
        {t('push.turnOff')}
      </button>
    </Panel>
  )
}

function Blocked({ state }: { state: 'install-first' | 'unsupported' | 'blocked' }) {
  const { t } = useTranslation()
  return (
    <Panel as="div">
      <div>
        <div className="text-base font-semibold">{t(`push.${state}.title`)}</div>
        <p className={`${note} mt-1`}>{t(`push.${state}.text`)}</p>
      </div>
    </Panel>
  )
}

const LATER = '5aside-push-later'
const A_MONTH = 30 * 24 * 60 * 60 * 1000

/** Whether Início still asks for notifications: nobody decided on this device. `putAway` is "Agora não", for a month. */
export function useAsksForPush() {
  const state = usePushState()
  const [away, setAway] = useState(() => Date.now() - Number(localStorage.getItem(LATER) ?? 0) < A_MONTH)
  return {
    asks: state === 'off' && !away,
    putAway() {
      localStorage.setItem(LATER, String(Date.now()))
      setAway(true)
    },
  }
}

/** On Início, for who hasn't decided yet. */
export function PushPrompt({ putAway }: { putAway: () => void }) {
  const { t } = useTranslation()
  const turnOn = useTurnOn()
  return (
    <Panel aria-labelledby="push-prompt">
      <div>
        <h2 id="push-prompt" className="m-0 text-base font-semibold">
          {t('push.offTitle')}
        </h2>
        <p className={`${note} mt-1`}>{t('push.why')}</p>
      </div>
      <TurnOnButton turnOn={turnOn} className={secondaryClass} />
      <button type="button" onClick={putAway} className={`${quietLinkClass} -my-2 self-center`}>
        {t('push.later')}
      </button>
    </Panel>
  )
}
