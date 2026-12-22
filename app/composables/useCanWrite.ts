import { mayWrite } from '~~/shared/permissions'

/**
 * False for an account that only reads (an accountant). The server refuses
 * its changes anyway; this keeps the interface from offering them.
 */
export function useCanWrite() {
  const { user } = useUserSession()
  return computed(() => mayWrite(user.value?.role))
}
