import { useState, useEffect, useCallback } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { Profile, apiSync, apiSavePushSubscription } from '../lib/api'
import { getDisplayName } from '../lib/displayName'
import { getBristolDescription, getBristolShortLabel } from '../lib/bristol'
import { t } from '../i18n'

// Картинки (эмодзи) для каждого типа по Бристольской шкале
const BRISTOL_EMOJIS: Record<number, string> = {
  1: '🧱', // Запор
  2: '🥨', // Склонность к запору
  3: '🌭', // Норма
  4: '🥒', // Идеал
  5: '🍄', // Склонность к диарее
  6: '☁️', // Диарея
  7: '💧', // Сильная диарея
}
import { PWAInstallBanner } from './PWAInstallBanner'
import { SuccessAnimation } from './SuccessAnimation'
import { SettingsTab } from './SettingsTab'
import { ConfirmModal } from './ConfirmModal'
import { FeedTab as FeedTabView } from './FeedTab'
import { CommentInput } from './CommentInput'
import { useMyEvents } from '../hooks/use-my-events'
import { useFriends } from '../hooks/use-friends'
import { useReactions } from '../hooks/use-reactions'
import { useComments } from '../hooks/use-comments'
import { useFriendsEvents } from '../hooks/use-friends-events'
import { useWeekStats } from './../hooks/use-week-stats'
import { useBallastStats } from './../hooks/use-ballast-stats'
import { useTimeAgo } from '../hooks/use-time-ago'
import { usePush } from '../hooks/use-push'
import { useAppUpdate } from '../hooks/use-app-update'
import { BottomNav } from './BottomNav'
import { StatsCards } from './StatsCards'
import { WeekChart } from './WeekChart'
import { PoopButton } from './PoopButton'
import { EventCard } from './EventCard'
import { Header } from './Header'
import { UserAvatar } from './UserAvatar'
import { cacheFriendProfile } from '../lib/profileCache'

type Props = {
  profile: Profile
  onLogout: () => void
}

type Tab = 'home' | 'people' | 'feed' | 'settings'
type FeedTab = 'friends' | 'my'

// VAPID public key (safe to embed in client)
const VAPID_PUBLIC_KEY = 'BB9szPlMVlU9KtLpwYqFYOMOLpNo-Nb-xsbP3y18lAIM-29drXGSm0_-6RlzIfHvwj0V8VHX0wSt1Ym2LBRNDaE'

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return window.btoa(binary)
}

