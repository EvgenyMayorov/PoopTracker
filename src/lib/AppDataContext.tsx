// Part 1: imports, types, context creation
import { createContext, useCallback, useContext, useEffect, useState, useRef, useMemo } from 'react'
import {
  apiSync,
  Profile,
  PoopEvent,
  BallastEvent,
  Friend,
  ReactionCounts,
  Comment,
  SyncData,
} from './api'

type SyncKey = typeof SYNC_KEY_PREFIX

export interface AppDataState {
  profiles: Profile[]
  events: PoopEvent[]
  ballast_events: BallastEvent[]
  friends: Friend[]
  blocked_users: Profile[]
  reactions: Record<string, ReactionCounts>
  comments: Record<string, Comment[]>
  notifications: any[]
  loading: boolean
  error: string | null
}

export interface AppDataActions {
  sync: () => Promise<void>
  setSnapshot: (partial: Partial<AppDataState>) => void
  update: (mutator: (prev: AppDataState) => AppDataState) => void
}

const SYNC_KEY_PREFIX = 'pooptrack_sync_'
const syncKey = (userId: string) => `${SYNC_KEY_PREFIX}${userId}`

export const AppDataContext = createContext<AppDataState & AppDataActions | null>(null)

export function useAppData(): AppDataState & AppDataActions {
  const ctx = useContext(AppDataContext)
  if (!ctx) throw new Error('useAppData must be used within <AppDataProvider>')
  return ctx
}

// ===== Selectors (строгие правила из спецификации 2.2.0) =====

/** Профиль пользователя по id без учёта регистра */
export function findProfileById(data: AppDataState, id: string): Profile | null {
  const key = String(id).toLowerCase()
  return data.profiles.find((p) => String(p.id).toLowerCase() === key) ?? null
}

/** Подписчики текущего пользователя: friends.user_id === myId && status === 'accepted' → профиль follower_id */
export function getFollowers(data: AppDataState): Profile[] {
  const myId = String(data.profiles[0]?.id ?? '').toLowerCase()
  const ids = new Set<string>()
  const result: Profile[] = []
  data.friends
    .filter((f) => String(f.user_id).toLowerCase() === myId && f.status === 'accepted')
    .forEach((f) => {
      const target = String(f.follower_id ?? '').toLowerCase()
      if (ids.has(target)) return
      ids.add(target)
      const p = findProfileById(data, f.follower_id ?? '')
      if (p) result.push(p)
    })
  return result
}

/** Подписки текущего пользователя: friends.follower_id === myId && status === 'accepted' → профиль user_id */
export function getFollowing(data: AppDataState): Profile[] {
  const myId = String(data.profiles[0]?.id ?? '').toLowerCase()
  const ids = new Set<string>()
  const result: Profile[] = []
  data.friends
    .filter((f) => String(f.follower_id).toLowerCase() === myId && f.status === 'accepted')
    .forEach((f) => {
      const target = String(f.user_id).toLowerCase()
      if (ids.has(target)) return
      ids.add(target)
      const p = findProfileById(data, f.user_id)
      if (p) result.push(p)
    })
  return result
}

/** Входящие заявки: friends.user_id === myId && status === 'pending' → профиль follower_id */
export function getIncomingRequests(data: AppDataState): Profile[] {
  const myId = String(data.profiles[0]?.id ?? '').toLowerCase()
  const ids = new Set<string>()
  const result: Profile[] = []
  data.friends
    .filter((f) => String(f.user_id).toLowerCase() === myId && f.status === 'pending')
    .forEach((f) => {
      const target = String(f.follower_id ?? '').toLowerCase()
      if (ids.has(target)) return
      ids.add(target)
      const p = findProfileById(data, f.follower_id ?? '')
      if (p) result.push(p)
    })
  return result
}

// ===== Provider =====

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppDataState>({
    profiles: [],
    events: [],
    ballast_events: [],
    friends: [],
    blocked_users: [],
    reactions: {},
    comments: {},
    notifications: [],
    loading: true,
    error: null,
  })
  const userIdRef = useRef<string | null>(null)

  const persist = useCallback((next: AppDataState) => {
    try {
      const uid = userIdRef.current || dataUserId(next)
      userIdRef.current = uid
      if (uid) localStorage.setItem(syncKey(uid), JSON.stringify(next))
    } catch { /* ignore */ }
  }, [])

  function dataUserId(d: AppDataState): string | null {
    return d.profiles[0]?.id ?? null
  }

  const sync = useCallback(async () => {
    const token = localStorage.getItem('poop_token')
    if (!token) {
      setState((prev) => ({ ...prev, loading: false }))
      return
    }
    try {
      const res = await apiSync()
      if (!res.ok || !res.data) {
        setState((prev) => ({ ...prev, loading: false, error: res.error || 'Нет данных от синхронизации' }))
        return
      }
      const data: SyncData = res.data
      const profiles: Profile[] = data.profiles || []
      if (profiles[0]?.id) userIdRef.current = profiles[0].id

      const next: AppDataState = {
        profiles,
        events: data.events || [],
        ballast_events: data.ballast_events || [],
        friends: data.friends || [],
        blocked_users: data.blocked_users || [],
        reactions: data.reactions || {},
        comments: data.comments || {},
        notifications: data.notifications || [],
        loading: false,
        error: null,
      }
      setState(next)
      persist(next)
    } catch (err: any) {
      setState((prev) => ({ ...prev, loading: false, error: err?.message || 'Ошибка синхронизации' }))
    }
  }, [persist])

  useEffect(() => {
    const token = localStorage.getItem('poop_token')
    if (token) {
      void sync()
    } else {
      setState((prev) => ({ ...prev, loading: false }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const setSnapshot = useCallback((partial: Partial<AppDataState>) => {
    setState((prev) => {
      const next = { ...prev, ...partial }
      persist(next)
      return next
    })
  }, [persist])

  const update = useCallback((mutator: (prev: AppDataState) => AppDataState) => {
    setState((prev) => {
      const next = mutator(prev)
      persist(next)
      return next
    })
  }, [persist])

  const value = useMemo(() => ({
    ...state,
    sync,
    setSnapshot,
    update,
    findProfileById,
    getFollowers,
    getFollowing,
    getIncomingRequests,
  }),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [state, sync, setSnapshot, update])

  return (
    <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>
  )
}