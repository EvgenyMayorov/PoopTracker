import { useState, useCallback, useEffect } from 'react'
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

// Ключи кэша подписчиков/подписок — сохраняются между навигациями,
// чтобы списки не исчезали при возврате назад.
const FOLLOWERS_CACHE_KEY = 'poop_followers_cache'
const FOLLOWING_CACHE_KEY = 'poop_following_cache'
const REQUESTS_CACHE_KEY = 'poop_requests_cache'
const PENDING_OUTGOING_CACHE_KEY = 'poop_pending_outgoing_cache'
const FRIENDS_CACHE_USER_KEY = 'poop_friends_cache_user'

function readFriendsCache<T>(key: string, userId: string): T | null {
  try {
    if (localStorage.getItem(FRIENDS_CACHE_USER_KEY) !== userId) return null
    const raw = localStorage.getItem(key)
    if (!raw) return null
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

function writeFriendsCache<T>(key: string, userId: string, data: T): void {
  try {
    localStorage.setItem(FRIENDS_CACHE_USER_KEY, userId)
    localStorage.setItem(key, JSON.stringify(data))
  } catch {
    // ignore
  }
}

// Хук для работы с друзьями/подписками
export function useFriends(profile: Profile | null) {
  const [followers, setFollowers] = useState<Friend[]>([])
  const [following, setFollowing] = useState<Friend[]>([])
  const [blockedUsers, setBlockedUsers] = useState<Friend[]>([])
  const [loading, setLoading] = useState(false)
  const [requests, setRequests] = useState<Friend[]>([])
  const [pendingOutgoing, setPendingOutgoing] = useState<Friend[]>([])

  // Загрузка кэша при монтировании хука, чтобы списки не исчезали
  // при навигации между страницами и возврате назад.
  useEffect(() => {
    if (!profile?.id) return
    try {
      const cachedFollowers = readFriendsCache<Friend[]>(FOLLOWERS_CACHE_KEY, profile.id)
      if (cachedFollowers && cachedFollowers.length > 0) setFollowers(cachedFollowers)
      const cachedRequests = readFriendsCache<Friend[]>(REQUESTS_CACHE_KEY, profile.id)
      if (cachedRequests && cachedRequests.length > 0) setRequests(cachedRequests)
      const cachedFollowing = readFriendsCache<Friend[]>(FOLLOWING_CACHE_KEY, profile.id)
      if (cachedFollowing && cachedFollowing.length > 0) setFollowing(cachedFollowing)
      const cachedPending = readFriendsCache<Friend[]>(PENDING_OUTGOING_CACHE_KEY, profile.id)
      if (cachedPending && cachedPending.length > 0) setPendingOutgoing(cachedPending)
    } catch {
      // ignore
    }
  }, [profile?.id])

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
      const myId = String(profile.id).toLowerCase()
      const rows = (res.data.friends || []).filter((f: any) =>
        String(f.user_id).toLowerCase() === myId
      )
      const profilesMap: Record<string, any> = {}
      ;(res.data.profiles || []).forEach((p: any) => { profilesMap[p.id] = p })

      const mapRow = (f: any): Friend => {
        const p = profilesMap[f.follower_id]
        return {
          id: f.id,
          user_id: f.user_id,
          follower_id: f.follower_id,
          username: p ? getDisplayName(p) : '',
          avatar: p?.avatar || '💩',
          status: f.status || 'accepted',
        }
      }

      const followersList = rows.filter((f: any) => f.status === 'accepted').map(mapRow)
      const requestsList = rows.filter((f: any) => f.status === 'pending').map(mapRow)

      // Не перезаписываем состояние пустым массивом — при навигации и возврате назад
      // сначала подставляется кэш, который уже загружен выше.
      if (followersList.length > 0) {
        setFollowers(followersList)
        writeFriendsCache(FOLLOWERS_CACHE_KEY, profile.id, followersList)
      }
      if (requestsList.length > 0) {
        setRequests(requestsList)
        writeFriendsCache(REQUESTS_CACHE_KEY, profile.id, requestsList)
      }
    }
  }, [profile])

  const fetchFollowing = useCallback(async () => {
    if (!profile) return
    const res = await apiSync()
    if (res.ok && res.data) {
      const myId = String(profile.id).toLowerCase()
      const rows = (res.data.friends || []).filter((f: any) =>
        String(f.follower_id).toLowerCase() === myId
      )
      const profilesMap: Record<string, any> = {}
      ;(res.data.profiles || []).forEach((p: any) => { profilesMap[p.id] = p })

      const mapRow = (f: any): Friend => {
        const p = profilesMap[f.user_id]
        return {
          id: f.id,
          user_id: f.user_id,
          follower_id: f.follower_id,
          username: p ? getDisplayName(p) : '',
          avatar: p?.avatar || '💩',
          status: f.status || 'accepted',
        }
      }

      const followingList = rows.filter((f: any) => f.status === 'accepted').map(mapRow)
      const pendingOutgoingList = rows.filter((f: any) => f.status === 'pending').map(mapRow)

      // Не перезаписываем состояние пустым массивом — при навигации и возврате назад
      // сначала подставляется кэш, который уже загружен выше.
      if (followingList.length > 0) {
        setFollowing(followingList)
        writeFriendsCache(FOLLOWING_CACHE_KEY, profile.id, followingList)
      }
      if (pendingOutgoingList.length > 0) {
        setPendingOutgoing(pendingOutgoingList)
        writeFriendsCache(PENDING_OUTGOING_CACHE_KEY, profile.id, pendingOutgoingList)
      }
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
    (userId: string) => pendingOutgoing.some((f) => String(f.user_id).toLowerCase() === String(userId).toLowerCase() && f.status === 'pending'),
    [pendingOutgoing]
  )

  const isBlocked = useCallback(
    (userId: string) => blockedUsers.some((f) => f.user_id === userId),
    [blockedUsers]
  )

  return {
    followers,
    following,
    requests,
    pendingOutgoing,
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