export function MainScreen({ profile, onLogout }: Props) {
  const navigate = useNavigate()
  const location = useLocation()

  // Hooks
  const { events, fetchEvents, addEvent, updateEventBristol, deleteEvent } = useMyEvents(profile)
  const { followers, following, requests, pendingOutgoing, fetchFollowers, fetchFollowing, followUser, unfollowUser, cancelRequest, acceptFollower, rejectFollower, removeFollower, blockUser, unblockUser, fetchBlockedUsers, searchUserByEmail, isFollowing, isPendingRequest, isBlocked } = useFriends(profile)
  const { friendsEvents, fetchFriendsEvents } = useFriendsEvents(profile, following)
  const { reactions, fetchReactions, handleReaction } = useReactions(profile)
  const { comments, newComment, setNewComment, fetchComments, handleAddComment } = useComments(profile)
  const { sendPushToUser, notifyFollowers, notifyReaction, notifyComment } = usePush()
  const { formatTimeAgo } = useTimeAgo()

  const { weekData, todayCount, weekCount, maxCount } = useWeekStats(events)
  const { ballastEvents, addBallastEvent } = useBallastStats(profile)
  const { weekData: ballastWeekData, todayCount: todayBallastCount, weekCount: weekBallastCount, maxCount: maxBallastCount } = useWeekStats(ballastEvents)

  // Local UI state
  const [activeTab, setActiveTab] = useState<Tab>(() => {
    // 1) Приоритет — вкладка, переданная при навигации из профиля друга
    //    (например, через BottomNav внутри UserProfile.tsx).
    try {
      const fromState = (location.state as any)?.activeTab
      if (typeof fromState === 'string' && ['home', 'people', 'feed', 'settings'].includes(fromState)) {
        return fromState as Tab
      }
    } catch {
      // ignore
    }
    // 2) Иначе — сохранённая ранее вкладка из sessionStorage.
    try {
      const saved = sessionStorage.getItem('pooptrack_active_tab')
      return (saved === 'home' || saved === 'people' || saved === 'feed' || saved === 'settings') ? (saved as Tab) : 'home'
    } catch {
      return 'home'
    }
  })

  useEffect(() => {
    try { sessionStorage.setItem('pooptrack_active_tab', activeTab) } catch {}
  }, [activeTab])

  const [feedTab, setFeedTab] = useState<FeedTab>('friends')
  const [peopleTab, setPeopleTab] = useState<'following' | 'followers'>('following')
  const [showBristolModal, setShowBristolModal] = useState(false)
  const [currentEventId, setCurrentEventId] = useState<string | null>(null)
  const [selectedType, setSelectedType] = useState<number | null>(null)
  const [showSuccess, setShowSuccess] = useState(false)
  const [successBristolType, setSuccessBristolType] = useState<number | null>(null)
  const [isSendingBallast, setIsSendingBallast] = useState(false)
  const [showBallastToast, setShowBallastToast] = useState(false)

  // Авто-скрытие баннера «Сбросить балласт» через 3.5 секунды
  useEffect(() => {
    if (!showBallastToast) return
    const timer = setTimeout(() => setShowBallastToast(false), 3500)
    return () => clearTimeout(timer)
  }, [showBallastToast])
  const [editingEventId, setEditingEventId] = useState<string | null>(null)
  const [highlightedEventId, setHighlightedEventId] = useState<string | null>(null)
  const [showAddFriendModal, setShowAddFriendModal] = useState(false)
  const [friendEmail, setFriendEmail] = useState('')
  const [friendSearchResult, setFriendSearchResult] = useState<any>(null)
  const [isSearchingFriend, setIsSearchingFriend] = useState(false)
  const [showUnfollowConfirm, setShowUnfollowConfirm] = useState(false)
  const [isUnfollowing, setIsUnfollowing] = useState(false)
  const [deleteConfirmEventId, setDeleteConfirmEventId] = useState<string | null>(null)
  const [isDeletingEvent, setIsDeletingEvent] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [isFollowingProfile, setIsFollowingProfile] = useState(false)
  const [followerMenuId, setFollowerMenuId] = useState<string | null>(null)
  const [confirmAction, setConfirmAction] = useState<{
    type: 'remove-follower' | 'block-user'
    followerId?: string
    userId?: string
    username?: string
  } | null>(null)
  const [isProcessingAction, setIsProcessingAction] = useState(false)

  // Fetch initial data
  useEffect(() => {
    fetchEvents()
    fetchFollowers()
    fetchFollowing()
  }, [fetchEvents, fetchFollowers, fetchFollowing])

  // При переключении на вкладку «Лента» всегда вызываем актуальный apiSync(),
  // чтобы история событий была синхронизирована между устройствами (ПК и телефон).
  useEffect(() => {
    if (activeTab === 'feed') {
      void fetchEvents()
    }
  }, [activeTab, fetchEvents])

  useEffect(() => {
    fetchFriendsEvents()
  }, [fetchFriendsEvents])

  useEffect(() => {
    if (friendsEvents.length > 0) {
      friendsEvents.forEach(event => {
        fetchReactions(event.id)
        fetchComments(event.id)
      })
    }
  }, [friendsEvents])

  useEffect(() => {
    if (events.length > 0) {
      events.forEach(event => {
        fetchReactions(event.id)
        fetchComments(event.id)
      })
    }
  }, [events])

  // Хук автоматической проверки обновлений
  const { updateAvailable, remoteVersion, applyUpdate, dismiss: dismissUpdate } = useAppUpdate()

  // Push-уведомления: баннер запроса разрешения и автоподписка при старте
  const [pushBannerShow, setPushBannerShow] = useState(false)

  // Убедиться, что push-подписка создана и сохранена в БД
  const ensurePushSubscription = useCallback(async () => {
    if (!profile) return
    try {
      const registration = await navigator.serviceWorker.ready
      const existing = await registration.pushManager.getSubscription()
      if (existing) return

      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as unknown as BufferSource,
      })

      await apiSavePushSubscription({
        endpoint: subscription.endpoint,
        p256dh: arrayBufferToBase64(subscription.getKey('p256dh')!),
        auth: arrayBufferToBase64(subscription.getKey('auth')!),
      })
    } catch (err) {
      console.warn('[Push] Не удалось создать подписку при старте:', err)
    }
  }, [profile])

  // Инициализация пушей при входе авторизованного пользователя
  useEffect(() => {
    if (!profile) return
    let cancelled = false

    const initPush = async () => {
      // Проверка поддержки Push API
      if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        return
      }

      const permission = Notification.permission

      if (permission === 'default') {
        // Попытка автоматического запроса (iOS Safari блокирует без клика)
        try {
          const p = await Notification.requestPermission()
          if (p === 'granted') {
            await ensurePushSubscription()
          } else if (!cancelled) {
            setPushBannerShow(true) // показать ненавязчивый баннер
          }
        } catch {
          if (!cancelled) setPushBannerShow(true)
        }
      } else if (permission === 'granted') {
        await ensurePushSubscription()
      }
    }

    initPush()
    return () => { cancelled = true }
  }, [profile, ensurePushSubscription])

  // Обработчик кнопки «Разрешить уведомления» в баннере
  const handleAllowNotifications = useCallback(async () => {
    try {
      const p = await Notification.requestPermission()
      if (p === 'granted') {
        await ensurePushSubscription()
      }
    } catch {
      // ignore
    } finally {
      setPushBannerShow(false)
    }
  }, [ensurePushSubscription])

  // Handlers
  const handlePoop = async () => {
    const eventId = await addEvent()
    if (eventId) {
      setCurrentEventId(eventId)
      setShowBristolModal(true)
      setSelectedType(null)
    }
  }

  // Балластный сброс: НЕ создаёт запись в таблице events (не попадает в ленту друзей,
  // мою историю и счётчики Сегодня / Неделя / Всего).
  // Короткий кулдаун защищает от случайного двойного тапа, но не блокирует
  // повторные нажатия после его истечения — пуш уходит каждый раз.
  const BALLAST_COOLDOWN_MS = 1000
  const handleResetBallast = async () => {
    if (isSendingBallast) return
    setIsSendingBallast(true)

    // Оптимистично добавляем событие сброса балласта в local state + localStorage.
    // Фоновая вставка в Supabase выполняется внутри addBallastEvent не блокируя UI.
    addBallastEvent()

    // Optimistic UI: показываем модалку «Газовая атака» мгновенно,
    // не дожидаясь сетевых запросов.
    setShowBallastToast(true)

    try {
      const rawUsername = (profile.username ?? '').trim()
      const senderName =
        rawUsername && rawUsername.toLowerCase() !== 'unknown' ? rawUsername : 'Друг'
      const pushBody =
        'Внимание! Газовая атака, воздушный балласт успешно сброшен 💨'
      // Подписчики текущего пользователя (строка friends, где user_id = текущий пользователь) —
      // актуальный список подтягивается из базы при каждом нажатии.
      const syncRes = await apiSync()
      const followersData = (syncRes.data?.friends || []).filter(
        (f: any) => f.user_id === profile.id
      )
      const followersList = (followersData || []) as Array<{ follower_id: string }>

      // Отправляем пуши всем подписчикам параллельно (не блокируем интерфейс),
      // используем Promise.allSettled — не прерываем цикл при ошибке одного пуша.
      await Promise.allSettled(
        followersList.map(async (f) => {
          if (f.follower_id === profile.id) return
          await sendPushToUser(
            f.follower_id,
            `${senderName} объявляет газовую атаку!`,
            pushBody
          )
        })
      )
    } catch (err) {
      console.warn('[Ballast] Ошибка отправки push подписчикам:', err)
    } finally {
      // Кулдаун после отправки, чтобы не спамить пушами при случайном двойном тапе.
      // Флаг гарантированно сбрасывается по истечении кулдауна.
      setTimeout(() => setIsSendingBallast(false), BALLAST_COOLDOWN_MS)
    }
  }

  const handleBristolSelect = (type: number) => {
    // СРАЗУ закрываем модалку выбора и показываем всплывающее окно результата —
    // синхронно, НЕ дожидаясь ответа от сервера!
    const eventId = currentEventId
    setShowBristolModal(false)
    setCurrentEventId(null)
    setSelectedType(type)
    setEditingEventId(null)
    setSuccessBristolType(type)
    setShowSuccess(true)

    // Отправка apiUpdateEvent выполняется в фоне (не блокирует UI).
    if (eventId) {
      void updateEventBristol(eventId, type).catch((err) => {
        console.error('[Bristol] Ошибка обновления записи:', err)
      })
    }
  }

  const handleBristolSkip = async () => {
    // Просто закрываем модалку, оставляя запись без типа стула.
    // Пуш не отправляем — запись остается в истории без Bristol-типа.
    setShowBristolModal(false)
    setCurrentEventId(null)
    setSelectedType(null)
    setEditingEventId(null)
  }

  // Открытие профиля другого пользователя (из «Люди», «Лента», поиска и т.д.):
  // берём ID именно этого человека (НЕ authUser.id и НЕ f.id записи дружбы),
  // кэшируем профиль в localStorage (cached_profiles) и передаём его через
  // navigate state, чтобы экран профиля открылся мгновенно без «Загрузки профиля…».
  const handleOpenFriendProfile = (friendProfile: Profile) => {
    if (!friendProfile.id) return
    try {
      cacheFriendProfile(friendProfile)
    } catch {
      // ignore
    }
    navigate(`/user/${friendProfile.id}`, { state: { profile: friendProfile } })
  }

  const handleAddFriend = () => {
    setShowAddFriendModal(true)
  }

  const handleSearchFriend = async () => {
    if (!friendEmail.trim()) return
    setIsSearchingFriend(true)
    try {
      const result = await searchUserByEmail(friendEmail)
      if (result) {
        setFriendSearchResult(result)
      } else {
        setFriendSearchResult({ error: 'Пользователь не найден' })
      }
    } catch (error) {
      console.error('[Search] Ошибка:', error)
      setFriendSearchResult({ error: 'Ошибка поиска' })
    } finally {
      setIsSearchingFriend(false)
    }
  }

  const handleFollowFriend = async (friendId: string, username: string) => {
    try {
      if (isPendingRequest(friendId)) {
        // Повторный клик по «Запрос отправлен» — отменяем заявку
        await cancelRequest(friendId)
        setFriendSearchResult(null)
        setFriendEmail('')
        return
      }
      await followUser(friendId)
      setFriendSearchResult(null)
      setFriendEmail('')
    } catch (error) {
      console.error('[Follow] Ошибка:', error)
    }
  }

  const handleAcceptFollower = async (followerUserId: string) => {
    setIsProcessingAction(true)
    try {
      await acceptFollower(followerUserId)
    } catch (error) {
      console.error('[AcceptFollower] Ошибка:', error)
    } finally {
      setIsProcessingAction(false)
    }
  }

  const handleRejectFollower = async (followerUserId: string) => {
    setIsProcessingAction(true)
    try {
      await rejectFollower(followerUserId)
    } catch (error) {
      console.error('[RejectFollower] Ошибка:', error)
    } finally {
      setIsProcessingAction(false)
    }
  }

  const handleRemoveFollower = async (followerUserId: string) => {
    setIsProcessingAction(true)
    try {
      await removeFollower(followerUserId)
    } catch (error) {
      console.error('[RemoveFollower] Ошибка:', error)
    } finally {
      setIsProcessingAction(false)
    }
  }

  const handleBlockUser = async (userId: string) => {
    setIsProcessingAction(true)
    try {
      await blockUser(userId)
    } catch (error) {
      console.error('[BlockUser] Ошибка:', error)
    } finally {
      setIsProcessingAction(false)
    }
  }

  const handleUnblockUser = async (userId: string) => {
    setIsProcessingAction(true)
    try {
      await unblockUser(userId)
      await fetchBlockedUsers()
    } catch (error) {
      console.error('[UnblockUser] Ошибка:', error)
    } finally {
      setIsProcessingAction(false)
    }
  }

  const handleConfirmAction = async () => {
    if (!confirmAction) return
    if (confirmAction.type === 'remove-follower' && confirmAction.followerId) {
      await handleRemoveFollower(confirmAction.followerId)
      setConfirmAction(null)
      return
    }
    if (confirmAction.type === 'block-user' && confirmAction.userId) {
      await handleBlockUser(confirmAction.userId)
      setConfirmAction(null)
      return
    }
  }

  const handleUnfollow = async () => {
    if (!friendSearchResult) return
    setIsUnfollowing(true)
    try {
      await unfollowUser(friendSearchResult.id)
      setShowUnfollowConfirm(false)
    } catch (error) {
      console.error('[Unfollow] Ошибка:', error)
    } finally {
      setIsUnfollowing(false)
    }
  }

  const handleDeleteEvent = (eventId: string) => {
    setDeleteConfirmEventId(eventId)
  }

  const confirmDeleteEvent = async () => {
    if (!deleteConfirmEventId) return
    setIsDeletingEvent(true)
    try {
      await deleteEvent(deleteConfirmEventId)
      setDeleteConfirmEventId(null)
    } catch (error) {
      console.error('[Delete] Ошибка:', error)
    } finally {
      setIsDeletingEvent(false)
    }
  }

  const handleReactionWithPush = async (eventId: string, reactionType: 'thumbs_up' | 'heart' | 'poop') => {
    await handleReaction(eventId, reactionType)
    await notifyReaction(eventId, reactionType, profile, reactions[eventId]?.userReaction)
  }

  const handleAddCommentWithPush = async (eventId: string) => {
    const text = newComment[eventId]?.trim()
    if (!text) return
    await handleAddComment(eventId)
    await notifyComment(eventId, profile, text)
  }

  const handleSuccessComplete = () => {
    setShowSuccess(false)
    setSuccessBristolType(null)
    if (successBristolType) {
      notifyFollowers(profile, successBristolType)
    }
  }

  // FeedTab props
  const feedTabProps = {
    feedTab,
    setFeedTab,
    friendsEvents,
    events,
    profile,
    profileUsername: profile.username,
    avatar: profile.avatar,
    reactions,
    comments,
    newComment,
    setNewComment,
    formatTimeAgo,
    handleReaction: handleReactionWithPush,
    handleAddComment: handleAddCommentWithPush,
    fetchFriendsEvents,
    handleDeleteEvent,
    highlightedEventId,
    setEditingEventId,
    setShowBristolModal,
    setCurrentEventId,
    navigate,
  }

  return (
    <div className="mobile-container min-h-dvh bg-transparent text-[#111827] pb-24">
      <PWAInstallBanner />

      {/* Баннер запроса разрешения на уведомления (permission === 'default') */}
      {pushBannerShow && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-md z-[60] px-4">
          <div className="flex items-center gap-3 bg-white/95 backdrop-blur-md border border-slate-200 rounded-[20px] p-3.5 shadow-[0_8px_30px_rgba(15,23,42,0.12)]">
            <span className="text-2xl">🔔</span>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold text-slate-900">Разрешите уведомления</div>
              <div className="text-[11px] text-slate-500 leading-tight">
                Включите пуш-уведомления, чтобы не пропустить важные обновления.
              </div>
            </div>
            <button
              type="button"
              onClick={handleAllowNotifications}
              className="shrink-0 bg-[#111827] hover:bg-[#1f2937] text-white text-xs font-bold px-3.5 py-2 rounded-full transition-colors"
            >
              Разрешить уведомления
            </button>
          </div>
        </div>
      )}

      {/* Модальное окно обновления приложения */}
      {updateAvailable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="bg-black/40 backdrop-blur-sm rounded-[24px] p-6 w-full max-w-md text-center shadow-2xl">
            <div className="text-4xl mb-2">🎉</div>
            <h2 className="text-xl font-extrabold text-white mb-2">Вышло обновление!</h2>
            <p className="text-sm text-slate-100 mb-5">
              Доступна новая версия приложения (v{remoteVersion}). Обновите приложение, чтобы получить свежие улучшения.
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={applyUpdate}
                className="flex-1 bg-white text-slate-900 py-3 rounded-full text-sm font-bold shadow-[0_4px_14px_rgba(15,23,42,0.18)] transition-colors hover:bg-slate-100"
              >
                Обновить
              </button>
              <button
                type="button"
                onClick={dismissUpdate}
                className="px-5 py-3 rounded-full bg-white/20 hover:bg-white/30 text-white text-sm font-semibold transition-colors"
              >
                Позже
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'home' && (
        <div className="px-4 pt-5 space-y-5">
          <Header activeTab="home" profile={profile} />

          {/* Блок «Вышло» — стеклянный остров */}
          <div className="glass-island animate-cascade-1">
            <StatsCards todayCount={todayCount} weekCount={weekCount} totalCount={events.length} variant="poop" />
            <WeekChart weekData={weekData} maxCount={maxCount} chartType="poop" />
            <PoopButton onPoop={handlePoop} onResetBallast={handleResetBallast} isSendingBallast={isSendingBallast} showBallastButton={false} />
          </div>

          {/* Блок «Балласт» — стеклянный остров */}
          <div className="glass-island animate-cascade-2">
            <StatsCards todayCount={todayBallastCount} weekCount={weekBallastCount} totalCount={ballastEvents.length} variant="ballast" />
            <WeekChart weekData={ballastWeekData} maxCount={maxBallastCount} chartType="ballast" />
            <PoopButton onPoop={handlePoop} onResetBallast={handleResetBallast} isSendingBallast={isSendingBallast} showPoopButton={false} />
          </div>

          {/* Список последних записей — каскадная анимация с задержкой 180ms */}
          <div className="animate-cascade-3">
            {events.length > 0 ? (
              <div className="space-y-2">
                {events.slice(0, 7).map((event) => (
                  <div key={event.id} className="bg-white rounded-[20px] p-3.5 border border-slate-200/70 flex items-center justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold shrink-0">
                        ✓
                      </div>
                      <div className="truncate">
                        <div className="text-sm font-bold text-[#111827]">Последняя запись</div>
                        <div className="text-xs text-slate-400 tabular-nums">{formatTimeAgo(event.created_at)}</div>
                      </div>
                    </div>
                    {getBristolShortLabel(event.bristol_type) && (
                      <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold shrink-0">
                        {getBristolShortLabel(event.bristol_type)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center text-xs text-slate-400 py-4">
                Записей пока нет. Нажмите «У меня вышло!»
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'people' && (
        <div className="px-4 pt-5 space-y-3.5">
          <h1 className="text-[32px] font-extrabold tracking-tight text-slate-900 leading-none">
            Люди
          </h1>

          <button
            onClick={handleAddFriend}
            className="w-full bg-white rounded-full p-2 pl-4 flex items-center justify-between shadow-[0_2px_10px_rgba(15,23,42,0.04)] text-left"
          >
            <span className="text-sm text-slate-400">🔍 Поиск пользователей по email</span>
            <span className="bg-[#111827] text-white text-xs font-semibold px-4 py-2 rounded-full">
              Найти
            </span>
          </button>

          <div className="bg-white p-1 rounded-full grid grid-cols-2 shadow-[0_2px_10px_rgba(15,23,42,0.04)]">
            <button
              onClick={() => setPeopleTab('following')}
              className={`py-2 rounded-full text-xs font-semibold transition-all ${
                peopleTab === 'following' ? 'bg-[#111827] text-white' : 'text-slate-600'
              }`}
            >
              Подписки ({following.length})
            </button>
            <button
              onClick={() => setPeopleTab('followers')}
              className={`py-2 rounded-full text-xs font-semibold transition-all ${
                peopleTab === 'followers' ? 'bg-[#111827] text-white' : 'text-slate-600'
              }`}
            >
              Подписчики ({followers.length})
            </button>
          </div>

          <div className="space-y-2.5">
            {(peopleTab === 'following' ? [...pendingOutgoing, ...following] : [...requests, ...followers]).map((f) => {
              const isPending = f.status === 'pending'
              const isAccepted = f.status === 'accepted'
              const isFollowerManagement = peopleTab === 'followers'
              // Целевой ID собеседника: в «Подписках» это user_id, в «Подписчиках» — follower_id
              const targetId = String(isFollowerManagement ? (f.follower_id ?? '') : f.user_id || '')
              // Профиль собеседника строится строго по targetId (не authUser.id, не f.id записи дружбы)
              const friendProfile: Profile = {
                id: targetId,
                username: f.username || 'Пользователь',
                avatar: f.avatar || '💩',
              }
              return (
                <div key={f.id} className="relative">
                  <div
                    onClick={() => targetId && handleOpenFriendProfile(friendProfile)}
                    className="bg-white rounded-[20px] p-3.5 flex items-center justify-between gap-3 shadow-[0_2px_12px_rgba(15,23,42,0.04)] cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 shrink-0 rounded-full overflow-hidden">
                        <UserAvatar avatar={f.avatar || null} containerClassName="w-12 h-12 rounded-full overflow-hidden shrink-0" className="object-cover" />
                      </div>
                      <div className="truncate">
                        <div className="text-sm font-bold text-[#111827] truncate">{f.username}</div>
                        <div className="text-xs text-slate-400">
                          {isFollowerManagement
                            ? isPending
                              ? 'Хочет подписаться на вас'
                              : isAccepted
                                ? 'Подписан(а) на вас'
                                : ''
                            : isPending
                              ? 'Запрос на подписку отправлен'
                              : isAccepted
                                ? 'Вы подписаны'
                                : 'Нажмите, чтобы подписаться'}
                        </div>
                        {!isFollowerManagement && (
                          <span className={`text-xs font-semibold px-3.5 py-1.5 rounded-full shrink-0 ${isPending ? 'bg-amber-100 text-amber-700' : isAccepted ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-700'}`}>
                            {isPending ? 'Запрос отправлен' : isAccepted ? 'Вы подписаны' : 'Подписать'}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Кнопки Принять/Отклонить внутри карточки для входящей заявки */}
                    {isFollowerManagement && isPending && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); handleAcceptFollower(targetId) }}
                          className="bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold px-4 py-2 rounded-full transition-colors"
                        >
                          Принять
                        </button>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); handleRejectFollower(targetId) }}
                          className="bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-xs font-bold px-4 py-2 rounded-full transition-colors"
                        >
                          Отклонить
                        </button>
                      </div>
                    )}
                  </div>

                  {isFollowerManagement && !isPending && (
                    <div className="absolute top-3 right-3 z-10">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setFollowerMenuId(followerMenuId === f.id ? null : f.id) }}
                        className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 text-sm font-bold transition-colors"
                        aria-label="Действия"
                      >
                        ⋯
                      </button>
                      {followerMenuId === f.id && (
                        <div className="absolute right-0 mt-1 w-48 bg-white rounded-2xl border border-slate-200 shadow-lg py-1.5 z-20">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setConfirmAction({ type: 'remove-follower', followerId: targetId, username: f.username }) }}
                            className="w-full text-left px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                          >
                            Удалить из подписчиков
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setConfirmAction({ type: 'block-user', userId: targetId, username: f.username }) }}
                            className="w-full text-left px-4 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors"
                          >
                            Заблокировать
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {activeTab === 'feed' && <FeedTabView {...feedTabProps} />}

      {activeTab === 'settings' && <SettingsTab profile={profile} onLogout={onLogout} onApplyUpdate={applyUpdate} />}
      {showBristolModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl">
            <h2 className="text-xl font-extrabold text-center mb-1 text-[#111827]">Какой формы?</h2>
            <p className="text-xs text-center mb-4 text-slate-400">Шкала Бристольской формы стула</p>
            <div className="space-y-2 mb-5">
             {[1, 2, 3, 4, 5, 6, 7].map((type) => (
                <button
                  key={type}
                  type="button"
                  disabled={false}
                  onClick={() => handleBristolSelect(type)}
                  className={`w-full p-3 rounded-2xl text-left transition-all flex items-center gap-3 ${
                    selectedType === type ? 'bg-indigo-50 ring-2 ring-indigo-500' : 'bg-slate-50 hover:bg-slate-100'
                  }`}
                >
                  <span className="text-2xl">{BRISTOL_EMOJIS[type]}</span>
                  <span className="w-3.5 h-3.5 rounded-full shrink-0 bg-slate-900" />
                  <div>
                    <div className="font-bold text-sm text-[#111827]">
                      {type === 1 && 'Запор'}
                      {type === 2 && 'Склонность к запору'}
                      {type === 3 && 'Норма'}
                      {type === 4 && 'Идеал'}
                      {type === 5 && 'Склонность к диарее'}
                      {type === 6 && 'Диарея'}
                      {type === 7 && 'Сильная диарея'}
                    </div>
                    <div className="text-xs text-slate-500">
                      {type === 1 && 'Отдельные твёрдые комочки'}
                      {type === 2 && 'Комковатая и плотная'}
                      {type === 3 && 'Колбаска с трещинами'}
                      {type === 4 && 'Гладкая колбаска'}
                      {type === 5 && 'Мягкие кусочки'}
                      {type === 6 && 'Пушистые кусочки'}
                      {type === 7 && 'Водянистый'}
                    </div>
                  </div>
                </button>
              ))}
            </div>
            <button onClick={handleBristolSkip} className="w-full py-2.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">
              Пропустить
            </button>
          </div>
        </div>
      )}

      {showAddFriendModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl">
            <h2 className="text-xl font-extrabold text-center mb-1 text-[#111827]">Добавить друга</h2>
            <p className="text-xs text-center mb-4 text-slate-400">Введите email друга для поиска</p>
            <div className="flex gap-2 mb-4">
              <input
                type="email"
                value={friendEmail}
                onChange={(e) => setFriendEmail(e.target.value)}
                placeholder="friend@example.com"
                className="flex-1 h-11 bg-slate-50 border border-slate-200 rounded-full px-4 text-sm focus:outline-none focus:border-[#111827]"
              />
              <button
                onClick={handleSearchFriend}
                disabled={isSearchingFriend || !friendEmail.trim()}
                className="h-11 px-5 bg-[#111827] text-white rounded-full text-xs font-bold disabled:opacity-50"
              >
                {isSearchingFriend ? '...' : 'Искать'}
              </button>
            </div>
            {friendSearchResult && !friendSearchResult.error && (
              <div className="rounded-2xl p-4 mb-4 bg-slate-50 flex items-center justify-between gap-3">
                <div
                  className="flex items-center gap-3 min-w-0 cursor-pointer"
                  onClick={() => {
                    const friendProfile: Profile = {
                      id: friendSearchResult.id,
                      username: friendSearchResult.username,
                      avatar: friendSearchResult.avatar || '💩',
                    }
                    handleOpenFriendProfile(friendProfile)
                  }}
                >
                  <div className="w-12 h-12 shrink-0 rounded-full overflow-hidden">
                    <UserAvatar avatar={friendSearchResult.avatar || null} containerClassName="w-12 h-12 rounded-full overflow-hidden shrink-0" className="object-cover" />
                  </div>
                  <div className="truncate">
                    <div className="font-bold text-sm text-[#111827] truncate">{friendSearchResult.username}</div>
                    <div className="text-xs text-slate-400 truncate">{friendSearchResult.email}</div>
                  </div>
                </div>
                <button
                  onClick={(e) => { e.stopPropagation(); handleFollowFriend(friendSearchResult.id, friendSearchResult.username) }}
                  className="px-4 py-2 bg-[#111827] text-white rounded-full text-xs font-bold shrink-0"
                >
                  Подписаться
                </button>
              </div>
            )}
            {friendSearchResult?.error && (
              <div className="text-center text-xs text-rose-500 mb-4">{friendSearchResult.error}</div>
            )}
            <button onClick={() => setShowAddFriendModal(false)} className="w-full h-11 bg-slate-100 text-slate-700 rounded-full text-xs font-semibold">
              Закрыть
            </button>
          </div>
        </div>
      )}

      {showSuccess && <SuccessAnimation bristolType={successBristolType} onComplete={handleSuccessComplete} />}

      {/* Баннер «Сбросить балласт» — поверх контента, исчезает через 4 секунды */}
      {showBallastToast && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }}
          onClick={() => setShowBallastToast(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="ballast-modal-card ballast-card-gradient relative w-full max-w-sm rounded-3xl overflow-hidden shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-6 pb-6 pt-2 text-center">
              <h2 className="text-xl font-bold uppercase tracking-widest mb-2 text-lime-400">
                Внимание! Газовая атака!
              </h2>
              <p className="text-lg font-medium text-white leading-relaxed mb-4">
                Воздушный балласт успешно сброшен
              </p>
              <button
                type="button"
                onClick={() => setShowBallastToast(false)}
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-white/80 hover:bg-white text-sm text-slate-800 px-3 py-1.5 mt-4"
                aria-label="Закрыть"
              >
                ✕
              </button>
            </div>
            {/* Gas stream SVG animations */}
            <svg className="absolute top-0 left-0 right-0 bottom-0 pointer-events-none w-full h-full" aria-hidden="true">
              <g className="gas-stream">
                <path
                  stroke="rgba(163, 230, 53, 0.45)"
                  strokeWidth="2"
                  fill="none"
                  className="gas-stream"
                  d="M 20 190 Q 40 90, 80 40 Q 120 10, 160 0"
                />
                <path
                  stroke="rgba(250, 204, 21, 0.35)"
                  strokeWidth="2"
                  fill="none"
                  className="gas-stream"
                  d="M 50 200 Q 80 100, 130 50 Q 180 20, 230 5"
                />
                <path
                  stroke="rgba(16, 185, 129, 0.4)"
                  strokeWidth="2"
                  fill="none"
                  className="gas-stream"
                  d="M 80 210 Q 110 110, 160 60 Q 210 30, 260 15"
                />
              </g>
            </svg>
            {/* Flying 💨 emoji icons around the card */}
            <div className="gas-puff absolute top-8 left-8 text-3xl" style={{ animation: 'gasPuff 3s ease-in-out 0.2s infinite', fontSize: '2rem' }}>💨</div>
            <div className="gas-puff absolute top-4 right-10 text-3xl" style={{ animation: 'gasPuff 3s ease-in-out 1s infinite', fontSize: '2rem' }}>💨</div>
            <div className="gas-puff absolute bottom-8 left-10 text-3xl" style={{ animation: 'gasPuff 3s ease-in-out 1.8s infinite', fontSize: '2rem' }}>💨</div>
            <div className="gas-puff absolute bottom-4 right-8 text-3xl" style={{ animation: 'gasPuff 3s ease-in-out 2.6s infinite', fontSize: '2rem' }}>💨</div>
            {/* Floating gas clouds */}
            <div
              className="gas-cloud absolute top-1/2 left-1/4 w-24 h-24 rounded-full bg-yellow-400/30 -translate-x-1/2 -translate-y-1/2"
              style={{ animation: 'gasFloat 4s ease-in-out infinite' }}
            />
            <div
              className="gas-cloud absolute top-1/4 right-1/5 w-32 h-32 rounded-full bg-lime-400/20 blur-lg -translate-x-1/2 -translate-y-1/2"
              style={{ animation: 'gasFloat 5s ease-in-out 1.2s infinite' }}
            />
            <div
              className="gas-cloud absolute bottom-1/3 left-1/6 w-36 h-36 rounded-full bg-emerald-400/20 blur-xl -translate-x-1/2 -translate-y-1/2"
              style={{ animation: 'gasDrift 6s ease-in-out 2.4s infinite' }}
            />
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={!!deleteConfirmEventId}
        title="Удаление записи"
        message="Вы уверены, что хотите удалить эту запись? Это действие нельзя отменить."
        confirmText="Удалить"
        cancelText="Отмена"
        onConfirm={confirmDeleteEvent}
        onCancel={() => setDeleteConfirmEventId(null)}
        confirmClassName="bg-rose-500 hover:bg-rose-600 text-white"
      />

      <BottomNav activeTab={activeTab} setActiveTab={setActiveTab} onPoop={handlePoop} />
    </div>
  )
}
