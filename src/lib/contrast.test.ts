import { describe, expect, it } from 'vitest'
import { contrastWithWhite } from './contrast'

describe('contrast with white', () => {
  it('matches the known values', () => {
    expect(contrastWithWhite('#000000')).toBeCloseTo(21, 0)
    expect(contrastWithWhite('#FFFFFF')).toBeCloseTo(1, 1)
    expect(contrastWithWhite('#8E1B4B')).toBeGreaterThan(7) // the admin panel maroon
    expect(contrastWithWhite('#FFFF00')).toBeLessThan(1.5) // yellow is far too light
  })
  it('rejects anything that is not a six digit colour', () => { expect(contrastWithWhite('red')).toBe(0); expect(contrastWithWhite('#FFF')).toBe(0) })
})
