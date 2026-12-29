import { useCallback, useMemo } from 'react'
import { apiCreateBallast, Profile } from '../lib/api'
import { useAppData, AppDataState } from '../lib/AppDataContext'

export interface BallastEvent {
  id: string
  user_id: string
  created_at: string
}

// Хук для событий «сброса балласта». Данные берутся из AppDataContext.
export function useBallastStats(profile: Profile | null) {
  const { ballast_events, update, sync } = useAppData()

  const ballastEvents = useMemo(() => {
    const myId = String(profile?.id ?? '').toLowerCase()
    return ballast_events.filter((e) => String(e.user_id).toLowerCase() === myId)
  }, [ballast_events, profile?.id])

  const fetchBallastEvents = useCallback(async () => {
    // Данные уже в глобальном снимке
  }, [])

  const addBallastEvent = useCallback(() => {
    if (!profile) return
    const optimistic: BallastEvent = {
      id: `optimistic-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      user_id: profile.id,
      created_at: new Date().toISOString(),
    }
    // Немедленно обновляем глобальный снимок
    update((prev: AppDataState) => ({ ...prev, ballast_events: [optimistic, ...prev.ballast_events] }))
    // Подтверждаем на сервере в фоне
    void apiCreateBallast({ id: optimistic.id, created_at: optimistic.created_at })
      .then((res) => {
        if (!res.ok) console.error('[Ballast] Ошибка создания записи балласта:', res.error)
        void sync()
      })
      .catch((err) => console.error('[Ballast] Ошибка создания записи балласта:', err))
  }, [profile, update, sync])

  return {
    ballastEvents,
    addBallastEvent,
    fetchBallastEvents,
  }
}
