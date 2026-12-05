/**
 * 账号状态（前端）。
 *
 * 会话在服务端用 httpOnly cookie 承载，前端只保存「当前是谁」这个结果，
 * 不接触令牌本体。
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { blockDraftWrites, clearMakeDraft, resumeDraftWrites } from './make-draft';
import { beginSharedReset, finishSharedReset, rotateDraftTabSession, sharedDeviceEnabled, sharedResetPending } from './shared-device';

export interface UserProfile {
  id: string;
  uid: string;
  username: string;
  email: string | null;
  avatar: string | null;
  birthday?: string | null;
  address: { receiver?: string; phone?: string; detail?: string } | null;
  balanceCents: number;
  balance: string;
  createdAt: string;
}

export interface AuthConfig {
  emailDomains: string[];
  usernameRule: string;
  passwordRule: string;
  /** 用户名为可选的展示名（邮箱注册后）。 */
  nicknameOptional?: boolean;
  emailRequired?: boolean;
  /** 邮件服务是否可用 —— 不可用时注册要禁用，避免用户填完才发现发不出码。 */
  mailAvailable?: boolean;
  userCount: number;
  /** 每日限量注册名额（东八区自然日）。 */
  dailyRegisterLimit?: number;
  todayRegisteredCount?: number;
  remainingRegisterQuota?: number;
}

interface AuthState {
  user: UserProfile | null;
  config: AuthConfig | null;
  loading: boolean;
  refresh: () => Promise<void>;
  /** 注册：邮箱 + 验证码 + 密码，用户名可选。 */
  register: (
    email: string,
    password: string,
    confirmation: string,
    code: string,
    username?: string,
  ) => Promise<void>;
  /** 登录：邮箱（兼容老的用户名账号）。 */
  login: (email: string, password: string) => Promise<void>;
  /** 注册发码。 */
  sendRegisterCode: (email: string) => Promise<{ ok: boolean; expiresInMinutes: number }>;
  logout: () => Promise<void>;
  setUser: (user: UserProfile) => void;
}

const AuthContext = createContext<AuthState | null>(null);

async function post(path: string, body?: unknown) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await response.text();
  const data = raw ? JSON.parse(raw) : {};
  if (!response.ok) throw new Error(data.error || `请求失败（HTTP ${response.status}）`);
  return data;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<UserProfile | null>(null);
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/auth/me', { cache: 'no-store' });
      const data = await response.json();
      setUserState(data.authenticated ? (data.user as UserProfile) : null);
    } catch {
      setUserState(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    fetch('/api/auth/config', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => setConfig(d as AuthConfig))
      .catch(() => setConfig(null));
  }, [refresh]);

  /**
   * 注册：邮箱 + 验证码 + 密码。
   * 用户名是可选的展示名，不填由后端从邮箱前缀推。
   */
  const register = useCallback(async (
    email: string,
    password: string,
    confirmation: string,
    code: string,
    username?: string,
  ) => {
    const data = await post('/api/auth/register', {
      email, password, passwordConfirmation: confirmation, code,
      ...(username ? { username } : {}),
    });
    setUserState(data.user as UserProfile);
  }, []);

  /** 登录：邮箱（也兼容老的用户名账号）。 */
  const login = useCallback(async (email: string, password: string) => {
    const data = await post('/api/auth/login', { email, password });
    setUserState(data.user as UserProfile);
  }, []);

  /** 注册发码。注册时还没有登录态，走独立的公开接口。 */
  const sendRegisterCode = useCallback(async (email: string) => {
    const data = await post('/api/auth/register/send-code', { email });
    return data as { ok: boolean; expiresInMinutes: number };
  }, []);

  const logout = useCallback(async () => {
    blockDraftWrites();
    const shared = sharedDeviceEnabled();
    const ownReset = shared && !sharedResetPending() ? beginSharedReset() : null;
    // Remove local private drafts even when the server logout later fails.
    const sharedCleared = shared ? await clearMakeDraft({ allSessions: true }) : undefined;
    try { await post('/api/auth/logout'); }
    catch (e) { resumeDraftWrites(); throw e; }
    const cleared = sharedCleared ?? await clearMakeDraft();
    rotateDraftTabSession();
    setUserState(null);
    if (!cleared) throw new Error('退出账号成功，但浏览器草稿清除未能确认；请手动清除站点数据。');
    if (ownReset) { finishSharedReset(ownReset); window.location.replace('/app/make?shared=1'); }
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      user, config, loading, refresh, register, login, sendRegisterCode, logout,
      setUser: setUserState,
    }),
    [user, config, loading, refresh, register, login, sendRegisterCode, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return ctx;
}

/** 头像：目前用渐变色块 + 首字母，不依赖外部图片。 */
export function avatarStyle(seed: string): { background: string } {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 360;
  }
  return {
    background: `linear-gradient(135deg, hsl(${hash} 32% 42%), hsl(${(hash + 48) % 360} 38% 28%))`,
  };
}
