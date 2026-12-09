import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useHasVoice } from './useHasVoice'

describe('useHasVoice', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('là false khi trình duyệt không có Web Speech', () => {
    const { result } = renderHook(() => useHasVoice('ja-JP'))
    expect(result.current).toBe(false)
  })

  it('cập nhật khi trình duyệt báo voiceschanged', () => {
    let voices: Pick<SpeechSynthesisVoice, 'lang' | 'name'>[] = []
    const synth = Object.assign(new EventTarget(), { getVoices: () => voices })
    vi.stubGlobal('speechSynthesis', synth)
    const { result } = renderHook(() => useHasVoice('ja-JP'))
    expect(result.current).toBe(false)
    act(() => {
      voices = [{ lang: 'ja-JP', name: 'Kyoko' }]
      synth.dispatchEvent(new Event('voiceschanged'))
    })
    expect(result.current).toBe(true)
  })
})
