import { describe, expect, it } from 'vitest'
import { csvCell, toCsv } from './csv'

describe('csv export safety', () => {
  it('neutralises spreadsheet formulas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('+91 99999')).toBe("'+91 99999")
    expect(csvCell('@sum')).toBe("'@sum")
  })
  it('quotes commas and keeps plain text', () => {
    expect(toCsv([['a,b', 'plain']])).toBe('"a,b",plain')
  })
})
