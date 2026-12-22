import type { H3Event } from 'h3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  currentSessionId,
  requestUser,
  requireAdmin,
  requireUser,
  requireDirectionAccess,
  salesOnly,
  sessionUserOf
} from '../server/utils/sessionUser'

const eventFor = (user?: { id: number; username: string; role: 'admin' | 'member' }) =>
  ({ context: user ? { user } : {} }) as unknown as H3Event
const admin = eventFor({ id: 1, username: 'owner', role: 'admin' })
const member = eventFor({ id: 2, username: 'anna@example.com', role: 'member' })

const requireUserSession = vi.fn()
beforeEach(() => {
  requireUserSession.mockReset().mockResolvedValue({})
  vi.stubGlobal('requireUserSession', requireUserSession)
})

describe('session helpers', () => {
  it('names the session the guard found, or none', () => {
    expect(currentSessionId({ context: { sessionId: 7 } } as unknown as H3Event)).toBe(7)
    expect(currentSessionId(eventFor())).toBeNull()
  })

  it('reads the user the session guard verified, or nothing', () => {
    expect(requestUser(eventFor())).toBeUndefined()
    expect(requestUser(member)).toMatchObject({ id: 2, role: 'member' })
  })

  it('lets an admin through and refuses everyone else', async () => {
    await expect(requireAdmin(admin)).resolves.toMatchObject({ id: 1 })
    await expect(requireAdmin(member)).rejects.toMatchObject({ statusCode: 403 })
    await expect(requireAdmin(eventFor())).rejects.toMatchObject({ statusCode: 403 })
  })

  it('hands back the signed-in user, admin or member', async () => {
    await expect(requireUser(member)).resolves.toMatchObject({ id: 2 })
    await expect(requireUser(eventFor())).rejects.toMatchObject({ statusCode: 401 })
  })

  it('passes a failed session check on', async () => {
    requireUserSession.mockRejectedValue(Object.assign(new Error('x'), { statusCode: 401 }))
    await expect(requireAdmin(admin)).rejects.toMatchObject({ statusCode: 401 })
  })

  it('keeps procurement for the admin', () => {
    expect(salesOnly(member)).toBe(true)
    expect(salesOnly(admin)).toBe(false)
    expect(() => requireDirectionAccess(member, 'sales')).not.toThrow()
    expect(() => requireDirectionAccess(admin, 'procurement')).not.toThrow()
    expect(() => requireDirectionAccess(member, 'procurement')).toThrow(/Not available/)
  })

  it('puts only what the interface needs into the cookie', () => {
    const row = {
      id: 2,
      username: 'anna@example.com',
      name: 'Anna',
      role: 'member' as const,
      locale: 'de',
      password_hash: 'secret',
      status: 'active'
    }
    expect(sessionUserOf(row)).toEqual({
      id: 2,
      username: 'anna@example.com',
      name: 'Anna',
      role: 'member',
      locale: 'de'
    })
  })
})
