import { useCallback, useMemo } from 'react'
import { Profile } from '../lib/api'
import { useAppData } from '../lib/AppDataContext'
import { Friend } from './types'

export function useFriendsEvents(profile: Profile | null, following: Friend[]) {
  const { events: allEvents } = useAppData()

  const friendsEvents = useMemo(() => {
    if (!profile || following.length === 0) return []
    const acceptedIds = new Set(following.filter((f) => f.status === 'accepted').map((f) => f.user_id))
    return allEvents
      .filter((e: any) => acceptedIds.has(String(e.user_id)))
      .sort((a: any, b: any) => (b.created_at || '').localeCompare(a.created_at || ''))
      .slice(0, 50)
  }, [allEvents, following])

  const fetchFriendsEvents = useCallback(async () => {
    // Данные уже загружены в глобальный снимок через apiSync
  }, [])

  return {
    friendsEvents,
    loading: false,
    fetchFriendsEvents,
    setFriendsEvents: () => {},
  }
}
