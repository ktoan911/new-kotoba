import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { setAiFetch } from '../../ai/client'
import { setAccount } from '../../account/account'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { addNote } from '../../db/notes'
import { dayStart } from '../../lib/srs/day'
import { newId } from '../../lib/ids'
import PracticePage from './PracticePage'

let d: KotobaDB
/** Each request: its schema name and its user message. */
let sent: { schema: string; user: Record<string, unknown> }[]

const OPENING = {
  missions: [{ index: 1, ideaVi: 'Nói bạn sẽ giao lại việc cho đồng nghiệp trước khi nghỉ', kana: 'ひきつぎ' }],
  checkVi: '',
  replyJa: 'うん、どうした？',
  replyVi: 'Ừ, có chuyện gì thế?',
  replyKana: 'うん、どうした？',
  coachStatus: 'none',
  coachBetterJa: null,
  coachNoteVi: null,
  stepsDone: [],
  finished: false,
  suggestions: [
    { ja: '今、少しよろしいでしょうか。', vi: 'Bây giờ anh có chút thời gian không ạ?' },
    { ja: 'お休みのことでご相談が…', vi: 'Tôi muốn bàn chuyện nghỉ phép…' },
  ],
}

const TURN = {
  checkVi: 'Thiếu kính ngữ.',
  replyJa: '休み？いつから？',
  replyVi: 'Nghỉ à? Từ khi nào?',
  replyKana: 'やすみ？いつから？',
  coachStatus: 'nen_sua',
  coachBetterJa: '来月、休ませていただけないでしょうか。',
  coachNoteVi: 'Với trưởng phòng, xin phép bằng 「〜させていただけないでしょうか」.',
  stepsDone: [1],
  finished: false,
  suggestions: [{ ja: '18日から22日までです。', vi: 'Từ ngày 18 đến 22 ạ.' }],
}

const HELP = {
  checkVi: '',
  replyJa: null,
  replyVi: null,
  replyKana: null,
  coachStatus: 'none',
  coachBetterJa: null,
  coachNoteVi: null,
  stepsDone: [1],
  finished: false,
  suggestions: [
    { ja: '5日間お休みをいただきたいのですが。', vi: 'Lịch sự, hợp với sếp' },
    { ja: '5日休みたいです。', vi: 'Đơn giản hơn' },
  ],
}

const DEBRIEF = {
  outcome: 'mot_phan',
  outcomeVi: 'Bạn đã nói được lý do và ngày nghỉ.',
  strengthsVi: ['Nói rõ ngày 「18日から22日まで」.'],
  fixes: [
    { turn: 1, hintVi: 'Với trưởng phòng, thử cách xin phép khiêm nhường hơn.', betterJa: '来月、休ませていただけないでしょうか。', whyVi: 'Kính ngữ khi xin phép cấp trên.' },
    { turn: 9, hintVi: 'không có câu này', betterJa: '…', whyVi: '' },
  ],
  phrases: [
    { ja: '休ませていただけないでしょうか', kana: 'やすませていただけないでしょうか', vi: 'Cho phép tôi nghỉ được không ạ (xin phép cấp trên)' },
    { ja: '引き継ぎ', kana: 'ひきつぎ', vi: 'bàn giao công việc' },
  ],
  nextVi: 'Đưa ra kế hoạch bàn giao trước khi sếp hỏi.',
}

const CARD = {
  title: 'Cắt tóc',
  area: 'doi_song',
  situationVi: 'Bạn đến tiệm cắt tóc lúc 3 giờ chiều thứ Bảy.',
  goalVi: 'Cắt ngắn nhưng giữ mái.',
  stepsVi: ['Nói kiểu tóc muốn cắt', 'Trả lời câu hỏi của thợ', 'Xác nhận giá'],
  partnerName: '美容師',
  partnerRoleVi: 'Thợ cắt tóc',
  register: 'lich_su',
  partnerBriefVi: 'Bạn là thợ cắt tóc. Trục trặc: gội đầu tính thêm 500 yên.',
  phrases: [{ ja: '前髪は残してください', vi: 'Giữ phần mái giúp tôi' }],
}

