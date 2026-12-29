// ================================================================
// PoopTrack v2.0.0 — Unified client API module (Yandex Cloud Function)
// ================================================================
// Единый модуль для работы с новым бэкендом через Yandex Cloud Function.
// Все запросы отправляются POST на VITE_API_URL с JSON-телом { action, ... }
// и заголовком X-Auth-Token: <jwt_token>. Токен хранится в localStorage.

export interface ApiResponse<T = any> {
  ok: boolean;
  data?: T;
  error?: string;
}

// ---------------- Types ----------------

export interface Profile {
  id: string;
  username: string;
  avatar: string;
  email?: string | null;
  updated_at?: string;
}

export interface PoopEvent {
  id: string;
  user_id: string;
  created_at: string;
  bristol_type?: number | null;
  profiles?: {
    id: string;
    username: string;
    email?: string | null;
    avatar: string;
  };
}

export interface BallastEvent {
  id: string;
  user_id: string;
  created_at: string;
}

export interface Friend {
  id: string;
  user_id: string;
  follower_id?: string;
  username: string;
  avatar: string;
  status: 'pending' | 'accepted';
}

export interface Notification {
  id: string;
  friend_id: string;
  friend_username: string;
  avatar: string;
  created_at: string;
}

export interface ReactionCounts {
  thumbs_up: number;
  heart: number;
  poop: number;
  userReaction?: string;
}

export interface Comment {
  id: string;
  user_id: string;
  username: string;
  avatar: string;
  text: string;
  created_at: string;
}

export interface PushSubscription {
  id?: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  updated_at?: string;
}

export interface SyncData {
  profile: Profile | null;
  profiles: Profile[];
  events: PoopEvent[];
  ballast_events: BallastEvent[];
  friends: Friend[];
  blocked_users: Profile[];
  reactions: Record<string, ReactionCounts>;
  comments: Record<string, Comment[]>;
  notifications: Notification[];
}

const DEFAULT_API_URL = 'https://functions.yandexcloud.net/d4ec1v9tb07nou22djrp';

function getApiUrl(): string {
  const envUrl =
    typeof import.meta.env !== 'undefined'
      ? (import.meta.env.VITE_API_URL as string | undefined)
      : undefined;
  return envUrl || DEFAULT_API_URL;
}

export const VAPID_PUBLIC_KEY =
  (typeof import.meta.env !== 'undefined'
    ? (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)
    : undefined) ||
  'BJ6qqDp9ppcrGTIPIGn2Iy0YPIzEq0lV7IL9_CKHm7b-WP7jkiKtk1CMX-HuL_xY8yZxdHe_xWj6PR_huSYkxiM';

const TOKEN_KEY = 'poop_token';
const PROFILE_KEY = 'poop_profile';

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    /* ignore */
  }
}

export function getCachedProfile(): Profile | null {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return null;
    const profile = JSON.parse(raw) as Profile;
    return profile && profile.id ? profile : null;
  } catch {
    return null;
  }
}

export function saveCachedProfile(profile: Profile | null): void {
  try {
    if (profile) {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    } else {
      localStorage.removeItem(PROFILE_KEY);
    }
  } catch {
    /* ignore */
  }
}

function saveAuthData(token: string, profile: Profile): void {
  setToken(token);
  saveCachedProfile(profile);
}

export function clearAuthStorage(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(PROFILE_KEY);
  } catch {
    /* ignore */
  }
}

async function apiCall<T>(action: string, params?: Record<string, any>): Promise<ApiResponse<T>> {
  const token = getToken() || '';
  const body: Record<string, any> = { action };
  if (params) {
    Object.assign(body, params);
  }
  const res = await fetch(getApiUrl(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Auth-Token': token,
    },
    body: JSON.stringify(body),
  });
  let data: any;
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok) {
    return { ok: false, error: (data?.error || `HTTP ${res.status}`) as string, data: undefined as any };
  }
  // Backend returns JSON directly in the root of the response (no { data: {...} } wrapper).
  // Return the whole parsed object. Error only if body contains an `error` field.
  if (data.error) {
    return { ok: false, error: data.error as string, data: undefined as any };
  }
  return { ok: true, data: data, error: undefined } as ApiResponse<T>;
}

