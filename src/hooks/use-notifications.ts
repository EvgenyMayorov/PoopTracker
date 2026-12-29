import { useState, useCallback, useMemo } from 'react'
import { Profile } from '../lib/api'
import { useAppData } from '../lib/AppDataContext'
import { Notification } from './types'

export function useNotifications(profile: Profile | null) {
  const { notifications } = useAppData()

  const fetchNotifications = useCallback(async () => {
    // уведомления уже загружены в глобальном снимке AppDataContext
    // (синхронизация происходит через AppDataProvider.sync() при входе в приложение)
  }, [])

  const myNotifications = useMemo(() => {
    if (!profile) return []
    return (notifications || [])
      .filter((n: any) => n.user_id === profile.id)
      .map((n: any) => ({ ...n, avatar: n.avatar || '💩' }))
  }, [notifications, profile])

  return {
    notifications: myNotifications,
    fetchNotifications,
  }
}
