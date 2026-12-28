import { useState, useCallback } from 'react'
import { apiSync, apiAddComment, apiDeleteComment, Profile } from '../lib/api'
import { Comment } from './types'

export function useComments(profile: Profile | null) {
  const [comments, setComments] = useState<Record<string, Comment[]>>({})
  const [newComment, setNewComment] = useState<Record<string, string>>({})

  const fetchComments = useCallback(
    async (eventId: string) => {
      if (!profile) return
      const res = await apiSync()
      if (res.ok && res.data) {
        const eventComments = (res.data.comments || {})[eventId] || []
        const userIds = [...new Set(eventComments.map((c: any) => c.user_id))]
        // Профили уже в sync-данных (res.data.profiles), подставляем avatar/username
        const profilesMap: Record<string, any> = {}
        ;(res.data.profiles || []).forEach((p: any) => {
          profilesMap[p.id] = p
        })
        const mapped: Comment[] = eventComments.map((c: any) => {
          const p = profilesMap[c.user_id]
          return {
            id: c.id,
            user_id: c.user_id,
            username: p ? p.username : '',
            avatar: p?.avatar || '💩',
            text: c.comment_text,
            created_at: c.created_at,
          }
        })
        setComments((prev) => ({ ...prev, [eventId]: mapped }))
      } else {
        setComments((prev) => ({ ...prev, [eventId]: [] }))
      }
    },
    [profile]
  )

  const handleAddComment = useCallback(
    async (eventId: string) => {
      if (!profile) return
      const text = newComment[eventId]?.trim()
      if (!text) return
      const res = await apiAddComment({ event_id: eventId, comment_text: text })
      if (res.ok) {
        setNewComment((prev) => ({ ...prev, [eventId]: '' }))
        fetchComments(eventId)
      }
    },
    [profile, newComment, fetchComments]
  )

  return {
    comments,
    newComment,
    setNewComment,
    fetchComments,
    handleAddComment,
  }
}
