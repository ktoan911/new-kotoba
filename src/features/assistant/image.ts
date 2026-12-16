/**
 * Pictures for the Trợ lý: decoded in the browser, scaled down and re-encoded as JPEG, so a phone photo of
 * several MB goes to the server as a `data:` URL of a few hundred KB (BODY_MAX.ai holds three of them). The
 * re-encoding also drops the photo's metadata (place, camera).
 */

/** Pictures one message may carry. */
export const IMAGES_PER_MESSAGE = 3
/** The longest side tried first, then smaller ones until the picture fits `IMAGE_URL_MAX`. */
const SIDES = [1600, 1280, 1024, 768]
const QUALITIES = [0.85, 0.72]
/** Characters of one picture's `data:` URL. */
export const IMAGE_URL_MAX = 1_000_000
/** Files larger than this are refused before decoding. */
const FILE_MAX = 25 * 1024 * 1024

/** A picture that cannot be used; the message is shown as it is. */
export class ImageError extends Error {}

type Source = { width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; close: () => void }

async function decode(file: Blob): Promise<Source> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file)
      return { width: bmp.width, height: bmp.height, draw: (ctx, w, h) => ctx.drawImage(bmp, 0, 0, w, h), close: () => bmp.close() }
    } catch {
      // fall back to <img>, which some browsers decode more formats with
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return { width: img.naturalWidth, height: img.naturalHeight, draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h), close: () => URL.revokeObjectURL(url) }
  } catch {
    URL.revokeObjectURL(url)
    throw new ImageError('Không đọc được ảnh này. Hãy dùng ảnh JPG, PNG hoặc WebP.')
  }
}

/** A picture file as a JPEG `data:` URL of at most `IMAGE_URL_MAX` characters. */
export async function prepareImage(file: Blob): Promise<string> {
  if (!file.type.startsWith('image/')) throw new ImageError('Chỉ gửi được tệp ảnh.')
  if (file.size > FILE_MAX) throw new ImageError('Ảnh quá lớn (tối đa 25 MB).')
  const src = await decode(file)
  try {
    if (!src.width || !src.height) throw new ImageError('Không đọc được ảnh này. Hãy dùng ảnh JPG, PNG hoặc WebP.')
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new ImageError('Trình duyệt này không xử lý được ảnh.')
    for (const side of SIDES) {
      const scale = Math.min(1, side / Math.max(src.width, src.height))
      canvas.width = Math.max(1, Math.round(src.width * scale))
      canvas.height = Math.max(1, Math.round(src.height * scale))
      // A white page under transparent PNGs, which JPEG would otherwise turn black.
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      src.draw(ctx, canvas.width, canvas.height)
      for (const q of QUALITIES) {
        const url = canvas.toDataURL('image/jpeg', q)
        if (url.startsWith('data:image/jpeg') && url.length <= IMAGE_URL_MAX) return url
      }
    }
    throw new ImageError('Ảnh quá lớn, không thu nhỏ được. Hãy thử ảnh khác.')
  } finally {
    src.close()
  }
}
