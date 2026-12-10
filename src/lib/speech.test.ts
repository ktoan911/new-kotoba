import { afterEach, describe, expect, it, vi } from 'vitest'
import { getVoice, japaneseLines, speak, subscribeVoices } from './speech'

type FakeVoice = Pick<SpeechSynthesisVoice, 'lang' | 'name'>

function fakeSynth(voices: FakeVoice[]) {
  return Object.assign(new EventTarget(), {
    getVoices: () => voices,
    speak: vi.fn(),
    cancel: vi.fn(),
  })
}

class FakeUtterance {
  lang = ''
  rate = 1
  voice: SpeechSynthesisVoice | null = null
  constructor(public text: string) {}
}

describe('speech', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('không có giọng ja-JP thì getVoice trả null', () => {
    vi.stubGlobal('speechSynthesis', fakeSynth([{ lang: 'en-US', name: 'Samantha' }]))
    expect(getVoice('ja-JP')).toBeNull()
  })

  it('trình duyệt không có Web Speech thì getVoice trả null và speak không làm gì', () => {
    expect('speechSynthesis' in globalThis).toBe(false)
    expect(getVoice('ja-JP')).toBeNull()
    expect(() => speak('ねこ', 'ja-JP', 1)).not.toThrow()
  })

  it('tìm giọng theo mã ngôn ngữ, chấp nhận dạng ja_JP', () => {
    vi.stubGlobal('speechSynthesis', fakeSynth([{ lang: 'vi-VN', name: 'Linh' }, { lang: 'ja_JP', name: 'Kyoko' }]))
    expect(getVoice('ja-JP')?.name).toBe('Kyoko')
    expect(getVoice('vi-VN')?.name).toBe('Linh')
  })

  it('speak đọc bằng giọng đúng ngôn ngữ và tốc độ cho trước', () => {
    const synth = fakeSynth([{ lang: 'ja-JP', name: 'Kyoko' }])
    vi.stubGlobal('speechSynthesis', synth)
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
    speak('べんきょう', 'ja-JP', 0.8)
    expect(synth.cancel).toHaveBeenCalledTimes(1)
    expect(synth.speak).toHaveBeenCalledTimes(1)
    const u = synth.speak.mock.calls[0][0] as FakeUtterance
    expect(u).toMatchObject({ text: 'べんきょう', lang: 'ja-JP', rate: 0.8 })
    expect(u.voice?.name).toBe('Kyoko')
  })

  it('speak không đọc khi không có giọng của ngôn ngữ đó', () => {
    const synth = fakeSynth([{ lang: 'en-US', name: 'Samantha' }])
    vi.stubGlobal('speechSynthesis', synth)
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
    speak('べんきょう', 'ja-JP', 1)
    expect(synth.speak).not.toHaveBeenCalled()
  })

  it('subscribeVoices báo khi danh sách giọng đổi và hủy được', () => {
    const synth = fakeSynth([])
    vi.stubGlobal('speechSynthesis', synth)
    const onChange = vi.fn()
    const unsubscribe = subscribeVoices(onChange)
    synth.dispatchEvent(new Event('voiceschanged'))
    expect(onChange).toHaveBeenCalledTimes(1)
    unsubscribe()
    synth.dispatchEvent(new Event('voiceschanged'))
    expect(onChange).toHaveBeenCalledTimes(1)
  })
})

describe('japaneseLines', () => {
  it('giữ các dòng có chữ Nhật, bỏ dòng chỉ có tiếng Việt', () => {
    expect(japaneseLines('ねこ\ncon mèo')).toBe('ねこ')
    expect(japaneseLines('学生')).toBe('学生')
    expect(japaneseLines('ｶﾀｶﾅ\nコーヒー\ncà phê')).toBe('ｶﾀｶﾅ\nコーヒー')
    expect(japaneseLines('con mèo')).toBe('')
  })
})
