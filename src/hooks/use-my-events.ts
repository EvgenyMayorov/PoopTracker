import { useState, useCallback } from 'react'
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

// Хук для работы со своими событиями
export function useMyEvents(profile: Profile | null) {
  const [events, setEvents] = useState<Event[]>([])
  const [loading, setLoading] = useState(false)

  const fetchEvents = useCallback(async () => {
    if (!profile) return
    setLoading(true)
    const res = await apiSync()
    if (res.ok && res.data) {
      const myEvents = (res.data.events || []).filter((e: any) => e.user_id === profile.id)
      setEvents(myEvents)
    }
    setLoading(false)
  }, [profile])

  const addEvent = useCallback(async () => {
    if (!profile) return null
    const id = `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    const createdAt = new Date().toISOString()
    const res = await apiCreateEvent({
      id,
      created_at: createdAt,
      bristol_type: undefined,
    })
    if (res.ok) {
      fetchEvents()
    }
    return res.ok ? (res.data as Event)?.id || id : null
  }, [profile, fetchEvents])

  const updateEventBristol = useCallback(async (eventId: string, bristolType: number) => {
    if (!profile) return
    await apiUpdateEvent({ id: eventId, bristol_type: bristolType })
    fetchEvents()
  }, [profile, fetchEvents])

  const deleteEvent = useCallback(async (eventId: string) => {
    if (!profile) return
    await apiDeleteEvent({ id: eventId })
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
