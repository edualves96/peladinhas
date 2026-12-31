import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { LoadingScreen, Panel, TabScreen } from '@/components/bits'
import { BASE_PLACES, MAX_PACKS, PACK_CENTS, planCents, PLACES_PER_PACK, TRIAL_DAYS } from '@/data/plan'
import { useMyTeams, useNewTeamPlan } from '@/data/queries'
import { MAX_TEAMS, MIN_PLACES, tournamentCents } from '@/data/tournaments'
import { euros } from '@/lib/format'

/** From the fewest teams to the most, without every size in between. */
const SIZES = [MIN_PLACES, 12, 16, 20, 24, MAX_TEAMS]
const PACKS = Array.from({ length: MAX_PACKS + 1 }, (_, i) => i)

const button = 'flex h-12 items-center justify-center rounded-xl border border-line bg-surface-2 px-4 text-[15px] font-semibold text-ink hover:border-muted'
const textLink = 'font-semibold text-accent hover:text-accent-hover'

/**
 * Preços: what 5aside costs. Every amount comes from where the app works out what to charge, so this can't say another one.
 * It says what's true today: while teams pay nothing, that comes first.
 */
export function PricesPage() {
  const { t } = useTranslation()
  const query = useNewTeamPlan()
  if (!query.data) return <LoadingScreen query={query} />
  return (
    <TabScreen
      header={
        <header className="px-4 pb-2.5 pt-4">
          <h1 className="m-0 font-display text-[28px] font-bold leading-none lg:text-[32px]">{t('nav.prices')}</h1>
          <p className="m-0 mt-2 text-sm leading-relaxed text-soft">{t('prices.intro')}</p>
        </header>
      }
    >
      <div className="grid items-start gap-3 lg:grid-cols-2 lg:gap-5">
        <TeamPrices start={query.data} />
        <TournamentPrices />
      </div>
    </TabScreen>
  )
}

/** start: what a new team would begin with. "off" is for everyone: teams don't pay yet. */
function TeamPrices({ start }: { start: 'off' | 'trial' | 'no_trial' }) {
  const { t } = useTranslation()
  const mine = useMyTeams().data?.filter((team) => team.role.isAdmin) ?? []
  const off = start === 'off'
  const month = euros(planCents(1, 0))
  return (
    <Panel aria-labelledby="precos-equipa" className="gap-4">
      <h2 id="precos-equipa" className="m-0 text-base font-bold">
        {t('prices.team')}
      </h2>
      <Price title={t('prices.manage')} amount={off ? t('prices.free') : month} unit={t(off ? 'prices.forNow' : 'prices.aMonth')}>
        {t(`prices.start.${start}`, { amount: month, days: TRIAL_DAYS })} {t('prices.manageText', { count: BASE_PLACES })}
      </Price>
      <Price title={t('prices.morePeople')} amount={`+${euros(PACK_CENTS)}`} unit={t('prices.aMonth')}>
        {t('prices.morePeopleText', { count: PLACES_PER_PACK, max: BASE_PLACES + MAX_PACKS * PLACES_PER_PACK })}{' '}
        {off && (
          <>
            {t('prices.askPlaces')}{' '}
            <a href="/contacto" className={textLink}>
              {t('prices.contact')}
            </a>
          </>
        )}
      </Price>
      <Table caption={t(off ? 'prices.tableLater' : 'prices.tableMonth')} rows={PACKS.map((packs) => [t('prices.people', { count: BASE_PLACES + packs * PLACES_PER_PACK }), euros(planCents(1, packs))])} />
      <p className="m-0 text-[13px] leading-snug text-muted">
        {t('plan.adminPays')} {t('prices.noRenewal')}
      </p>
      {!off &&
        mine.map((team) => (
          <Link key={team.id} to="/plano/$teamId" params={{ teamId: team.id }} className={button}>
            <span className="truncate">{t('prices.seePlan', { team: team.name })}</span>
          </Link>
        ))}
      <Link to="/equipa/nova" className={button}>
        {t('prices.newTeam')}
      </Link>
    </Panel>
  )
}

function TournamentPrices() {
  const { t } = useTranslation()
  return (
    <Panel aria-labelledby="precos-torneio" className="gap-4">
      <h2 id="precos-torneio" className="m-0 text-base font-bold">
        {t('prices.tournament')}
      </h2>
      <Price title={t('prices.prepare')} amount={t('prices.free')}>
        {t('prices.prepareText')}
      </Price>
      <Price title={t('prices.publish')} amount={euros(tournamentCents(MIN_PLACES))} unit={t('prices.once')}>
        {t('prices.publishText', { count: MIN_PLACES })}
      </Price>
      <Price title={t('prices.moreTeams')} amount={`+${euros(tournamentCents(MIN_PLACES + 2) - tournamentCents(MIN_PLACES))}`} unit={t('prices.everyTwo')}>
        {t('prices.moreTeamsText', { count: MIN_PLACES, max: MAX_TEAMS })}
      </Price>
      <Table caption={t('prices.tableTournament')} rows={SIZES.map((count) => [t('tournament.upTo', { count }), euros(tournamentCents(count))])} />
      <p className="m-0 text-[13px] leading-snug text-muted">
        {t('tournament.askNote')} {t('prices.entering')}
      </p>
      <Link to="/torneios/novo" className={button}>
        {t('prices.newTournament')}
      </Link>
    </Panel>
  )
}

function Price({ title, amount, unit, children }: { title: string; amount: string; unit?: string; children: ReactNode }) {
  return (
    <div className="border-t border-line pt-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="m-0 min-w-0 text-[15px] font-semibold leading-tight">{title}</h3>
        <p className="m-0 shrink-0 text-right">
          <span className="font-display text-[30px] font-bold leading-none text-accent">{amount}</span>
          {unit && <span className="text-xs text-muted"> {unit}</span>}
        </p>
      </div>
      <p className="m-0 mt-1.5 text-[13px] leading-snug text-soft">{children}</p>
    </div>
  )
}

function Table({ caption, rows }: { caption: string; rows: [string, string][] }) {
  return (
    <table className="w-full border-collapse overflow-hidden rounded-[10px] bg-surface-2 text-sm">
      <caption className="pb-1.5 text-left text-xs font-semibold text-muted">{caption}</caption>
      <tbody>
        {rows.map(([what, amount]) => (
          <tr key={what} className="border-t border-line first:border-t-0">
            <th scope="row" className="px-3 py-2 text-left font-normal text-soft">
              {what}
            </th>
            <td className="px-3 py-2 text-right font-semibold">{amount}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
