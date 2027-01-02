import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from '@tanstack/react-router'
import { ask } from '@/components/ask'
import { List, Notice, Panel, plainRowClass, RowText, Section, SectionTitle } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Field } from '@/components/fields'
import { PrimaryButton, smallClass, TextInput } from '@/components/ui'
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
  async function askToRemove(id: string, name: string) {
    if (await ask(t('gestor.people.removeConfirm', { name }), t('gestor.people.remove'))) remove.mutate(id)
  }
  return (
    <Shell page="people" role={role} query={managers}>
      <p className="m-0 text-sm text-muted">{t('gestor.people.intro')}</p>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Section title={t('gestor.nav.people')}>
          <List as="ul">
            {managers.data?.map((m) => (
              <li key={m.id} className={plainRowClass}>
                <RowText title={m.name}>{m.email}</RowText>
                {m.isOwner ? (
                  <span className="text-sm text-muted">{t('gestor.people.owner')}</span>
                ) : (
                  <button type="button" disabled={remove.isPending} onClick={() => void askToRemove(m.id, m.name)} className={`${smallClass} shrink-0 text-danger!`}>
                    {t('gestor.people.remove')}
                  </button>
                )}
              </li>
            ))}
          </List>
          <ErrorNotice error={remove.error} />
        </Section>
        <Panel aria-labelledby="juntar">
          <SectionTitle id="juntar">{t('gestor.people.addTitle')}</SectionTitle>
          <form onSubmit={submit} className="flex flex-col gap-3">
            <Field label={t('gestor.people.email')}>{() => <TextInput type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} required />}</Field>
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
