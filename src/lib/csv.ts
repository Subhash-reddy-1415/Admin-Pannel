/** CSV helpers. Cells that start with = + - @ are prefixed so spreadsheets never run them as formulas. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}
export const toCsv = (rows: string[][]): string => rows.map((r) => r.map(csvCell).join(',')).join('\n')
