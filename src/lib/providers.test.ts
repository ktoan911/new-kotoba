import { describe, expect, it } from 'vitest'
import {
  emptyDictionaryProvider,
  emptyHandwritingProvider,
  nullSentenceChecker,
  templateMnemonicProvider,
} from './providers'

describe('providers (bản cục bộ giai đoạn 1)', () => {
  it('từ điển trả kết quả rỗng', async () => {
    expect(await emptyDictionaryProvider.lookup('ねこ')).toEqual({ query: 'ねこ', entries: [] })
  })

  it('nhận dạng chữ viết tay trả danh sách rỗng', async () => {
    expect(await emptyHandwritingProvider.recognize([[{ x: 0, y: 0 }]])).toEqual([])
  })

  it('gợi ý mẹo nhớ trả null (giao diện ẩn tính năng)', async () => {
    expect(await templateMnemonicProvider.suggest('抱')).toBeNull()
  })

  it('kiểm tra câu trả null', async () => {
    expect(await nullSentenceChecker.check('猫が好きです。', ['猫'])).toBeNull()
  })
})
