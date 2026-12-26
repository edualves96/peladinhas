import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from '@tanstack/react-router'
import { Notice, Panel, SectionLabel } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { PrimaryButton, TextInput } from '@/components/ui'
import { addManager, removeManager } from '@/data/liveManagers'
import type { ManagerRole } from '@/data/managers'
import { useGestorAction, useManagers } from './hooks'
import { Shell } from './Shell'

/** Only the owner gets here, and only the owner chooses. */
export function ManagersPage({ role }: { role: ManagerRole }) {
  const { t } = useTranslation()
  const managers = useManagers()
  const add = useGestorAction(addManager)
  const remove = useGestorAction(removeManager)
  const [email, setEmail] = useState('')
  if (role !== 'owner') return <Navigate to="/gestor" replace />

  function submit(event: FormEvent) {
    event.preventDefault()
    if (email.trim()) add.mutate(email, { onSuccess: () => setEmail('') })
  }
  return (
    <Shell page="people" role={role} query={managers}>
      <p className="m-0 text-sm leading-relaxed text-soft">{t('gestor.people.intro')}</p>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel aria-labelledby="gestores" className="!gap-0">
          <SectionLabel id="gestores" className="pb-1.5">
            {t('gestor.nav.people')}
          </SectionLabel>
          <ul className="m-0 flex list-none flex-col p-0">
            {managers.data?.map((m) => (
              <li key={m.id} className="flex min-h-14 items-center gap-3 border-t border-line py-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{m.name}</div>
                  <div className="truncate text-xs text-muted">{m.email}</div>
                </div>
                {m.isOwner ? (
                  <span className="text-xs font-semibold text-muted">{t('gestor.people.owner')}</span>
                ) : (
                  <button
                    type="button"
                    disabled={remove.isPending}
                    onClick={() => window.confirm(t('gestor.people.removeConfirm', { name: m.name })) && remove.mutate(m.id)}
                    className="h-11 px-2 text-[13px] font-semibold text-danger hover:underline disabled:opacity-50"
                  >
                    {t('gestor.people.remove')}
                  </button>
                )}
              </li>
            ))}
          </ul>
          <ErrorNotice error={remove.error} />
        </Panel>
        <Panel aria-labelledby="juntar">
          <SectionLabel id="juntar">{t('gestor.people.addTitle')}</SectionLabel>
          <form onSubmit={submit} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-soft">
              {t('gestor.people.email')}
              <TextInput type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            {add.isSuccess ? <Notice>{t('gestor.people.added')}</Notice> : <ErrorNotice error={add.error} />}
            <PrimaryButton type="submit" disabled={add.isPending}>
              {t('gestor.people.add')}
            </PrimaryButton>
          </form>
        </Panel>
      </div>
    </Shell>
  )
}
