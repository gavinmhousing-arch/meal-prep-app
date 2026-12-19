/** A recipe photo, shrunk on the phone before it's sent to the recipe reader. */
export interface RecipePhoto {
  id: string
  preview: string // data: URL for showing it on screen
  data: string // the same JPEG as base64, without the data: prefix
}

export const MAX_PHOTOS = 6
// Long edge in pixels: sharp enough to read small cookbook print, small enough to upload quickly.
const MAX_EDGE = 1568

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error(`Couldn't open ${file.name || 'that photo'}. Try a different photo.`))
    }
    img.src = url
  })
}

/** Turns a picked photo (any format the phone can show, HEIC included) into a smaller JPEG. */
export async function preparePhoto(file: File): Promise<RecipePhoto> {
  const img = await loadImage(file)
  const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.naturalWidth * scale)
  canvas.height = Math.round(img.naturalHeight * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error("Your phone couldn't process that photo.")
  ctx.fillStyle = '#fff' // screenshots with see-through parts become white, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  URL.revokeObjectURL(img.src)
  const preview = canvas.toDataURL('image/jpeg', 0.85)
  return { id: crypto.randomUUID(), preview, data: preview.slice(preview.indexOf(',') + 1) }
}
