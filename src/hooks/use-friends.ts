import { useState, useCallback } from 'react'
import { apiSync, apiFollowUser, apiRespondFollow, apiUnfollowUser, apiBlockUser, apiUnblockUser, Profile } from '../lib/api'
import { getDisplayName } from '../lib/displayName'

export interface Friend {
  id: string
  user_id: string
  follower_id?: string
  username: string
  avatar: string
  status: 'pending' | 'accepted'
}

// Хук для работы с друзьями/подписками
export function useFriends(profile: Profile | null) {
  const [followers, setFollowers] = useState<Friend[]>([])
  const [following, setFollowing] = useState<Friend[]>([])
  const [blockedUsers, setBlockedUsers] = useState<Friend[]>([])
  const [loading, setLoading] = useState(false)

  const mapFriendRows = (rows: any[], profilesData: any[], idKey: 'user_id' | 'follower_id'): Friend[] =>
    rows.map((f) => {
      const targetId = f[idKey]
      const p = profilesData.find((p: any) => p.id === targetId)
      return {
        id: f.id,
        user_id: f.user_id,
        follower_id: f.follower_id,
        username: p ? getDisplayName(p) : '',
        avatar: p?.avatar || '💩',
        status: f.status || 'accepted',
      }
    })

  const refreshFromSync = useCallback(() => {
    // Вызывается после синхронизации: пересчитаем списки из sync-данных (заполняется в компоненте).
  }, [])

  const fetchFollowers = useCallback(async () => {
    if (!profile) return
    const res = await apiSync()
    if (res.ok && res.data) {
      const rows = (res.data.friends || []).filter((f: any) => f.user_id === profile.id)
      const followerIds = rows.map((f: any) => f.follower_id)
      const profilesMap: Record<string, any> = {}
      ;(res.data.profiles || []).forEach((p: any) => {
        profilesMap[p.id] = p
      })
      setFollowers(
        rows.map((f: any) => {
          const p = profilesMap[f.follower_id]
          return {
            id: f.id,
            user_id: f.user_id,
            follower_id: f.follower_id,
            username: p ? getDisplayName(p) : '',
            avatar: p?.avatar || '💩',
            status: f.status || 'accepted',
          }
        })
      )
    } else {
      setFollowers([])
    }
  }, [profile])

  const fetchFollowing = useCallback(async () => {
    if (!profile) return
    const res = await apiSync()
    if (res.ok && res.data) {
      const rows = (res.data.friends || []).filter((f: any) => f.follower_id === profile.id)
      const userIds = rows.map((f: any) => f.user_id)
      const profilesMap: Record<string, any> = {}
      ;(res.data.profiles || []).forEach((p: any) => {
        profilesMap[p.id] = p
      })
      setFollowing(
        rows.map((f: any) => {
          const p = profilesMap[f.user_id]
          return {
            id: f.id,
            user_id: f.user_id,
            follower_id: f.follower_id,
            username: p ? getDisplayName(p) : '',
            avatar: p?.avatar || '💩',
            status: f.status || 'accepted',
          }
        })
      )
    } else {
      setFollowing([])
    }
  }, [profile])

  const followUser = useCallback(
    async (targetUserId: string) => {
      if (!profile) return
      const res = await apiFollowUser({ target_id: targetUserId })
      if (res.ok) {
        fetchFollowing()
        fetchFollowers()
      }
    },
    [profile, fetchFollowing, fetchFollowers]
  )

  const cancelRequest = useCallback(async (targetUserId: string) => {
    if (!profile) return
    await apiUnfollowUser({ target_id: targetUserId })
    fetchFollowing()
    fetchFollowers()
  }, [profile, fetchFollowing, fetchFollowers])

  const acceptFollower = useCallback(
    async (followerUserId: string) => {
      if (!profile) return
      // Находим id строки заявки во входящих (user_id = profile.id, follower_id = followerUserId)
      const row = followers.find((f) => f.follower_id === followerUserId)
      await apiRespondFollow({ id: row?.id ?? '', accept: true })
      fetchFollowing()
      fetchFollowers()
    },
    [profile, followers, fetchFollowing, fetchFollowers]
  )

  const rejectFollower = useCallback(async (followerUserId: string) => {
    if (!profile) return
    const row = followers.find((f) => f.follower_id === followerUserId)
    await apiRespondFollow({ id: row?.id ?? '', accept: false })
    fetchFollowing()
    fetchFollowers()
  }, [profile, followers, fetchFollowing, fetchFollowers])

  const removeFollower = useCallback(async (followerUserId: string) => {
    if (!profile) return
    const row = followers.find((f) => f.follower_id === followerUserId)
    await apiUnfollowUser({ target_id: followerUserId })
    fetchFollowing()
    fetchFollowers()
  }, [profile, followers, fetchFollowing, fetchFollowers])

  const blockUser = useCallback(
    async (targetUserId: string) => {
      if (!profile) return
      await apiBlockUser({ target_id: targetUserId })
      fetchFollowing()
      fetchFollowers()
    },
    [profile, fetchFollowing, fetchFollowers]
  )

  const fetchBlockedUsers = useCallback(async () => {
    if (!profile) return
    const res = await apiSync()
    if (res.ok && res.data) {
      const syncData = res.data
      const blockedIds = (syncData.blocked_users || []).map((p: any) => p.id)
      setBlockedUsers(
        blockedIds.map((id: string) => {
          const p = (syncData.profiles || []).find((prof: any) => prof.id === id)
          return {
            id,
            user_id: id,
            username: p ? getDisplayName(p) : '',
            avatar: p?.avatar || '💩',
            status: 'accepted' as const,
          }
        })
      )
    } else {
      setBlockedUsers([])
    }
  }, [profile])

  const unblockUser = useCallback(
    async (targetUserId: string) => {
      if (!profile) return
      await apiUnblockUser({ target_id: targetUserId })
      fetchBlockedUsers()
    },
    [profile, fetchBlockedUsers]
  )

  const unfollowUser = useCallback(async (targetUserId: string) => {
    if (!profile) return
    await apiUnfollowUser({ target_id: targetUserId })
    fetchFollowing()
    fetchFollowers()
  }, [profile, fetchFollowing, fetchFollowers])

  const searchUserByEmail = useCallback(async (email: string) => {
    const trimmedEmail = email.trim().toLowerCase()
    if (!trimmedEmail) return null
    const res = await apiSync()
    if (res.ok && res.data) {
      const found = (res.data.profiles || []).find((p: any) => p.email?.toLowerCase() === trimmedEmail && p.id !== profile?.id)
      return found || null
    }
    return null
  }, [profile])

  const isFollowing = useCallback(
    (userId: string) => following.some((f) => f.user_id === userId && f.status === 'accepted'),
    [following]
  )

  const isPendingRequest = useCallback(
    (userId: string) => following.some((f) => f.user_id === userId && f.status === 'pending'),
    [following]
  )

  const isBlocked = useCallback(
    (userId: string) => blockedUsers.some((f) => f.user_id === userId),
    [blockedUsers]
  )

  return {
    followers,
    following,
    blockedUsers,
    loading,
    fetchFollowers,
    fetchFollowing,
    fetchBlockedUsers,
    followUser,
    unfollowUser,
    cancelRequest,
    acceptFollower,
    rejectFollower,
    removeFollower,
    blockUser,
    unblockUser,
    searchUserByEmail,
    isFollowing,
    isPendingRequest,
    isBlocked,
    setFollowers,
    setFollowing,
  }
}
