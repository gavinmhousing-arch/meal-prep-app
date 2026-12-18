/** Starter styles for grouping meals. New styles can be typed in freely. */
export const DEFAULT_STYLES = [
  'Mexican', 'Italian', 'Pasta', 'Asian', 'Indian', 'Mediterranean', 'American',
  'Roast', 'Stir Fry', 'Bowls', 'Soups & Stews', 'Salads', 'Breakfast', 'Snacks', 'Dessert',
]

const EMOJI: Record<string, string> = {
  mexican: '🌮', italian: '🍝', pasta: '🍝', asian: '🥢', indian: '🍛', mediterranean: '🫒',
  american: '🍔', roast: '🍗', 'stir fry': '🥘', bowls: '🥗', 'soups & stews': '🍲',
  salads: '🥬', breakfast: '🍳', snacks: '🥨', dessert: '🍰',
}

export function styleEmoji(style: string): string {
  return EMOJI[style.toLowerCase()] ?? '🍱'
}

export const PLATFORM_LABEL: Record<string, string> = {
  tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube', website: 'Website', other: 'Added by hand',
}

/** Pulls the first web link out of shared text like "Check this out! https://vm.tiktok.com/abc". */
export function findUrl(text: string): string | null {
  const m = text.match(/https?:\/\/[^\s<>"']+/i)
  return m ? m[0].replace(/[).,!?]+$/, '') : null
}
