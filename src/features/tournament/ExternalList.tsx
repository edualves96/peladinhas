import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { List, Loading, Section } from '@/components/bits'
import { quietLinkClass, SecondaryButton, secondaryClass, textLinkClass } from '@/components/ui'
import { siteOf, toLink, type ExternalTournamentVM } from '@/data/externals'
import { useManagerRole } from '@/data/queries'
import { dateValue } from '@/lib/format'
import { useExternalTournaments } from './hooks'
import { overText, whenText } from './text'

/** The rest of the ones that are over comes with a tap. */
const FIRST = 6

/** Torneios externos: tournaments played outside 5aside, until a Gestor takes them out. Only information. The Gestores write it, from here. */
export function ExternalList() {
  const { t } = useTranslation()
  const query = useExternalTournaments()
  const manager = !!useManagerRole().data
  const list = query.data
  const [all, setAll] = useState(false)
  if (!list) return <Loading query={query} />
  const today = dateValue(new Date())
  const next = list.filter((x) => x.lastDay >= today)
  const over = list.filter((x) => x.lastDay < today)
  return (
    <>
      <p className="m-0 text-sm text-muted">{t(list.length > 0 ? 'tournament.external.intro' : 'tournament.external.empty')}</p>
      {manager && (
        <Link to="/gestor/externos/novo" className={`${secondaryClass} lg:max-w-sm`}>
          {t('tournament.external.add')}
        </Link>
      )}
      {next.length > 0 && <Rows list={next} manager={manager} />}
      {over.length > 0 && (
        <Section title={t('tournament.list.over')}>
          <Rows list={all ? over : over.slice(0, FIRST)} manager={manager} over />
          {!all && over.length > FIRST && (
            <SecondaryButton type="button" onClick={() => setAll(true)}>
              {t('tournament.list.more', { count: over.length - FIRST })}
            </SecondaryButton>
          )}
        </Section>
      )}
    </>
  )
}

function Rows({ list, manager, over = false }: { list: ExternalTournamentVM[]; manager: boolean; over?: boolean }) {
  return (
    <List as="ul">
      {list.map((x) => (
        <li key={x.id} className="px-3.5 py-3">
          <Row tournament={x} manager={manager} over={over} />
        </li>
      ))}
    </List>
  )
}

function Row({ tournament, manager, over }: { tournament: ExternalTournamentVM; manager: boolean; over: boolean }) {
  const { t } = useTranslation()
  const { id, name, place, info } = tournament
  const link = tournament.link && toLink(tournament.link)
  const Name = over ? 'h3' : 'h2'
  return (
    <article>
      <Name className="m-0 break-words text-base font-semibold">{name}</Name>
      <p className="m-0 mt-0.5 break-words text-sm text-muted">
        <span className={over ? '' : 'font-semibold text-soft'}>{over ? overText(t, tournament) : whenText(t, tournament)}</span> · {place}
      </p>
      {info && <p className="m-0 mt-2 whitespace-pre-line break-words text-sm text-soft">{info}</p>}
      {(link || manager) && (
        <div className="-mb-2 flex items-center justify-between gap-3">
          {link ? (
            <a href={link} target="_blank" rel="noopener noreferrer" className={`${textLinkClass} min-w-0`}>
              <span className="min-w-0 break-all">{t('tournament.external.open', { site: siteOf(link) })}</span>
            </a>
          ) : (
            <span />
          )}
          {manager && (
            <Link to="/gestor/externos/$id" params={{ id }} aria-label={t('tournament.external.editOne', { name })} className={`${quietLinkClass} shrink-0`}>
              {t('tournament.external.edit')}
            </Link>
          )}
        </div>
      )}
    </article>
  )
}
