import { describe, expect, it } from 'vitest'
import { maskEmail, maskPhone } from './masking'

describe('masking', () => {
  it('keeps only the last 4 digits of a phone number', () => expect(maskPhone('9000012345')).toBe('••••••2345'))
  it('keeps only the first letter of an email name', () => expect(maskEmail('ananya.reddy@example.com')).toBe('a•••@example.com'))
})