/** Answers by schema; `turn` decides the reply to a learner line (help lines get HELP). */
function network(turn: (n: number) => object = () => TURN) {
  sent = []
  let turns = 0
  setAiFetch(async (_u, init) => {
    const body = JSON.parse(init!.body as string)
    const schema = body.response_format.json_schema.name as string
    const user = JSON.parse(body.messages[1].content)
    sent.push({ schema, user })
    let content: object
    if (schema === 'kaiwa_debrief') content = DEBRIEF
    else if (schema === 'kaiwa_card') content = CARD
    else if ('help' in user) content = HELP
    else if ('line' in user) content = turn(++turns)
    else content = OPENING
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) }, finish_reason: 'stop' }] }), { status: 200 })
  })
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/luyen']}>
      <PracticePage />
    </MemoryRouter>,
  )
}

/** A word learnt today, so "Thử dùng từ đang học" offers it. */
async function learntToday(front: string, back: string) {
  const note = await addNote(d, 'x', { front, back })
  const card = (await d.cards.where('noteId').equals(note.id).first())!
  await d.reviewLogs.add({
    id: newId(), cardId: card.id, rating: 3, reviewedAt: Math.max(dayStart(Date.now(), 4), Date.now() - 60_000), durationMs: 1000,
    mode: 'srs', deckId: 'x', newNote: true,
    fsrsLog: { rating: 3, state: 0, due: 0, stability: 0, difficulty: 0, scheduled_days: 0, learning_steps: 0, review: 0 },
  })
  return note
}

const box = () => screen.getByRole('textbox', { name: /^Câu của bạn/ })
const chat = () => screen.getByRole('list', { name: 'Hội thoại' })

