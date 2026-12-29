import { useState, useCallback, useEffect } from 'react'
import { apiSync, apiCreateEvent, apiUpdateEvent, apiDeleteEvent, Profile } from '../lib/api'

export interface Event {
  id: string
  user_id: string
  created_at: string
  bristol_type?: number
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
      const myEvents = (res.data.events || []).filter((e: any) => e.user_id === profile.id)
      const sorted = sortByNewest(myEvents)
      setEvents(sorted)
      persistCache(sorted, profile.id)
    } else {
      console.error('[Events] Ошибка загрузки событий:', res.error || 'нет данных')
    }
    setLoading(false)
  }, [profile, persistCache])

  const addEvent = useCallback(async () => {
    if (!profile) return null
    const id = `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    const createdAt = new Date().toISOString()

    // Оптимистично добавляем запись на экран и в кэш localStorage
    const optimisticEvent: Event = { id, user_id: profile.id, created_at: createdAt }
    setEvents((prev) => {
      const updated = sortByNewest([optimisticEvent, ...prev])
      persistCache(updated, profile.id)
      return updated
    })

    // Фоновый запрос на сервер — не блокирует UI, модалку открыть сразу
    apiCreateEvent({
      id,
      created_at: createdAt,
      bristol_type: undefined,
      notify: true,
    }).then(res => {
      if (!res.ok) {
        console.error('[Events] Ошибка создания записи:', res.error)
        setEvents((prev) => {
          const updated = prev.filter((e) => e.id !== id)
          persistCache(updated, profile.id)
          return updated
        })
      }
    }).catch(err => {
      console.error('[Events] Ошибка создания записи:', err)
      setEvents((prev) => {
        const updated = prev.filter((e) => e.id !== id)
        persistCache(updated, profile.id)
        return updated
      })
    })

    // Возвращаем id сразу (асинхронная функция завершится через микротаск)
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
