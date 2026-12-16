import { describe, expect, it } from 'vitest'
import { ImageError, prepareImage } from './image'

describe('prepareImage', () => {
  it('refuses files that are not pictures, and pictures over 25 MB, before decoding', async () => {
    await expect(prepareImage(new File(['x'], 'a.pdf', { type: 'application/pdf' }))).rejects.toEqual(new ImageError('Chỉ gửi được tệp ảnh.'))
    const huge = new File(['x'], 'big.jpg', { type: 'image/jpeg' })
    Object.defineProperty(huge, 'size', { value: 26 * 1024 * 1024 })
    await expect(prepareImage(huge)).rejects.toEqual(new ImageError('Ảnh quá lớn (tối đa 25 MB).'))
  })
})
