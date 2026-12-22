import { describe, expect, it } from 'vitest'
import { boardStages, lifecycleStages } from '../shared/utils/projectStages'

describe('project stages', () => {
  it('gives each direction its own board columns', () => {
    expect(boardStages('sales')).toEqual(['lead', 'contacted', 'proposal', 'won'])
    expect(boardStages('procurement')).toEqual(['need', 'requested', 'received', 'accepted'])
  })

  it('lets a sales project live on after the board, a procurement one not', () => {
    expect(lifecycleStages('sales')).toEqual([
      'lead',
      'contacted',
      'proposal',
      'won',
      'active',
      'completed'
    ])
    expect(lifecycleStages('procurement')).toEqual(boardStages('procurement'))
  })

  it('never mixes the two directions', () => {
    const sales = new Set<string>(lifecycleStages('sales'))
    expect(lifecycleStages('procurement').some((s) => sales.has(s))).toBe(false)
  })
})
