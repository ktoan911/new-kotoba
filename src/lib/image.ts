/** Illustration images for notes (TK §9 form): shrunk in a canvas and stored as a data URL. */

const QUALITY = 0.85

/** Size that fits in a `max` × `max` square, keeping the ratio; an image that already fits is unchanged. */
export function fitWithin(w: number, h: number, max: number): { width: number; height: number } {
  if (w <= max && h <= max) return { width: w, height: h }
  const scale = max / Math.max(w, h)
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) }
}

interface Decoded {
  source: CanvasImageSource
  width: number
  height: number
  release: () => void
}

/**
 * Decodes with `createImageBitmap` where it exists, else through an `<img>` and an object URL.
 * `img.decode()` always settles (load events may never fire where nothing renders, e.g. jsdom).
 */
async function decode(file: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file)
    return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => {} }
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * The image shrunk so its longer side is at most `maxSize` px, as a WebP data URL (JPEG 0.85 on a white
 * background where the browser cannot encode WebP). Rejects with a Vietnamese message.
 */
export async function resizeImageToDataUrl(file: Blob, maxSize = 400): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Tệp này không phải ảnh.')
  const image = await decode(file)
  try {
    if (image.width === 0 || image.height === 0) throw new Error('Không đọc được ảnh.')
    const { width, height } = fitWithin(image.width, image.height, maxSize)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Trình duyệt không thu nhỏ được ảnh.')
    ctx.drawImage(image.source, 0, 0, width, height)
    const webp = canvas.toDataURL('image/webp', QUALITY)
    if (webp.startsWith('data:image/webp')) return webp
    // JPEG has no transparency: paint white behind the image instead of letting it turn black.
    ctx.globalCompositeOperation = 'destination-over'
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    return canvas.toDataURL('image/jpeg', QUALITY)
  } finally {
    image.release()
  }
}
