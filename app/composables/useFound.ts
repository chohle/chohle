import type { Ref } from 'vue'

/**
 * For a detail page: stop with the error page when the record it is about could
 * not be loaded (deleted, a mistyped address, an old link), instead of crashing
 * on missing data or rendering an empty shell. A missing record is a 404; any
 * other failure keeps its own status.
 */
export function useFound<T>(
  data: Ref<T | null | undefined>,
  error: Ref<{ statusCode?: number } | null | undefined>
): void {
  if (data.value) return
  const status = error.value?.statusCode
  throw createError({
    statusCode: !status || status === 400 ? 404 : status,
    statusMessage: 'Not found',
    fatal: true
  })
}
