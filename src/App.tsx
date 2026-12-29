import { useState, useEffect } from 'react'
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import {
  apiSync,
  apiDeleteAccount,
  Profile,
  getToken,
  getCachedProfile,
  clearAuthStorage,
} from './lib/api'
import { AuthScreen } from './components/AuthScreen'
import { MainScreen } from './components/MainScreen'
import { UserProfile } from './components/UserProfile'
import { AppDataProvider } from './lib/AppDataContext'

const CACHED_PROFILE_KEY = 'poop_cached_profile'

function getCachedProfileEx(): Profile | null {
  try {
    const raw = localStorage.getItem(CACHED_PROFILE_KEY)
    if (!raw) return null
    const stored = JSON.parse(raw) as { profile: Profile; timestamp: number }
    if (!stored.profile?.id || !stored.profile?.username) return null
    const ageMs = Date.now() - (stored.timestamp ?? 0)
    const maxAgeMs = 7 * 24 * 60 * 60 * 1000
    if (ageMs > maxAgeMs) return null
    return stored.profile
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
  } catch {}
}

export default function App() {
  const [session, setSession] = useState<any>(null)
  const [profile, setProfile] = useState<Profile | null>(() => getCachedProfileEx() ?? getCachedProfile())
  const [token, setToken] = useState<string | null>(() => getToken())
  const [loading, setLoading] = useState(false)
  const [warning, setWarning] = useState<string | null>(null)

  // Фоновая синхронизация: не блокирует интерфейс, стартует после первого рендера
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

  useEffect(() => {
    console.log('[PoopTracker] Запуск приложения...')
    // Если есть кэш профиля — главный экран уже отрисован мгновенно,
    // запускаем sync() в фоне (не блокирует интерфейс)
    if (getCachedProfileEx() || getCachedProfile()) {
      const timer = setTimeout(() => {
        void backgroundSync()
      }, 0)
      return () => clearTimeout(timer)
    }
    // Если токена или кэша нет — AuthScreen уже показан мгновенно, ничего не ждём
  }, [])

  const handleLogout = async () => {
    try {
      console.log('[PoopTracker] Выход...')
      try {
        await apiDeleteAccount()
      } catch {
        // ignore
      }
      setSession(null)
      setProfile(null)
      setToken(null)
      setWarning(null)
      clearAuthStorage()
      saveCachedProfileEx(null)
      console.log('[PoopTracker] Выход выполнен')
    } catch (err: any) {
      console.error('[PoopTracker] Ошибка выхода:', err)
    }
  }

  // Мгновенно открываем главный экран после успешного login/register:
  // apiLogin/apiRegister уже сохранили token и profile в localStorage,
  // поэтому просто читаем их оттуда и обновляем состояние.
  const handleAuthSuccess = () => {
    const storedToken = getToken()
    const storedProfile = getCachedProfile()
    if (storedToken && storedProfile) {
      setToken(storedToken)
      setProfile(storedProfile)
      saveCachedProfileEx(storedProfile)
    }
  }

  const dismissWarning = () => {
    setWarning(null)
  }

  // Экран авторизации: нет токена ИЛИ нет кэшированного профиля —
  // открывается МГНОВЕННО (loading = false с самого старта, без ожидания sync)
  if (!token || !profile) {
    return (
      <AppDataProvider>
        <HashRouter>
          <AuthScreen recoveryMode={false} onPasswordUpdated={() => {}} onAuthSuccess={handleAuthSuccess} />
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
        </HashRouter>
      </AppDataProvider>
    )
  }

  // Главный экран: токен и кэшированный профиль есть — открываем сразу,
  // sync() уже запущен в фоне через useEffect
  return (
    <AppDataProvider>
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
    </AppDataProvider>
  )
}
