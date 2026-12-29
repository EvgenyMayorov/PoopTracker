import { useState, useCallback, useEffect } from 'react'
import { apiSync, apiCreateEvent, apiUpdateEvent, apiDeleteEvent, Profile } from '../lib/api'

export interface Event {
  id: string
  user_id: string
  created_at: string
  bristol_type?: number | null
  profiles?: {
    id: string
    username: string
    email?: string | null
    avatar: string
  }
}

const EVENTS_CACHE_KEY = 'poop_events_cache'
const EVENTS_CACHE_USER_KEY = 'poop_events_cache_user'

const sortByNewest = (list: Event[]) =>
  [...list].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))

// Хук для работы со своими событиями: кэш в localStorage + оптимистичное создание
export function useMyEvents(profile: Profile | null) {
  const [events, setEvents] = useState<Event[]>([])
  const [loading, setLoading] = useState(false)

  const persistCache = useCallback((list: Event[], userId: string) => {
    try {
      localStorage.setItem(EVENTS_CACHE_KEY, JSON.stringify(list))
      localStorage.setItem(EVENTS_CACHE_USER_KEY, userId)
    } catch {
      // Игнорируем ошибки доступа к localStorage
    }
  }, [])

  // Мгновенно показываем кэш при старте (до ответа sync)
  useEffect(() => {
    if (!profile?.id) return
    try {
      const cachedUser = localStorage.getItem(EVENTS_CACHE_USER_KEY)
      const raw = localStorage.getItem(EVENTS_CACHE_KEY)
      if (raw && cachedUser === profile.id) {
        const parsed = JSON.parse(raw) as Event[]
        if (Array.isArray(parsed)) setEvents(parsed)
      }
    } catch {
      // Игнорируем ошибки чтения кэша
    }
  }, [profile?.id])

  const fetchEvents = useCallback(async () => {
    if (!profile) return
    setLoading(true)
    const res = await apiSync()
    if (res.ok && res.data) {
      // Сравнение без учёта регистра, чтобы события совпадали между устройствами
      const myEvents = (res.data.events || []).filter(
        (e: any) => String(e.user_id).toLowerCase() === String(profile.id).toLowerCase(),
      )
      const sorted = sortByNewest(myEvents)
      // Полностью заменяем стейт React и кэш в localStorage актуальным массивом событий
      setEvents(sorted)
      persistCache(sorted, profile.id)
    } else {
      console.error('[Events] Ошибка загрузки событий:', res.error || 'нет данных')
    }
    setLoading(false)
  }, [profile, persistCache])

  // Синхронизация при возврате на вкладку приложения (visibilitychange):
  // при каждом показе документа активным всегда вызываем актуальный apiSync().
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void fetchEvents()
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [fetchEvents])

  const addEvent = useCallback(async () => {
    if (!profile) return null
    const id = crypto.randomUUID()
    const createdAt = new Date().toISOString()

    const optimisticEvent: Event = {
      id,
      user_id: profile.id,
      created_at: createdAt,
      bristol_type: null,
    }

    // СРАЗУ добавляем событие в начало массива events (новейшее сверху)
    setEvents((prev) => {
      const updated = [optimisticEvent, ...prev]
      persistCache(updated, profile.id)
      return updated
    })

    // Фоновый запрос на сервер — не блокирует UI, модалку открыть сразу.
    // Событие НЕ удаляем из стейта после ответа apiCreateEvent (только
    // обновляем при успешном apiSync — оставляем запись в списке до sync'а).
    void apiCreateEvent({
      id,
      created_at: createdAt,
      bristol_type: null,
      notify: true,
    }).then(res => {
      if (!res.ok) {
        console.error('[Events] Ошибка создания записи:', res.error)
      }
    }).catch(err => {
      console.error('[Events] Ошибка создания записи:', err)
    })

    return id
  }, [profile, persistCache])

  const updateEventBristol = useCallback(async (eventId: string, bristolType: number) => {
    if (!profile) return
    const event = events.find((e) => e.id === eventId)
    const res = await apiUpdateEvent({
      id: eventId,
      bristol_type: bristolType,
      created_at: event?.created_at || new Date().toISOString(),
    })
    if (!res.ok) {
      console.error('[Events] Ошибка обновления записи:', res.error)
    } else {
      // Обновляем состояние и локальный кэш без полной перезагрузки данных
      const updated = events.map(e => (e.id === eventId ? { ...e, bristol_type: bristolType } : e))
      setEvents(updated)
      persistCache(updated, profile.id)
    }
  }, [profile, events, persistCache])

  const deleteEvent = useCallback(async (eventId: string) => {
    if (!profile) return
    const res = await apiDeleteEvent({ id: eventId })
    if (!res.ok) {
      console.error('[Events] Ошибка удаления записи:', res.error)
    }
    fetchEvents()
  }, [profile, fetchEvents])

  return {
    events,
    loading,
    fetchEvents,
    addEvent,
    updateEventBristol,
    deleteEvent,
  }
}
