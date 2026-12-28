import { useState, useEffect } from 'react'
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import {
  apiSync,
  apiDeleteAccount,
  Profile,
  getCachedProfile,
  saveCachedProfile,
  clearAuthStorage,
} from './lib/api'
import { AuthScreen } from './components/AuthScreen'
import { MainScreen } from './components/MainScreen'
import { UserProfile } from './components/UserProfile'

// Ключ для кэшированного профиля в localStorage
const CACHED_PROFILE_KEY = 'poop_cached_profile'

// Проверка валидности кэшированного профиля (структура + время жизни 7 дней)
function getCachedProfileEx(): Profile | null {
  try {
    const raw = localStorage.getItem(CACHED_PROFILE_KEY)
    if (!raw) return null
    const { profile, timestamp } = JSON.parse(raw)
    if (!profile?.id || !profile?.username) return null
    const ageMs = Date.now() - (timestamp ?? 0)
    const maxAgeMs = 7 * 24 * 60 * 60 * 1000 // 7 дней
    if (ageMs > maxAgeMs) return null
    return profile as Profile
  } catch {
    return null
  }
}

function saveCachedProfileEx(profile: Profile | null) {
  try {
    if (profile) {
      localStorage.setItem(CACHED_PROFILE_KEY, JSON.stringify({ profile, timestamp: Date.now() }))
    } else {
      localStorage.removeItem(CACHED_PROFILE_KEY)
    }
  } catch {
    // ignore
  }
}

function App() {
  // Инициализируем профиль из кэша localStorage при первом рендере (lazy init),
  // чтобы пользователь мгновенно попал в интерфейс без ожидания сети.
  const [session, setSession] = useState<any>(null)
  const [profile, setProfile] = useState<Profile | null>(() => {
    const cached = getCachedProfileEx()
    return cached
  })
  const [loading, setLoading] = useState(() => !getCachedProfileEx())
  const [warning, setWarning] = useState<string | null>(null)

  useEffect(() => {
    console.log('[PoopTracker] Запуск приложения...')

    // Если есть кэшированный профиль — считаем сессию активной мгновенно
    const cached = getCachedProfileEx()
    if (cached && !session) {
      setProfile(cached)
      setSession({ user: cached } as any)
      // Запускаем фоновую синхронизацию с таймаутом (не блокирует интерфейс)
      const timer = setTimeout(() => {
        void backgroundSync()
      }, 0)
      return () => clearTimeout(timer)
    }

    // Если кэша нет — интерфейс рендерится без зависаний (экран входа),
    // sync выполнится после входа.
  }, [session])

  const backgroundSync = async () => {
    try {
      const res = await apiSync()
      if (res.ok && res.data) {
        if (res.data.profile) {
          setProfile(res.data.profile)
          saveCachedProfileEx(res.data.profile)
        }
        console.log('[PoopTracker] Фоновая синхронизация завершена')
      }
    } catch (err: any) {
      console.warn('[PoopTracker] Фоновая синхронизация не удалась:', err?.message || err)
    } finally {
      setLoading(false)
    }
  }

  const handleLogout = async () => {
    try {
      console.log('[PoopTracker] Выход...')
      try {
        await apiDeleteAccount()
      } catch {
        // ignore — очистка локального состояния всё равно выполняется
      }
      setSession(null)
      setProfile(null)
      setWarning(null)
      clearAuthStorage()
      saveCachedProfileEx(null)
      console.log('[PoopTracker] Выход выполнен')
    } catch (err: any) {
      console.error('[PoopTracker] Ошибка выхода:', err)
    }
  }

  const dismissWarning = () => {
    setWarning(null)
  }

  // Экран загрузки (только если нет кэша и не загружено)
  if (loading) {
    return (
      <HashRouter>
        <div className="mobile-container flex items-center justify-center p-4">
          <div className="text-center">
            <img src={import.meta.env.BASE_URL + 'logo.svg'} alt="PoopTrack" className="w-24 h-24 mx-auto mb-4" />
            <p className="text-sm" style={{ color: 'var(--muted-foreground)' }}>
              Загрузка…
            </p>
          </div>
        </div>
      </HashRouter>
    )
  }

  // Экран авторизации (нет сессии и нет профиля — ни из кэша, ни из сети)
  if (!session && !profile) {
    return (
      <HashRouter>
        <>
          <AuthScreen recoveryMode={false} onPasswordUpdated={() => {}} />
          {warning && (
            <div className="fixed bottom-4 left-4 right-4 z-50 max-w-md mx-auto">
              <div className="bg-amber-500/90 backdrop-blur-lg border-2 border-amber-400 rounded-2xl p-4 shadow-xl">
                <div className="flex items-start gap-3">
                  <span className="text-2xl">⚠️</span>
                  <div className="flex-1">
                    <p className="text-amber-950 text-sm font-semibold whitespace-pre-line">{warning}</p>
                  </div>
                  <button
                    onClick={dismissWarning}
                    aria-label="Закрыть предупреждение"
                    className="text-amber-950 hover:text-amber-800 font-bold text-xl leading-none"
                  >
                    ×
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      </HashRouter>
    )
  }

  return (
    <HashRouter>
      <div className="mobile-container">
        <Routes>
          <Route
            path="/"
            element={
              <MainScreen
                profile={profile ?? { id: '', username: '', avatar: 'Panda', updated_at: '' }}
                onLogout={handleLogout}
              />
            }
          />
          <Route
            path="/user/:userId"
            element={
              <UserProfile
                currentUserProfile={profile ?? { id: '', username: '', avatar: 'Panda', updated_at: '' }}
                onLogout={handleLogout}
              />
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </HashRouter>
  )
}

export default App
