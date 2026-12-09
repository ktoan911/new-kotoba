import { describe, expect, it } from 'vitest'
import { fitWithin, resizeImageToDataUrl } from './image'

describe('fitWithin', () => {
  it('scales the longer side down to the limit, keeping the ratio', () => {
    expect(fitWithin(1600, 800, 400)).toEqual({ width: 400, height: 200 })
    expect(fitWithin(800, 1600, 400)).toEqual({ width: 200, height: 400 })
  })

  it('leaves an image that already fits unchanged', () => {
    expect(fitWithin(300, 200, 400)).toEqual({ width: 300, height: 200 })
    expect(fitWithin(400, 400, 400)).toEqual({ width: 400, height: 400 })
  })

  it('never rounds a side down to zero', () => {
    expect(fitWithin(4000, 1, 400)).toEqual({ width: 400, height: 1 })
  })
})

describe('resizeImageToDataUrl', () => {
  it('refuses a file that is not an image, with a Vietnamese message', async () => {
    await expect(resizeImageToDataUrl(new Blob(['x'], { type: 'text/plain' }))).rejects.toThrow('Tệp này không phải ảnh')
  })
})
