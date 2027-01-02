import { describe, expect, it } from 'vitest'
import { drawTeams, type BalancePlayer } from '../../src/data/balance'
import { readNames, teamsText } from './names'

const names = (text: string) => readNames(text).map((x) => x.name)

describe('the list of names', () => {
  it('reads what people paste from WhatsApp', () => {
    expect(names('Quinta às 21h:\n1. João\n2) Zé Pedro\n3 - Rui\n4 Tó\n- Nuno ✅\n• Miguel\n✅ André\n\n  *Hugo*  \n10ºDiogo')).toEqual(['João', 'Zé Pedro', 'Rui', 'Tó', 'Nuno', 'Miguel', 'André', 'Hugo', 'Diogo'])
    expect(names('Inatel\n1️⃣ João\n2️⃣ Rui\n🔟 Zé\n1️⃣1️⃣ Tó')).toEqual(['João', 'Rui', 'Zé', 'Tó'])
    expect(names('João, Rui; Zé , ')).toEqual(['João', 'Rui', 'Zé'])
    expect(names('')).toEqual([])
    expect(names('---\n1.\n✅')).toEqual([])
  })

  it('leaves the title out', () => {
    const three = ['Miguel', 'Rui', 'Zé']
    const titles = ['Quinta 21h', 'Quinta-feira', 'Jogo quinta às 21h', 'Jogo no Inatel', 'Futebol 07/01', '*Futebolada 5ª feira 21:00*', '⚽ Sáb. 9 jan, 20h30', '3ª feira 21h', '2ª feira 21h', '1 de fevereiro 21h', 'Hoje às 21 h', 'Quinta 21h no Inatel', 'Quinta 21h\nPavilhão Municipal', 'Local: Inatel\nHora: 21h\nhttps://maps.app.goo.gl/x', 'Quinta 21h\nConfirmados (3)', 'https://maps.app.goo.gl/x\nQuinta 21h']
    for (const title of titles) {
      expect(names(`${title}\nMiguel\nRui\nZé`), title).toEqual(three)
      expect(names(`${title}\n\n- Miguel\n- Rui\n- Zé`), title).toEqual(three)
      expect(names(`${title}\n1. Miguel\n2. Rui\n3. Zé\n4.`), title).toEqual(three)
      expect(names(`${title}\nMiguel, Rui, Zé`), title).toEqual(three)
    }
    // Any title, when there are numbers below.
    expect(names('Malta do Inatel\nBora lá!\n1 Miguel\n2 Rui\nZé')).toEqual(three)
    expect(names('Quinta às 21:00: Miguel, Rui, Zé')).toEqual(three)
    expect(names('Quinta 21h, Miguel, Rui, Zé')).toEqual(three)
    expect(names('Quinta 21h\nJogadores: Miguel, Rui, Zé')).toEqual(three)
    expect(names('1. Miguel\n2. Rui\nSuplentes\n3. Zé')).toEqual(three)
    expect(names('Quinta 21h')).toEqual([])
  })

  it('never takes a player for a title', () => {
    for (const list of ['Domingos\nRui Quinta\nMiguel', 'Miguel\nRui 21h30\nZé', 'Zé 21h30\nRui', 'Campos\nDia\nRui', 'Rui 2\nMiguel\nZé 10', 'Miguel\nDomingo\nSábado', 'Os Craques\nRui', 'Domingos, Rui Quinta', 'Rui']) expect(names(list), list).toEqual(list.split(/\n|, /))
    expect(names('1. Domingo\n2. Quinta\n3. Jogo Bonito')).toEqual(['Domingo', 'Quinta', 'Jogo Bonito'])
    expect(readNames('Quinta 21h\nGuarda-redes\nGil\nJogadores\n1. João\n2. Zé').map((x) => x.name)).toEqual(['Gil', 'João', 'Zé'])
    for (const second of ['Suplentes', 'Reservas:', 'Sem coletes', 'Equipa 2']) expect(names(`Quinta 21h\nMiguel\nRui\n${second}\n1. Tó\n2. Gil`), second).toEqual(['Miguel', 'Rui', 'Tó', 'Gil'])
    for (const keeper of ['🧤 Gil', 'GR: Gil', 'Guarda-redes: Gil', 'Gil (GR)']) expect(readNames(`Inatel\n${keeper}\n1. João\n2. Zé`), keeper).toEqual([{ name: 'Gil', isGoalkeeper: true }, { name: 'João', isGoalkeeper: false }, { name: 'Zé', isGoalkeeper: false }])
  })

  it('reads its own message back', () => {
    const teams = [[{ name: 'João', isGoalkeeper: true }], [{ name: 'Rui', isGoalkeeper: false }], [{ name: 'Zé', isGoalkeeper: false }]]
    expect(readNames(teamsText(teams))).toEqual(teams.flat())
    expect(readNames(teamsText(teams.slice(0, 2)))).toEqual(teams.slice(0, 2).flat())
  })

  it('keeps two players with the same name, and what is part of a name', () => {
    expect(names('Jose\u0301')).toEqual(['José'])
    expect(names("João\nJoão\nD'Ávila\nZé-Tó\n7 Rui M.")).toEqual(['João', 'João', "D'Ávila", 'Zé-Tó', 'Rui M.'])
  })

  it('knows who is the goalkeeper', () => {
    expect(readNames('João (GR)\n🧤 Rui\n3. Zé - guarda-redes\nGraça\nTó [redes]\n(GR) Gil 👍🏽')).toEqual([
      { name: 'João', isGoalkeeper: true },
      { name: 'Rui', isGoalkeeper: true },
      { name: 'Zé', isGoalkeeper: true },
      { name: 'Graça', isGoalkeeper: false },
      { name: 'Tó', isGoalkeeper: true },
      { name: 'Gil', isGoalkeeper: true },
    ])
  })

  it('has a limit', () => {
    expect(readNames(Array(100).fill('Rui').join('\n'))).toHaveLength(40)
    expect(names('x'.repeat(200))[0]).toHaveLength(30)
  })

  it('never sends the levels', () => {
    const teams = [[{ name: 'João', isGoalkeeper: true }], [{ name: 'Rui', isGoalkeeper: false }]]
    expect(teamsText(teams)).toBe('Equipas para o jogo ⚽\n\nColetes\n- João (GR)\n\nSem coletes\n- Rui\n\nFeito em https://5aside.site/sorteio-de-equipas')
  })
})

