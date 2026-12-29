import { describe, expect, it, vi } from 'vitest'
import html from '../../index.html?raw'
import { previewOf, withPreview } from './linkPreview'

const CODE = 'ABCD2345EFGH'
const page = { name: 'Taça da Páscoa', venue: 'Pavilhão Pousos', starts_on: '2027-03-06', state: 'live', teams: Array(8).fill({}) }
const invite = { tournament: 'Taça da Páscoa', venue: 'Pavilhão Pousos', starts_on: '2027-03-06', organiser: 'Ana', team: 'Beta', accepted: false, state: 'live' }

describe('the preview of a link', () => {
  it('has the name of the tournament, the day and the place', async () => {
    expect(await previewOf(`/torneio/${CODE}`, async () => page)).toEqual({
      title: 'Taça da Páscoa · Torneio na 5aside',
      text: 'Sábado, 6 de março, Pavilhão Pousos. 8 equipas. Vê os jogos, os resultados e a classificação, sem precisares de conta.',
    })
    expect((await previewOf(`/torneio/${CODE}`, async () => ({ ...page, state: 'cancelled' })))?.text).toBe('Este torneio foi cancelado.')
  })

  it('says which team is invited, and by whom', async () => {
    const ask = vi.fn(async () => invite)
    const preview = await previewOf(`/torneio/equipa/${CODE}`, ask)
    expect(ask).toHaveBeenCalledWith('tournament_invite', CODE)
    expect(preview?.title).toBe('Taça da Páscoa: convite para a equipa Beta')
    expect(preview?.text).toBe('Sábado, 6 de março, Pavilhão Pousos. Quem convida é Ana. Aceitas com um toque, sem criar conta.')
    expect((await previewOf(`/torneio/equipa/${CODE}`, async () => ({ ...invite, accepted: true })))?.text).not.toContain('Aceitas')
  })

  it('keeps the own one of the site for a link that is gone, and never asks about what is not a code', async () => {
    expect(await previewOf(`/torneio/${CODE}`, async () => null)).toBeNull()
    expect(await previewOf(`/torneio/equipa/${CODE}`, async () => ({ ...invite, state: 'cancelled' }))).toBeNull()
    const ask = vi.fn(async () => null)
    for (const path of ['/', '/torneio', '/torneio/', '/torneio/equipa', '/torneio/x', '/torneio/equipa/..%2f', '/torneios/1', '/jogo/1']) expect(await previewOf(path, ask)).toBeNull()
    expect(ask).not.toHaveBeenCalled()
  })

  it('never names the team or the people of an invite or a challenge', async () => {
    const ask = vi.fn(async () => null)
    expect((await previewOf('/convite/abc', ask))?.title).toBe('Convite para uma equipa na 5aside')
    expect((await previewOf('/desafio/abc', ask))?.title).toBe('Desafio para um jogo na 5aside')
    expect((await previewOf('/ajudar/abc', ask))?.title).toBe('Convite para ajudar num torneio na 5aside')
    expect(ask).not.toHaveBeenCalled()
  })
})

describe('the page with a preview', () => {
  it('changes the title and the description everywhere they are, and nothing else', () => {
    const changed = withPreview(html, { title: 'TÍTULO', text: 'TEXTO' })
    expect(changed.match(/TÍTULO/g)).toHaveLength(2)
    expect(changed.match(/TEXTO/g)).toHaveLength(2)
    expect(changed).toContain('<title>TÍTULO</title>')
    expect(changed).toContain('<meta property="og:title" content="TÍTULO" />')
    expect(changed).toContain('<meta name="description" content="TEXTO" />')
    expect(changed).toContain('<meta property="og:description" content="TEXTO" />')
    expect(changed.split('\n')).toHaveLength(html.split('\n').length)
  })

  it('never lets a name become code', () => {
    const changed = withPreview(html, { title: `</title><script>alert(1)</script>$&`, text: `" onload='x' <b>` })
    expect(changed).not.toContain('<script>alert')
    expect(changed).not.toContain(`onload='`)
    expect(changed).toContain('<title>&#60;/title&#62;&#60;script&#62;alert(1)&#60;/script&#62;$&#38;</title>')
  })
})