/** Picks "Xin sếp nghỉ phép về nước" at N2 and opens its card. */
async function openLeaveCard() {
  renderPage()
  await userEvent.click(await screen.findByRole('radio', { name: 'N2' }))
  await userEvent.click(screen.getByRole('radio', { name: 'Công việc' }))
  await userEvent.click(screen.getByRole('radio', { name: /Xin sếp nghỉ phép về nước/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Xem thẻ vai' }))
  await screen.findByRole('heading', { name: /Thẻ vai: Xin sếp nghỉ phép về nước/ })
}

/** Bắt đầu, once enabled (it waits for the session words to load). */
async function begin() {
  const button = screen.getByRole('button', { name: 'Bắt đầu' })
  await waitFor(() => expect(button).toBeEnabled())
  await userEvent.click(button)
  await screen.findByRole('list', { name: 'Hội thoại' })
}

async function say(text: string, button = 'Gửi') {
  await userEvent.type(box(), text)
  await userEvent.click(screen.getByRole('button', { name: button }))
}

beforeEach(async () => {
  localStorage.clear()
  d = createDb(`t-${newId()}`)
  setDb(d)
  await d.decks.add({ id: 'x', name: 'N5', archived: false, createdAt: 0 })
  setAccount({ token: 't'.repeat(24), legacy: false })
})
afterEach(() => setAiFetch())

describe('Luyện giao tiếp › Nhập vai: chọn tình huống và thẻ vai', () => {
  it('opens on Nhập vai at N3; the area filter narrows the list; the card shows the task, steps and register, phrases folded; nothing is sent', async () => {
    await learntToday('引き継ぎ', 'ひきつぎ · bàn giao')
    network()
    renderPage()
    expect(await screen.findByRole('radio', { name: 'Nhập vai' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'N3' })).toBeChecked()
    expect(screen.getByRole('radio', { name: /Điều hoà trong phòng bị hỏng/ })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: 'Giao lưu' }))
    expect(screen.queryByRole('radio', { name: /Điều hoà trong phòng bị hỏng/ })).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Rủ bạn đi xem pháo hoa/ })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('radio', { name: 'Công việc' }))
    await userEvent.click(screen.getByRole('radio', { name: /Xin sếp nghỉ phép về nước/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Xem thẻ vai' }))
    await screen.findByRole('heading', { name: /Thẻ vai: Xin sếp nghỉ phép về nước/ })
    expect(screen.getByText(/Anh trai bạn cưới vào ngày 20/)).toBeInTheDocument()
    expect(screen.getByText(/木村課長/)).toBeInTheDocument()
    expect(screen.getByText(/Kính ngữ \(công việc\) · cấp N3/)).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Các bước' })).getAllByRole('listitem')).toHaveLength(3)
    // The word is to be recalled in the talk: only how many there are shows here, not the word.
    expect(await screen.findByText('Phải dùng 1 từ đang học')).toBeInTheDocument()
    expect(screen.queryByText('引き継ぎ')).not.toBeInTheDocument()
    expect(screen.getByText('兄の結婚式がありまして…')).not.toBeVisible()
    expect(sent).toHaveLength(0)

    await userEvent.click(screen.getByRole('button', { name: 'Chọn tình huống khác' }))
    expect(await screen.findByRole('button', { name: 'Xem thẻ vai' })).toBeInTheDocument()
  })

  it('Tự tạo tình huống: one request with the idea and level builds the card, which then opens', async () => {
    network()
    renderPage()
    await userEvent.click(await screen.findByRole('radio', { name: /Tự tạo tình huống/ }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Tình huống tự nhập' }), 'đi cắt tóc, giữ phần mái')
    await userEvent.click(screen.getByRole('button', { name: 'Dựng thẻ vai' }))
    await screen.findByRole('heading', { name: 'Thẻ vai: Cắt tóc' })
    expect(sent).toEqual([{ schema: 'kaiwa_card', user: { idea: 'đi cắt tóc, giữ phần mái', level: 'N3' } }])
    expect(screen.getByText(/美容師/)).toBeInTheDocument()
    expect(screen.queryByText(/gội đầu tính thêm/)).not.toBeInTheDocument() // the partner's side stays hidden
  })
})

describe('Luyện giao tiếp › Nhập vai: hội thoại', () => {
  it('Bắt đầu sends the card (with the partner’s hidden side), level and words; the partner opens; reading and meaning are folded', async () => {
    await learntToday('引き継ぎ', 'ひきつぎ · bàn giao')
    network()
    await openLeaveCard()
    await begin()
    expect(sent).toHaveLength(1)
    expect(sent[0].schema).toBe('kaiwa_turn')
    expect(sent[0].user).toMatchObject({
      card: { title: 'Xin sếp nghỉ phép về nước', register: 'kinh_ngu', partner: { name: '木村課長' } },
      level: 'N2',
      words: [{ index: 1, front: '引き継ぎ', back: 'ひきつぎ · bàn giao', used: false }],
      history: [],
      turnsLeft: 12,
    })
    // The word stays hidden: the learner sees the idea to get across.
    const missions = screen.getByRole('list', { name: 'Ý cần nói' })
    expect(within(missions).getByText('Nói bạn sẽ giao lại việc cho đồng nghiệp trước khi nghỉ')).toBeInTheDocument()
    expect(screen.queryByText('引き継ぎ')).not.toBeInTheDocument()
    expect((sent[0].user.card as { partnerBriefVi: string }).partnerBriefVi).toMatch(/kiểm kê/)
    expect(sent[0].user).not.toHaveProperty('line')
    expect(within(chat()).getByText('木村課長')).toBeInTheDocument()
    expect(within(chat()).getByText('うん、どうした？')).toHaveAttribute('lang', 'ja')
    expect(within(chat()).getByText('Ừ, có chuyện gì thế?')).not.toBeVisible()
    expect(screen.getByText(/còn 12 lượt/)).toBeInTheDocument()
  })

  it('a line: the reply comes in character, the coach note waits folded, a step ticks off, the word used shows; history goes with the next line', async () => {
    await learntToday('引き継ぎ', 'ひきつぎ · bàn giao')
    network()
    await openLeaveCard()
    await begin()
    await say('来月休みがほしいです。引き継ぎもします。')

    await within(chat()).findByText('休み？いつから？')
    expect(sent[1].user).toMatchObject({ opening: 'うん、どうした？', history: [], line: '来月休みがほしいです。引き継ぎもします。' })
    expect(within(chat()).getByText('Nên sửa')).toBeInTheDocument()
    // Folded: no grading in the middle of the talk; the learner opens it when they want.
    const better = within(chat()).getByText('来月、休ませていただけないでしょうか。')
    expect(better).not.toBeVisible()
    expect(better.closest('details')).not.toHaveAttribute('open')
    expect(within(within(chat()).getByRole('list', { name: 'Từ đã dùng' })).getByText('引き継ぎ')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Ý cần nói' })).getByText(/tự nhớ ra/)).toBeInTheDocument()
    expect(sent[1].user).toMatchObject({ words: [{ used: false, ideaVi: 'Nói bạn sẽ giao lại việc cho đồng nghiệp trước khi nghỉ' }], turnsLeft: 11 })
    expect(within(screen.getByRole('list', { name: 'Các bước' })).getByText(/Xin phép nói chuyện/).closest('li')).toHaveClass('is-done')
    expect(screen.getByText(/còn 11 lượt/)).toBeInTheDocument()
    expect(box()).toHaveValue('')

    await say('18日から22日までです。')
    await waitFor(() => expect(sent).toHaveLength(3))
    expect(sent[2].user).toMatchObject({
      history: [{ learner: '来月休みがほしいです。引き継ぎもします。', partner: '休み？いつから？' }],
      line: '18日から22日までです。',
      words: [{ used: true }],
    })
    expect(sent[2].user).not.toHaveProperty('opening')
  })

  it('Gợi ý từ opens the meaning, then the first kana, then the word; used then, the summary says it took a hint and round 2 asks it again', async () => {
    await learntToday('引き継ぎ', 'ひきつぎ · bàn giao')
    network()
    await openLeaveCard()
    await begin()
    const missions = () => screen.getByRole('list', { name: 'Ý cần nói' })
    await userEvent.click(within(missions()).getByRole('button', { name: 'Gợi ý từ cho ý 1' }))
    expect(within(missions()).getByText('Nghĩa: bàn giao')).toBeInTheDocument()
    await userEvent.click(within(missions()).getByRole('button', { name: 'Gợi ý từ cho ý 1' }))
    expect(within(missions()).getByText('Bắt đầu bằng 「ひ」, 4 chữ kana')).toBeInTheDocument()
    expect(within(missions()).queryByText('引き継ぎ')).not.toBeInTheDocument()
    await userEvent.click(within(missions()).getByRole('button', { name: 'Gợi ý từ cho ý 1' }))
    expect(within(missions()).getByText('引き継ぎ')).toBeInTheDocument()
    expect(within(missions()).queryByRole('button', { name: 'Gợi ý từ cho ý 1' })).not.toBeInTheDocument()

    await say('引き継ぎをします。')
    await within(chat()).findByText('休み？いつから？')
    expect(within(missions()).getByText(/dùng nhờ gợi ý/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Kết thúc' }))
    const summary = await screen.findByRole('region', { name: /Tổng kết/ })
    const results = within(summary).getByRole('list', { name: 'Từ đang học trong buổi này' })
    expect(within(results).getByText('dùng nhờ gợi ý')).toBeInTheDocument()
    expect(within(summary).getByText(/tự nhớ ra 0\/1/)).toBeInTheDocument()
    await userEvent.click(within(summary).getByRole('button', { name: 'Làm lại tình huống này' }))
    expect(await screen.findByText('Phải dùng 1 từ đang học')).toBeInTheDocument()
  })

  it('the partner wraps up with a word unused: Nói tiếp để dùng nốt keeps the talk going', async () => {
    await learntToday('引き継ぎ', 'ひきつぎ · bàn giao')
    network(() => ({ ...TURN, replyJa: 'わかった。じゃあね。', finished: true }))
    await openLeaveCard()
    await begin()
    await say('来月休みがほしいです。')
    expect(await screen.findByText(/còn 1 ý chưa nói bằng từ đang học/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Nói tiếp để dùng nốt' }))
    expect(box()).toBeInTheDocument()
  })

  it('a line in Vietnamese asks how to say it: the partner waits, the ways to say it fill the box, no turn is used', async () => {
    network()
    await openLeaveCard()
    await begin()
    await userEvent.type(box(), 'tôi muốn xin nghỉ 5 ngày')
    expect(screen.getByText(/Câu có tiếng Việt/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Hỏi cách nói' }))

    const help = await within(chat()).findByRole('listitem', { name: 'Cách nói' })
    expect(sent[1].user).toMatchObject({ help: 'tôi muốn xin nghỉ 5 ngày', history: [] })
    expect(sent[1].user).not.toHaveProperty('line')
    expect(within(help).getByText('5日間お休みをいただきたいのですが。')).toBeInTheDocument()
    expect(screen.getByText(/còn 12 lượt/)).toBeInTheDocument()
    await userEvent.click(within(help).getAllByRole('button', { name: 'Dùng câu này' })[0])
    expect(box()).toHaveValue('5日間お休みをいただきたいのですが。')
    expect(screen.getByRole('button', { name: 'Gửi' })).toBeInTheDocument()
  })

  it('Gợi ý shows what could come next from the partner’s last turn and fills the box', async () => {
    network()
    await openLeaveCard()
    await begin()
    await userEvent.click(screen.getByRole('button', { name: 'Gợi ý' }))
    const hints = screen.getByRole('list', { name: 'Gợi ý' })
    expect(within(hints).getByText('今、少しよろしいでしょうか。')).toBeInTheDocument()
    await userEvent.click(within(hints).getAllByRole('button', { name: 'Dùng câu này' })[0])
    expect(box()).toHaveValue('今、少しよろしいでしょうか。')
    expect(screen.queryByRole('list', { name: 'Gợi ý' })).not.toBeInTheDocument()
  })

  it('Thoát before any line goes back to the card', async () => {
    network()
    await openLeaveCard()
    await begin()
    await userEvent.click(screen.getByRole('button', { name: 'Thoát' }))
    expect(await screen.findByRole('heading', { name: /Thẻ vai: Xin sếp nghỉ phép về nước/ })).toBeInTheDocument()
  })
})

describe('Luyện giao tiếp › Nhập vai: tổng kết và làm lại', () => {
  it('when the partner wraps up: Xem tổng kết; the debrief judges the task, hides the better line behind the hint, saves phrases as cards, and Làm lại opens round 2', async () => {
    network((n) => (n === 1 ? TURN : { ...TURN, replyJa: 'わかった。じゃあ、よろしくね。', stepsDone: [2, 3], finished: true, coachStatus: 'tot', coachBetterJa: null, coachNoteVi: null }))
    await openLeaveCard()
    await begin()
    await say('来月休みがほしいです。')
    await within(chat()).findByText('休み？いつから？')
    await say('18日から22日までです。山田さんに引き継ぎをお願いします。')
    expect(await screen.findByText(/Đã xong việc!/)).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: /^Câu của bạn/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Xem tổng kết' }))

    const summary = await screen.findByRole('region', { name: /Tổng kết/ })
    await within(summary).findByText('Xong một phần')
    const debriefReq = sent.find((s) => s.schema === 'kaiwa_debrief')!
    expect(debriefReq.user).toMatchObject({
      level: 'N2',
      stepsDone: [1, 2, 3],
      transcript: [
        { turn: 1, learner: '来月休みがほしいです。', partner: '休み？いつから？' },
        { turn: 2, learner: '18日から22日までです。山田さんに引き継ぎをお願いします。', partner: 'わかった。じゃあ、よろしくね。' },
      ],
    })
    expect(within(summary).getByText(/xong 3\/3 bước/)).toBeInTheDocument()
    const fixes = within(summary).getByRole('list', { name: 'Câu nên sửa' })
    expect(within(fixes).getAllByRole('listitem')).toHaveLength(1) // the fix for a line that does not exist is dropped
    expect(within(fixes).getByText('来月休みがほしいです。')).toBeInTheDocument()
    expect(within(fixes).getByText(/thử cách xin phép khiêm nhường hơn/)).toBeInTheDocument()
    expect(within(fixes).queryByText('来月、休ませていただけないでしょうか。')).not.toBeInTheDocument()
    await userEvent.type(within(fixes).getByLabelText('Thử nói lại câu 1'), '休ませていただけませんか。')
    await userEvent.click(within(fixes).getByRole('button', { name: 'Xem cách nói hay hơn' }))
    expect(within(fixes).getByText('来月、休ませていただけないでしょうか。')).toBeInTheDocument()

    // Phrases become cards in a new "Hội thoại" deck.
    expect(within(within(summary).getByRole('list', { name: 'Cụm hay' })).getByText('引き継ぎ')).toBeInTheDocument()
    await userEvent.click(within(summary).getByRole('button', { name: 'Lưu 2 cụm thành thẻ' }))
    expect(await within(summary).findByText(/Đã lưu 2 thẻ vào tập “Hội thoại”/)).toBeInTheDocument()
    const deck = (await d.decks.toArray()).find((x) => x.name === 'Hội thoại')!
    const notes = await d.notes.where('deckId').equals(deck.id).toArray()
    expect(notes.map((n) => [n.front, n.back]).sort()).toEqual([
      ['休ませていただけないでしょうか', 'やすませていただけないでしょうか\nCho phép tôi nghỉ được không ạ (xin phép cấp trên)'],
      ['引き継ぎ', 'ひきつぎ\nbàn giao công việc'],
    ])

    // Round 2: back to the card with what to try, then the opening carries it.
    await userEvent.click(within(summary).getByRole('button', { name: 'Làm lại tình huống này' }))
    await screen.findByRole('heading', { name: /Thẻ vai: Xin sếp nghỉ phép về nước.*Lần 2/ })
    expect(within(screen.getByRole('list', { name: 'Lần này thử dùng' })).getByText('来月、休ませていただけないでしょうか。')).toBeInTheDocument()
    await begin()
    expect(sent.at(-1)!.user).toMatchObject({
      history: [],
      retry: { focus: ['来月、休ませていただけないでしょうか。', 'Đưa ra kế hoạch bàn giao trước khi sếp hỏi.'], twist: false },
    })
  })

  it('Kết thúc after a line opens the debrief; saving the same phrases again skips the ones already in the deck', async () => {
    network()
    await openLeaveCard()
    await begin()
    await say('来月休みがほしいです。')
    await within(chat()).findByText('休み？いつから？')
    await userEvent.click(screen.getByRole('button', { name: 'Kết thúc' }))
    const summary = await screen.findByRole('region', { name: /Tổng kết/ })
    await within(summary).findByText('Xong một phần')
    await userEvent.click(within(summary).getByRole('button', { name: 'Lưu 2 cụm thành thẻ' }))
    await within(summary).findByText(/Đã lưu 2 thẻ/)

    await userEvent.click(within(summary).getByRole('button', { name: 'Làm lại, đổi diễn biến' }))
    await begin()
    expect(sent.at(-1)!.user).toMatchObject({ retry: { twist: true } })
    await say('休ませていただけないでしょうか。')
    await within(chat()).findByText('休み？いつから？')
    await userEvent.click(screen.getByRole('button', { name: 'Kết thúc' }))
    const again = await screen.findByRole('region', { name: /Tổng kết/ })
    await within(again).findByText('Xong một phần')
    await userEvent.selectOptions(within(again).getByLabelText('Lưu vào tập'), 'Hội thoại')
    await userEvent.click(within(again).getByRole('button', { name: 'Lưu 2 cụm thành thẻ' }))
    expect(await within(again).findByText(/Đã lưu 0 thẻ vào tập “Hội thoại” \(bỏ qua 2 cụm đã có\)/)).toBeInTheDocument()
  })
})
