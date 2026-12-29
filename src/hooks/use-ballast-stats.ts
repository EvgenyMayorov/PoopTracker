import { useState, useCallback, useEffect, useRef } from 'react'
import { apiSync, apiCreateBallast, Profile } from '../lib/api'

export interface BallastEvent {
  id: string
  user_id: string
  created_at: string
}

const BALLAST_CACHE_KEY = 'ballast_events_cache'
const BALLAST_CACHE_TS_KEY = 'ballast_events_cache_ts'

// Хук для работы с событиями сброса балласта (отдельно от общей ленты events).
export function useBallastStats(profile: Profile | null) {
  const [ballastEvents, setBallastEvents] = useState<BallastEvent[]>([])
  const profileRef = useRef(profile)
  profileRef.current = profile

  useEffect(() => {
    if (!profile) return
    try {
      const cachedUserId = localStorage.getItem(`${BALLAST_CACHE_KEY}_user`)
      const raw = localStorage.getItem(BALLAST_CACHE_KEY)
      if (raw && cachedUserId === profile.id) {
        const parsed = JSON.parse(raw) as BallastEvent[]
        if (Array.isArray(parsed)) {
          setBallastEvents(parsed)
        }
      }
    } catch {
      // Игнорируем ошибки чтения кэша
    }
  }, [profile])

  const persistCache = useCallback((events: BallastEvent[], userId: string) => {
    try {
      localStorage.setItem(BALLAST_CACHE_KEY, JSON.stringify(events))
      localStorage.setItem(`${BALLAST_CACHE_KEY}_user`, userId)
      localStorage.setItem(BALLAST_CACHE_TS_KEY, new Date().toISOString())
    } catch {
      // Игнорируем ошибки доступа к localStorage
    }
  }, [])

  const fetchBallastEvents = useCallback(async () => {
    const currentProfile = profileRef.current
    if (!currentProfile) return
    const res = await apiSync()
    if (res.ok && res.data) {
      const data = (res.data.ballast_events || []).filter((e: any) => e.user_id === currentProfile.id)
      setBallastEvents(data)
      persistCache(data, currentProfile.id)
    }
  }, [persistCache])

  useEffect(() => {
    if (!profile) return
    fetchBallastEvents()
  }, [profile, fetchBallastEvents])

  const addBallastEvent = useCallback(() => {
    const currentProfile = profileRef.current
    if (!currentProfile) return

    const optimisticEvent: BallastEvent = {
      id: `optimistic-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      user_id: currentProfile.id,
      created_at: new Date().toISOString(),
    }

    setBallastEvents((prev) => {
      const updated = [optimisticEvent, ...prev]
      persistCache(updated, currentProfile.id)
      return updated
    })

    ;(async () => {
      try {
        const res = await apiCreateBallast({
          id: optimisticEvent.id,
          created_at: optimisticEvent.created_at,
        })
        // Backend returns { ok: true, id } — optimistic event is already in
        // state and cache with the same id, nothing to replace.
        if (!res.ok) {
          console.error('[Ballast] Ошибка создания записи балласта:', res.error)
        }
      } catch (err: any) {
        console.error('[Ballast] Ошибка создания записи балласта:', err?.message || err)
      }
    })()
  }, [persistCache])

  return {
    ballastEvents,
    addBallastEvent,
    fetchBallastEvents,
  }
}
