import { useCallback, useMemo } from 'react'
import { apiFollowUser, apiUnfollowUser, apiBlockUser, apiUnblockUser, apiRespondFollow, Profile } from '../lib/api'
import { useAppData, findProfileById } from '../lib/AppDataContext'

export interface Friend {
  id: string
  user_id: string
  follower_id?: string
  username: string
  avatar: string
  status: 'pending' | 'accepted'
}

export function useFriends(profile: Profile | null) {
  const { friends: ctxFriends, profiles: ctxProfiles, sync } = useAppData()
  const myId = profile?.id ?? ''

  const buildRow = (f: any, targetId: string): Friend => {
    const p = findProfileById({ profiles: ctxProfiles, friends: ctxFriends } as any, targetId)
    return {
      id: f.id,
      user_id: f.user_id,
      follower_id: f.follower_id,
      username: p?.username || '',
      avatar: p?.avatar || '💩',
      status: f.status,
    }
  }

  // Подписчики: f.user_id === myId && status === 'accepted' → профиль f.follower_id
  const followers = useMemo(() => {
    if (!myId) return []
    const lower = String(myId).toLowerCase()
    const seen = new Set<string>()
    const res: Friend[] = []
    ctxFriends.filter((f) => String(f.user_id).toLowerCase() === lower && f.status === 'accepted').forEach((f) => {
      const target = String(f.follower_id ?? '')
      if (seen.has(target)) return
      seen.add(target)
      res.push(buildRow(f, target))
    })
    return res
  }, [ctxFriends, ctxProfiles, myId])

  // Подписки: f.follower_id === myId && status === 'accepted' → профиль f.user_id
  const following = useMemo(() => {
    if (!myId) return []
    const lower = String(myId).toLowerCase()
    const seen = new Set<string>()
    const res: Friend[] = []
    ctxFriends.filter((f) => String(f.follower_id).toLowerCase() === lower && f.status === 'accepted').forEach((f) => {
      const target = String(f.user_id)
      if (seen.has(target)) return
      seen.add(target)
      res.push(buildRow(f, target))
    })
    return res
  }, [ctxFriends, ctxProfiles, myId])

  // Входящие заявки: f.user_id === myId && status === 'pending' → профиль f.follower_id
  const requests = useMemo(() => {
    if (!myId) return []
    const lower = String(myId).toLowerCase()
    const seen = new Set<string>()
    const res: Friend[] = []
    ctxFriends.filter((f) => String(f.user_id).toLowerCase() === lower && f.status === 'pending').forEach((f) => {
      const target = String(f.follower_id ?? '')
      if (seen.has(target)) return
      seen.add(target)
      res.push(buildRow(f, target))
    })
    return res
  }, [ctxFriends, ctxProfiles, myId])

  // Ожидающие исходящие заявки: f.follower_id === myId && status === 'pending'
  const pendingOutgoing = useMemo(() => {
    if (!myId) return []
    const lower = String(myId).toLowerCase()
    const seen = new Set<string>()
    const res: Friend[] = []
    ctxFriends.filter((f) => String(f.follower_id).toLowerCase() === lower && f.status === 'pending').forEach((f) => {
      const target = String(f.user_id)
      if (seen.has(target)) return
      seen.add(target)
      res.push(buildRow(f, target))
    })
    return res
  }, [ctxFriends, ctxProfiles, myId])

  const isFollowing = useCallback((userId: string) => following.some((f) => f.user_id === userId && f.status === 'accepted'), [following])
  const isPendingRequest = useCallback((userId: string) => pendingOutgoing.some((f) => String(f.user_id).toLowerCase() === String(userId).toLowerCase() && f.status === 'pending'), [pendingOutgoing])

  const followUser = useCallback(async (targetUserId: string) => {
    if (!profile) return
    await apiFollowUser({ target_id: targetUserId })
    await sync()
  }, [profile, sync])

  const unfollowUser = useCallback(async (targetUserId: string) => {
    if (!profile) return
    await apiUnfollowUser({ target_id: targetUserId })
    await sync()
  }, [profile, sync])

  const acceptFollower = useCallback(async (followerUserId: string) => {
    if (!profile) return
    const row = ctxFriends.find(
      (f) => String(f.user_id).toLowerCase() === String(profile.id).toLowerCase() && String(f.follower_id).toLowerCase() === String(followerUserId).toLowerCase()
    )
    if (row) await apiRespondFollow({ id: row.id ?? '', accept: true })
    await sync()
  }, [profile, ctxFriends, sync])

  const rejectFollower = useCallback(async (followerUserId: string) => {
    if (!profile) return
    const row = ctxFriends.find(
      (f) => String(f.user_id).toLowerCase() === String(profile.id).toLowerCase() && String(f.follower_id).toLowerCase() === String(followerUserId).toLowerCase()
    )
    if (row) await apiRespondFollow({ id: row.id ?? '', accept: false })
    await sync()
  }, [profile, ctxFriends, sync])

  const removeFollower = useCallback(async (followerUserId: string) => {
    if (!profile) return
    await apiUnfollowUser({ target_id: followerUserId })
    await sync()
  }, [profile, sync])

  const blockUser = useCallback(async (targetUserId: string) => {
    if (!profile) return
    await apiBlockUser({ target_id: targetUserId })
    await sync()
  }, [profile, sync])

  const unblockUser = useCallback(async (targetUserId: string) => {
    if (!profile) return
    await apiUnblockUser({ target_id: targetUserId })
    await sync()
  }, [profile, sync])

  const searchUserByEmail = useCallback(async (email: string) => {
    const trimmed = email.trim().toLowerCase()
    if (!trimmed) return null
    return (ctxProfiles || []).find((p: any) => (p.email?.toLowerCase() || '').includes(trimmed) && p.id !== profile?.id) || null
  }, [ctxProfiles, profile?.id])

  return {
    followers,
    following,
    requests,
    pendingOutgoing,
    isFollowing,
    isPendingRequest,
    followUser,
    unfollowUser,
    acceptFollower,
    rejectFollower,
    removeFollower,
    blockUser,
    unblockUser,
    searchUserByEmail,
  }
}
