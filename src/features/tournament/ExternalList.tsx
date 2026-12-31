import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LoadingScreen, SectionLabel } from '@/components/bits'
import { IconLink, IconPin, IconPlus } from '@/components/icons'
import { SecondaryButton } from '@/components/ui'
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
  if (!list) return <LoadingScreen query={query} />
  const today = dateValue(new Date())
  const next = list.filter((x) => x.lastDay >= today)
  const over = list.filter((x) => x.lastDay < today)
  return (
    <>
      <p className="m-0 text-sm leading-relaxed text-soft">{t(list.length > 0 ? 'tournament.external.intro' : 'tournament.external.empty')}</p>
      {manager && (
        <Link to="/gestor/externos/novo" className="flex h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-[15px] font-semibold text-ink hover:bg-surface-2 lg:max-w-sm">
          <IconPlus size={18} />
          {t('tournament.external.add')}
        </Link>
      )}
      {next.length > 0 && <Cards list={next} manager={manager} />}
      {over.length > 0 && (
        <section aria-labelledby="externos-over" className="flex flex-col gap-2">
          <SectionLabel id="externos-over" className="mt-1">
            {t('tournament.list.over')}
          </SectionLabel>
          <Cards list={all ? over : over.slice(0, FIRST)} manager={manager} over />
          {!all && over.length > FIRST && (
            <SecondaryButton type="button" onClick={() => setAll(true)}>
              {t('tournament.list.more', { count: over.length - FIRST })}
            </SecondaryButton>
          )}
        </section>
      )}
    </>
  )
}

function Cards({ list, manager, over = false }: { list: ExternalTournamentVM[]; manager: boolean; over?: boolean }) {
  return (
    <ul className="m-0 grid list-none items-start gap-2 p-0 lg:grid-cols-2 lg:gap-3">
      {list.map((x) => (
        <li key={x.id} className="min-w-0">
          <Card tournament={x} manager={manager} over={over} />
        </li>
      ))}
    </ul>
  )
}

function Card({ tournament, manager, over }: { tournament: ExternalTournamentVM; manager: boolean; over: boolean }) {
  const { t } = useTranslation()
  const { id, name, place, info } = tournament
  const link = tournament.link && toLink(tournament.link)
  const Name = over ? 'h3' : 'h2'
  return (
    <article className="rounded-[14px] border border-line bg-surface p-3.5">
      <p className={`m-0 text-xs font-semibold ${over ? 'text-muted' : 'text-accent'}`}>{over ? overText(t, tournament) : whenText(t, tournament)}</p>
      <Name className="m-0 mt-1 break-words font-display text-2xl font-bold leading-[1.05]">{name}</Name>
      <p className="m-0 mt-1.5 flex items-start gap-1.5 text-[13px] leading-snug text-soft">
        <IconPin size={16} className="shrink-0 text-muted" />
        <span className="min-w-0 break-words">{place}</span>
      </p>
      {info && <p className="m-0 mt-2.5 whitespace-pre-line break-words border-t border-line pt-2.5 text-sm leading-relaxed text-soft">{info}</p>}
      {(link || manager) && (
        <div className="-mb-2 mt-2.5 flex items-center justify-between gap-3 border-t border-line pt-0.5">
          {link ? (
            <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 min-w-0 items-center gap-1.5 text-sm font-semibold text-accent hover:text-accent-hover">
              <IconLink size={17} className="shrink-0" />
              <span className="min-w-0 break-all">{t('tournament.external.open', { site: siteOf(link) })}</span>
            </a>
          ) : (
            <span />
          )}
          {manager && (
            <Link to="/gestor/externos/$id" params={{ id }} aria-label={t('tournament.external.editOne', { name })} className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-soft hover:text-ink">
              {t('tournament.external.edit')}
            </Link>
          )}
        </div>
      )}
    </article>
  )
}
