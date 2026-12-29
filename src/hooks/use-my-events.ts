import { useCallback, useMemo } from 'react'
import { apiCreateEvent, apiUpdateEvent, apiDeleteEvent, Profile } from '../lib/api'
import { useAppData, AppDataState } from '../lib/AppDataContext'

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

// Хук для работы со своими событиями. Данные берутся из единого глобального
// снимка (AppDataContext), а действия немедленно обновляют его в памяти и
// localStorage, после чего подтверждаются фоновым apiSync().
export function useMyEvents(profile: Profile | null) {
  const { events: allEvents, update, sync } = useAppData()

  const events = useMemo(() => {
    const myId = String(profile?.id ?? '').toLowerCase()
    return allEvents
      .filter((e) => String(e.user_id).toLowerCase() === myId)
      .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
  }, [allEvents, profile?.id])

  const fetchEvents = useCallback(async () => {
    await sync()
  }, [sync])

  const addEvent = useCallback(async () => {
    if (!profile) return null
    const id = crypto.randomUUID()
    const createdAt = new Date().toISOString()
    const optimistic: Event = {
      id,
      user_id: profile.id,
      created_at: createdAt,
      bristol_type: null,
    }

    // Немедленно обновляем глобальный снимок (в памяти + localStorage)
    update((prev: AppDataState) => ({ ...prev, events: [optimistic, ...prev.events] }))

    // Подтверждаем на сервере в фоне
    void apiCreateEvent({
      id,
      created_at: createdAt,
      bristol_type: null,
      notify: true,
    })
      .then((res) => {
        if (!res.ok) console.error('[Events] Ошибка создания записи:', res.error)
      })
      .catch((err) => console.error('[Events] Ошибка создания записи:', err))

    return id
  }, [profile, update])

  const updateEventBristol = useCallback(async (eventId: string, bristolType: number) => {
    if (!profile) return
    // Оптимистичное обновление глобального снимка
    update((prev: AppDataState) => ({
      ...prev,
      events: prev.events.map((e) => (e.id === eventId ? { ...e, bristol_type: bristolType } : e)),
    }))

    const res = await apiUpdateEvent({ id: eventId, bristol_type: bristolType })
    if (!res.ok) console.error('[Events] Ошибка обновления записи:', res.error)
    void sync()
  }, [profile, update, sync])

  const deleteEvent = useCallback(async (eventId: string) => {
    if (!profile) return
    // Оптимистичное удаление из глобального снимка
    update((prev: AppDataState) => ({
      ...prev,
      events: prev.events.filter((e: any) => e.id !== eventId),
      reactions: Object.fromEntries(Object.entries(prev.reactions).filter(([k]) => k !== eventId)),
      comments: Object.fromEntries(Object.entries(prev.comments).filter(([k]) => k !== eventId)),
    }))

    const res = await apiDeleteEvent({ id: eventId })
    if (!res.ok) console.error('[Events] Ошибка удаления записи:', res.error)
    void sync()
  }, [profile, update, sync])

  return {
    events,
    loading: false,
    fetchEvents,
    addEvent,
    updateEventBristol,
    deleteEvent,
  }
}