export async function apiRegister(params: {
  email: string;
  password: string;
  username: string;
}): Promise<ApiResponse<{ token: string; profile: Profile }>> {
  const res = await apiCall<{ token: string; profile: Profile }>('register', params);
  if (res.data?.token && res.data?.profile) {
    saveAuthData(res.data.token, res.data.profile);
  }
  return res;
}

export async function apiLogin(params: { email: string; password: string }): Promise<
  ApiResponse<{ token: string; profile: Profile }>
> {
  const res = await apiCall<{ token: string; profile: Profile }>('login', params);
  if (res.data?.token && res.data?.profile) {
    saveAuthData(res.data.token, res.data.profile);
  }
  return res;
}

export async function apiChangePassword(params: { newPassword: string }): Promise<ApiResponse> {
  return apiCall('change_password', params);
}

export async function apiDeleteAccount(): Promise<ApiResponse> {
  const res = await apiCall('delete_account', {});
  if (res.ok) {
    clearAuthStorage();
  }
  return res;
}

export async function apiSync(): Promise<ApiResponse<SyncData>> {
  return apiCall('sync', {});
}

export async function apiUpdateProfile(params: {
  username?: string;
  avatar?: string;
}): Promise<ApiResponse<Profile>> {
  return apiCall('update_profile', params);
}

export async function apiCreateEvent(params: {
  id: string;
  bristol_type?: number | null;
  created_at: string;
  notify?: boolean;
}): Promise<ApiResponse<PoopEvent>> {
  return apiCall('create_event', params);
}

export async function apiUpdateEvent(params: {
  id: string;
  bristol_type?: number | null;
  created_at?: string;
}): Promise<ApiResponse<PoopEvent>> {
  return apiCall('update_event', params);
}

export async function apiDeleteEvent(params: { id: string }): Promise<ApiResponse> {
  return apiCall('delete_event', params);
}

export async function apiCreateBallast(params: {
  id: string;
  created_at: string;
}): Promise<ApiResponse<BallastEvent>> {
  return apiCall('create_ballast', params);
}

export async function apiFollowUser(params: { target_id: string }): Promise<ApiResponse> {
  return apiCall('follow_user', params);
}

export async function apiRespondFollow(params: { id: string; accept: boolean }): Promise<ApiResponse> {
  return apiCall('respond_follow', params);
}

export async function apiUnfollowUser(params: { target_id: string }): Promise<ApiResponse> {
  return apiCall('unfollow_user', params);
}

export async function apiBlockUser(params: { target_id: string }): Promise<ApiResponse> {
  return apiCall('block_user', params);
}

export async function apiUnblockUser(params: { target_id: string }): Promise<ApiResponse> {
  return apiCall('unblock_user', params);
}

export async function apiToggleReaction(params: {
  event_id: string;
  reaction_type: 'thumbs_up' | 'heart' | 'poop';
}): Promise<ApiResponse> {
  return apiCall('toggle_reaction', params);
}

export async function apiAddComment(params: {
  event_id: string;
  comment_text: string;
}): Promise<ApiResponse<Comment>> {
  return apiCall('add_comment', params);
}

export async function apiDeleteComment(params: { id: string }): Promise<ApiResponse> {
  return apiCall('delete_comment', params);
}

export async function apiSavePushSubscription(params: {
  endpoint: string;
  p256dh: string;
  auth: string;
}): Promise<ApiResponse> {
  return apiCall('save_push_subscription', params);
}

export async function apiDeletePushSubscription(params: { endpoint: string }): Promise<ApiResponse> {
  return apiCall('delete_push_subscription', params);
}

export async function apiSendTestPush(): Promise<ApiResponse> {
  return apiCall('send_test_push', {});
}

