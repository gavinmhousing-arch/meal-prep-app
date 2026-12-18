import { useState } from 'react'
import { styleEmoji } from '../features/meals/styles'

/** Thumbnail image that falls back to a food emoji if the picture can't load. */
export default function Thumb({ src, style, className, children }: {
  src: string | null
  style: string
  className?: string
  children?: React.ReactNode
}) {
  const [broken, setBroken] = useState(false)
  const show = src && !broken
  return (
    <div className={className} style={show ? { backgroundImage: `url("${src}")` } : undefined}>
      {show ? <img src={src} alt="" style={{ display: 'none' }} onError={() => setBroken(true)} /> : styleEmoji(style)}
      {children}
    </div>
  )
}
