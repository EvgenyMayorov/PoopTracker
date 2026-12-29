import { useCallback, useState } from 'react'
import { apiAddComment, Profile } from '../lib/api'
import { useAppData, AppDataState } from '../lib/AppDataContext'
import { Comment } from './types'

export function useComments(profile: Profile | null) {
  const { comments, update, sync } = useAppData()
  const [newComment, setNewComment] = useState<Record<string, string>>({})

  const fetchComments = useCallback(async (eventId: string) => {
    // Комментарии уже в глобальном снимке
  }, [])

  const handleAddComment = useCallback(async (eventId: string) => {
    if (!profile) return
    const text = newComment[eventId]?.trim()
    if (!text) return

    const res = await apiAddComment({ event_id: eventId, comment_text: text })
    if (!res.ok) {
      console.error('[Comments] Ошибка добавления комментария:', res.error)
      return
    }

    // Немедленно добавляем комментарий в глобальный снимок
    const comment: Comment = {
      id: res.data?.id ?? `optimistic-${Date.now()}`,
      user_id: profile.id,
      username: profile.username || '',
      avatar: profile.avatar || '💩',
      text,
      created_at: res.data?.created_at ?? new Date().toISOString(),
    }
    update((prev: AppDataState) => ({
      ...prev,
      comments: {
        ...prev.comments,
        [eventId]: [...(prev.comments[eventId] || []), comment],
      },
    }))
    setNewComment((prev) => ({ ...prev, [eventId]: '' }))
    await sync()
  }, [profile, newComment, update, sync])

  return {
    comments,
    newComment,
    setNewComment,
    fetchComments,
    handleAddComment,
  }
}
