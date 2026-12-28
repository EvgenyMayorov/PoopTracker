import { useState, useCallback } from 'react'
import { apiSync, apiToggleReaction, Profile } from '../lib/api'
import { ReactionCounts } from './types'

export function useReactions(profile: Profile | null) {
  const [reactions, setReactions] = useState<Record<string, ReactionCounts>>({})

  const fetchReactions = useCallback(
    async (eventId: string) => {
      if (!profile) return
      const res = await apiSync()
      if (res.ok && res.data) {
        const eventReactions = (res.data.reactions || {})[eventId]
        if (eventReactions) {
          setReactions((prev) => ({ ...prev, [eventId]: eventReactions }))
        }
      }
    },
    [profile]
  )

  const handleReaction = useCallback(
    async (eventId: string, reactionType: 'thumbs_up' | 'heart' | 'poop') => {
      if (!profile) return
      const currentReaction = reactions[eventId]?.userReaction
      await apiToggleReaction({ event_id: eventId, reaction_type: reactionType })
      fetchReactions(eventId)
    },
    [profile, reactions, fetchReactions]
  )

  return {
    reactions,
    fetchReactions,
    handleReaction,
    setReactions,
  }
}
