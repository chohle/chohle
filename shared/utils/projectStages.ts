// The stages a project moves through, for both sides of the app. A sales
// project runs lead > contacted > proposal > won on the pipeline board and
// then lives on as active and completed; a procurement project has its own
// four. Kept in one place so the board, the detail page and the API cannot
// disagree about which stage belongs to which direction.

export type Direction = 'sales' | 'procurement'
export type SalesStage = 'lead' | 'contacted' | 'proposal' | 'won'
export type PostSalesStage = 'active' | 'completed'
export type ProcStage = 'need' | 'requested' | 'received' | 'accepted'
/** A column of the pipeline board. */
export type BoardStage = SalesStage | ProcStage
export type Stage = BoardStage | PostSalesStage

export type BudgetType = 'fixed' | 'hourly' | 'estimate'
export const BUDGET_TYPES: readonly BudgetType[] = ['fixed', 'hourly', 'estimate']

const SALES_BOARD: readonly SalesStage[] = ['lead', 'contacted', 'proposal', 'won']
const PROC_BOARD: readonly ProcStage[] = ['need', 'requested', 'received', 'accepted']
const SALES_LIFECYCLE: readonly Stage[] = [...SALES_BOARD, 'active', 'completed']

/** The columns of the pipeline board, in order. */
export function boardStages(direction: Direction): readonly BoardStage[] {
  return direction === 'procurement' ? PROC_BOARD : SALES_BOARD
}

/** Every stage a project of this direction can be in, in order. */
export function lifecycleStages(direction: Direction): readonly Stage[] {
  return direction === 'procurement' ? PROC_BOARD : SALES_LIFECYCLE
}
