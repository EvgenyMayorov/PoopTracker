import { useState, useCallback } from 'react'
import { apiUpdateProfile, Profile } from '../lib/api'
import { Friend } from './types'

// Хук для работы с профилем
export function useProfile(profile: Profile | null, onLogout: () => void) {
  const [profileUsername, setProfileUsername] = useState(profile?.username || '')
  const [avatar, setAvatar] = useState<string>(() =>
    profile?.avatar || localStorage.getItem('poop_avatar') || 'Panda'
  )
  const [usernameError, setUsernameError] = useState<string | null>(null)

  const updateProfile = useCallback(async (username: string, avatarEmoji: string) => {
    if (!profile) return false

    const trimmedUsername = username.trim()
    if (!trimmedUsername) {
      setUsernameError('Введите никнейм')
      return false
    }

    const res = await apiUpdateProfile({ username: trimmedUsername, avatar: avatarEmoji })
    if (!res.ok) {
      console.error('[Profile] Ошибка обновления:', res.error)
      setUsernameError('Не удалось обновить профиль')
      return false
    }

    setProfileUsername(trimmedUsername)
    setAvatar(avatarEmoji)
    localStorage.setItem('poop_avatar', avatarEmoji)
    setUsernameError(null)
    return true
  }, [profile])

  return {
    profileUsername,
    setProfileUsername,
    avatar,
    setAvatar,
    usernameError,
    setUsernameError,
    updateProfile,
  }
}
