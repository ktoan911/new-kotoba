import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { loadQuizWords } from '../../db/quiz'
import { getMeta } from '../../db/settings'
import { grade } from '../../db/study'
import { newId } from '../../lib/ids'
import QuizPage from './QuizPage'

const WORDS: [string, string, string][] = [
  ['猫', 'ねこ', 'con mèo'], ['犬', 'いぬ', 'con chó'], ['鳥', 'とり', 'con chim'], ['魚', 'さかな', 'con cá'], ['馬', 'うま', 'con ngựa'],
]
let d: KotobaDB

beforeEach(async () => {
  d = createDb(`t-${newId()}`)
  setDb(d)
  await d.decks.add({ id: 'deck', name: 'N5', newPerDay: 10, archived: false, createdAt: 1 } as never)
})
afterEach(async () => {
  await d.delete()
})

async function add(learnt: number) {
  for (const [i, [front, reading, meaning]] of WORDS.entries()) {
    const n = await addNote(d, 'deck', { front, back: `${reading} · ${meaning}`, tags: [] })
    if (i < learnt) await grade(d, (await d.cards.where('noteId').equals(n.id).first())!.id, 3, { durationMs: 0 })
  }
}
const open = () => render(<MemoryRouter initialEntries={['/quiz']}><QuizPage /></MemoryRouter>)

/** The word asked about, from whichever question shows. */
function asked() {
  const prompt = document.querySelector('.quiz-prompt')!.textContent
  return WORDS.find((w) => w.includes(prompt!))!
}
const option = (w: string[], right: boolean) =>
  screen.getAllByRole('button').filter((b) => b.classList.contains('quiz-option')).find((b) => w.some((t) => b.textContent!.endsWith(t)) === right)!

describe('QuizPage', () => {
  it('chưa đủ từ đã học thì mời về Học', async () => {
    await add(3)
    open()
    expect(await screen.findByText('Chưa đủ từ để ra quiz')).toBeInTheDocument()
  })

  it('chỉ hỏi từ đã học', async () => {
    await add(4)
    const { words, pool } = await loadQuizWords(d)
    expect(words.mix.map((w) => w.item.word).sort()).toEqual(['犬', '猫', '魚', '鳥'].sort())
    expect(words.recent).toHaveLength(4)
    expect(pool).toHaveLength(5)
  })

  it('làm hết bài: sai thì được hỏi lại, điểm tính lần đầu, lịch ôn giữ nguyên tới khi bấm ôn lại', async () => {
    await add(5)
    const cardsBefore = await d.cards.toArray()
    open()
    await userEvent.click(await screen.findByRole('radio', { name: '5' }))
    await waitFor(async () => expect(await getMeta(d, 'quizOptions')).toMatchObject({ count: 5 }))
    await userEvent.click(screen.getByRole('button', { name: 'Bắt đầu 5 từ' }))

    const missed = asked()
    await userEvent.click(option(missed, false))
    expect(screen.getByText('Chưa đúng')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tiếp' })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    let again = 0
    for (let i = 0; i < 5; i++) {
      if (screen.queryByText('Hỏi lại')) {
        again++
        expect(asked()).toBe(missed)
      }
      await userEvent.click(option(asked(), true))
      expect(screen.getByText('Đúng rồi')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Tiếp' }))
    }
    expect(again).toBe(1)
    expect(await screen.findByRole('heading', { name: 'Đúng 4/5 từ' })).toBeInTheDocument()
    const list = screen.getByRole('list')
    expect(within(list).getByText(missed[0])).toBeInTheDocument()

    const notes = await d.notes.toArray()
    expect(notes.find((n) => n.front === missed[0])!.quiz).toMatchObject({ right: 0, wrong: 1, streak: 0 })
    expect(notes.filter((n) => n.quiz?.streak === 1)).toHaveLength(4)
    expect(await d.cards.toArray()).toEqual(cardsBefore)

    await userEvent.click(screen.getByRole('button', { name: 'Ôn lại từ sai trong Học' }))
    await screen.findByRole('button', { name: 'Đã đưa vào Học hôm nay' })
    expect((await d.reviewLogs.toArray()).filter((l) => l.rating === 1)).toHaveLength(1)

    await userEvent.click(screen.getByRole('button', { name: 'Làm lại từ sai' }))
    expect(asked()).toBe(missed)
  })

  it('câu tự gõ: romaji được nhận, phím Enter đi tiếp', async () => {
    await add(5)
    await d.notes.toCollection().modify((n) => {
      n.quiz = { right: 2, wrong: 0, streak: 2, at: 1 }
    })
    open()
    await userEvent.click(await screen.findByRole('button', { name: 'Bắt đầu 5 từ' }))
    const box = await screen.findByRole('textbox', { name: 'Câu trả lời' })
    expect(box).toHaveFocus()
    const w = asked()
    await userEvent.type(box, `${{ ねこ: 'neko', いぬ: 'inu', とり: 'tori', さかな: 'sakana', うま: 'uma' }[w[1]]}{Enter}`)
    expect(await screen.findByText('Đúng rồi')).toBeInTheDocument()
    await userEvent.keyboard('{Enter}')
    expect(screen.getByText('2/5')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Không biết' }))
    expect(screen.getByText('Đáp án')).toBeInTheDocument()
  })
})
