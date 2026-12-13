import { describe, expect, it } from 'vitest'
import { isAmount, isEmail, trimmed } from './form.ts'

describe('isEmail', () => {
  it.each(['ada@larkspur.test', '  ada@larkspur.test  '])('given %j, is an email', (text) => {
    expect(isEmail(text)).toBe(true)
  })

  it.each(['', 'ada', 'ada@larkspur', 'ada @larkspur.test', '@larkspur.test'])('given %j, is not', (text) => {
    expect(isEmail(text)).toBe(false)
  })
})

describe('isAmount', () => {
  it.each(['0', '12', '12.5', '12.50', ' 12.50 '])('given %j, is an amount', (text) => {
    expect(isAmount(text)).toBe(true)
  })

  it.each(['', '-1', '1.234', '1.', '.5', 'lots', '1,000'])('given %j, is not', (text) => {
    expect(isAmount(text)).toBe(false)
  })
})

describe('trimmed', () => {
  it('takes the spaces off every value and keeps the keys', () => {
    expect(trimmed({ name: '  Reno ', city: 'Sparks' })).toEqual({ name: 'Reno', city: 'Sparks' })
  })
})
