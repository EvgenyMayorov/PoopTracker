import { useState, useCallback } from 'react'
import { apiSync, Profile } from '../lib/api'
import { Notification } from './types'

// Хук для работы с уведомлениями (хранит их локально)
export function useNotifications(profile: Profile | null) {
  const [notifications, setNotifications] = useState<Notification[]>([])

  const fetchNotifications = useCallback(async () => {
    if (!profile) return
    const res = await apiSync()
    if (res.ok && res.data) {
      const notificationsData = (res.data.notifications || []).filter(
        (n: any) => n.user_id === profile.id
      )
      const friendIds = notificationsData.map((n: any) => n.friend_id)
      const profilesMap: Record<string, any> = {}
      ;(res.data.profiles || []).forEach((p: any) => {
        profilesMap[p.id] = p
      })
      const notificationsWithAvatar = notificationsData.map((notif: any) => {
        const p = profilesMap[notif.friend_id]
        return { ...notif, avatar: p?.avatar || '💩' }
      })
      setNotifications(notificationsWithAvatar)
    } else {
      setNotifications([])
    }
  }, [profile])

  return {
    notifications,
    fetchNotifications,
  }
}
