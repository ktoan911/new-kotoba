import { describe, expect, it } from 'vitest'
import { romajiToHiragana, soundKey } from './romaji'

describe('romajiToHiragana', () => {
  it.each([
    ['gakkou', 'がっこう'], ['konnichiha', 'こんにちは'], ['shashin', 'しゃしん'], ['tyotto', 'ちょっと'], ['matcha', 'まっちゃ'],
    ["kin'en", 'きんえん'], ['honn', 'ほん'], ['onna', 'おんな'], ['zenbu', 'ぜんぶ'], ['tsukue', 'つくえ'], ['ryokou', 'りょこう'], ['ねこ', 'ねこ'],
  ])('%s → %s', (a, b) => expect(romajiToHiragana(a)).toBe(b))
})

describe('soundKey', () => {
  it('katakana, hiragana, romaji và ー là một âm', () => {
    for (const s of ['コーヒー', 'こおひい', 'koohii', 'ko-hi-', 'ｺｰﾋｰ', ' コーヒー ']) expect(soundKey(s)).toBe('こおひい')
    expect(soundKey('～さん')).toBe('さん')
    expect(soundKey('おばさん')).not.toBe(soundKey('おばあさん'))
  })
})
