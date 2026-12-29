import { useCallback } from 'react'
import { apiToggleReaction, Profile } from '../lib/api'
import { useAppData, AppDataState } from '../lib/AppDataContext'
import { ReactionCounts } from './types'

export function useReactions(profile: Profile | null) {
  const { reactions, update, sync } = useAppData()

  const fetchReactions = useCallback(async (eventId: string) => {
    // Реакции уже загружены из глобального снимка
  }, [])

  const handleReaction = useCallback(async (eventId: string, reactionType: 'thumbs_up' | 'heart' | 'poop') => {
    const res = await apiToggleReaction({ event_id: eventId, reaction_type: reactionType })
    if (!res.ok) {
      console.error('[Reactions] Ошибка обновления реакции:', res.error)
      return
    }
    // Немедленно обновляем глобальный снимок
    update((prev: AppDataState) => {
      const current: ReactionCounts = prev.reactions[eventId] || { thumbs_up: 0, heart: 0, poop: 0, userReaction: undefined }
      const next: ReactionCounts = { ...current }
      if (next.userReaction === reactionType) {
        // Снятие реакции
        next[reactionType] = Math.max(0, (next[reactionType] || 0) - 1)
        next.userReaction = undefined
      } else {
        // Добавление реакции (или переключение на другую)
        if (next.userReaction) {
          next[next.userReaction as 'thumbs_up' | 'heart' | 'poop'] = Math.max(0, (next[next.userReaction as 'thumbs_up' | 'heart' | 'poop'] || 0) - 1)
        }
        next[reactionType] = (next[reactionType] || 0) + 1
        next.userReaction = reactionType
      }
      return { ...prev, reactions: { ...prev.reactions, [eventId]: next } }
    })
    // Подтверждаем фоновой синхронизацией
    await sync()
  }, [update, sync])

  return {
    reactions,
    fetchReactions,
    handleReaction,
    setReactions: () => {},
  }
}
