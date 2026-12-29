// ================================================================
// PoopTrack v2.0.0 — Friend profile caching module
// ================================================================
// Сохраняет профили друзей в localStorage (cached_profiles) для мгновенного
// отображения при навигации между профилями. Не блокирует интерфейс.

import { Profile } from './api'

export interface CachedProfile {
  id: string
  username: string
  avatar: string
  [key: string]: any
}

const CACHED_PROFILES_KEY = 'cached_profiles'

function readCachedProfiles(): Record<string, CachedProfile> {
  try {
    const raw = localStorage.getItem(CACHED_PROFILES_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeCachedProfiles(map: Record<string, CachedProfile>): void {
  try {
    localStorage.setItem(CACHED_PROFILES_KEY, JSON.stringify(map))
  } catch {
    // ignore
  }
}

/**
 * Кэширует профиль друга. Вызывается при открытии профиля.
 * Профиль сохраняется под ключом его id.
 */
export function cacheFriendProfile(profile: Profile): void {
  const map = readCachedProfiles()
  map[String(profile.id)] = { id: profile.id, username: profile.username || '', avatar: profile.avatar || '💩', updated_at: profile.updated_at }
  writeCachedProfiles(map)
}

/**
 * Получает кэшированный профиль по userId.
 * Сначала ищет точный match по id, затем по нижнему регистру.
 */
export function getCachedFriendProfile(userId: string): Profile | null {
  const map = readCachedProfiles()
  const keyLower = String(userId).toLowerCase()

  // 1) Точный match
  const direct = map[String(userId)]
  if (direct && direct.id) return direct as unknown as Profile

  // 2) Match по нижнему регистру id
  const foundById = Object.values(map).find(
    (p: any) => String(p.id).toLowerCase() === keyLower
  )
  if (foundById && foundById.id) return foundById as unknown as Profile

  // 3) Match по username
  const foundByUsername = Object.values(map).find(
    (p: any) => (p.username || '').toLowerCase() === keyLower
  )
  if (foundByUsername && foundByUsername.id) return foundByUsername as unknown as Profile

  return null
}