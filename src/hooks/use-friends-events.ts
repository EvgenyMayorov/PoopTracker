import { useState, useCallback } from 'react'
import { apiSync, Profile } from '../lib/api'
import { Friend } from './types'

export function useFriendsEvents(profile: Profile | null, following: Friend[]) {
  const [friendsEvents, setFriendsEvents] = useState<any[]>([])
  const [loading, setLoading] = useState(false)

  const fetchFriendsEvents = useCallback(async () => {
    if (!profile || following.length === 0) {
      setFriendsEvents([])
      return
    }
    setLoading(true)
    const acceptedIds = following.filter((f) => f.status === 'accepted').map((f) => f.user_id)
    if (acceptedIds.length === 0) {
      setFriendsEvents([])
      setLoading(false)
      return
    }
    const res = await apiSync()
    if (res.ok && res.data) {
      const eventsData = (res.data.events || []).filter((e: any) => acceptedIds.includes(e.user_id))
      const userIds = [...new Set(eventsData.map((e: any) => e.user_id))]
      const profilesMap: Record<string, any> = {}
      ;(res.data.profiles || []).forEach((p: any) => {
        profilesMap[p.id] = p
      })
      const eventsWithProfiles = eventsData.map((event: any) => {
        const p = profilesMap[event.user_id]
        return {
          ...event,
          profiles: p
            ? { id: p.id, username: p.username, email: p.email, avatar: p.avatar || '💩' }
            : null,
        }
      })
      eventsWithProfiles.sort((a: any, b: any) => (b.created_at || '').localeCompare(a.created_at || ''))
      setFriendsEvents(eventsWithProfiles.slice(0, 50))
    } else {
      setFriendsEvents([])
    }
    setLoading(false)
  }, [profile, following])

  return {
    friendsEvents,
    loading,
    fetchFriendsEvents,
    setFriendsEvents,
  }
}
