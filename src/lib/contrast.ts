/** WCAG contrast of a #RRGGBB colour against white. AA for text needs at least 4.5. */
export function contrastWithWhite(hex: string): number {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex)
  if (!m) return 0
  const n = parseInt(m[1]!, 16)
  const lin = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
  return 1.05 / (L + 0.05)
}
export const MIN_TEXT_CONTRAST = 4.5