describe('the free draw', () => {
  const players = (count: number, keepers = 0): BalancePlayer[] => Array.from({ length: count }, (_, i) => ({ id: String(i), score: 2 + ((i * 7) % 5) * 2, isGoalkeeper: i < keepers }))
  const average = (team: BalancePlayer[]) => team.reduce((n, p) => n + p.score, 0) / team.length

  it('uses everyone once, in teams that differ by one player at most', () => {
    for (const count of [2, 3, 4])
      for (let size = count; size <= 40; size++) {
        const teams = drawTeams(players(size, 3), count, size)
        expect(teams.flat().map((p) => p.id).sort()).toEqual(players(size).map((p) => p.id).sort())
        const sizes = teams.map((team) => team.length)
        expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1)
      }
  })

  it('gives each team its goalkeeper and about the same level', () => {
    for (const count of [2, 3, 4])
      for (let seed = 0; seed < 40; seed++) {
        const teams = drawTeams(players(count * 5, count), count, seed)
        expect(teams.map((team) => team.filter((p) => p.isGoalkeeper).length)).toEqual(Array(count).fill(1))
        const averages = teams.map(average)
        expect(Math.max(...averages) - Math.min(...averages)).toBeLessThanOrEqual(0.8)
      }
  })

  it('is a different draw each time', () => {
    const seen = new Set(Array.from({ length: 30 }, (_, seed) => JSON.stringify(drawTeams(players(10).map((p) => ({ ...p, score: 6 })), 2, seed).map((team) => team.map((p) => p.id).sort()))))
    expect(seen.size).toBeGreaterThan(20)
  })
})
