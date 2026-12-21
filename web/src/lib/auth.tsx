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
  phone?: string | null;
  email: string | null;
  avatar: string | null;
  birthday?: string | null;
  address: { receiver?: string; phone?: string; detail?: string } | null;
  balanceCents: number;
  balance: string;
  createdAt: string;
}

export interface AuthConfig {
  registerMode?: string;
  phoneRequired?: boolean;
  maxAccountsPerPhone?: number;
  emailDomains: string[];
  usernameRule: string;
  passwordRule: string;
  /** 昵称可选（不填自动生成）。 */
  nicknameOptional?: boolean;
  emailRequired?: boolean;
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
  refreshConfig: () => Promise<void>;
  /** 注册：11 位手机号 + 4 位图形验证码 + 密码，中文昵称可选。 */
  register: (
    phone: string,
    password: string,
    confirmation: string,
    captchaId: string,
    captchaCode: string,
    username?: string,
  ) => Promise<void>;
  /** 登录：手机号 / 邮箱 / 昵称 + 密码。 */
  login: (account: string, password: string) => Promise<void>;
  /** 兼容旧调用的发码函数。 */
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

  const refreshConfig = useCallback(async () => {
    try {
      const r = await fetch('/api/auth/config', { cache: 'no-store' });
      const d = await r.json();
      setConfig(d as AuthConfig);
    } catch {
      setConfig(null);
    }
  }, []);

  useEffect(() => {
    void refresh();
    void refreshConfig();
  }, [refresh, refreshConfig]);

  /**
   * 注册：11 位手机号 + 4 位图形验证码 + 密码（中文昵称可选）。
   */
  const register = useCallback(async (
    phone: string,
    password: string,
    confirmation: string,
    captchaId: string,
    captchaCode: string,
    username?: string,
  ) => {
    const data = await post('/api/auth/register', {
      phone,
      password,
      passwordConfirmation: confirmation,
      captchaId,
      captchaCode,
      ...(username ? { username } : {}),
    });
    setUserState(data.user as UserProfile);
    void refreshConfig();
  }, [refreshConfig]);

  /** 登录：手机号 / 邮箱 / 昵称 + 密码。 */
  const login = useCallback(async (account: string, password: string) => {
    const data = await post('/api/auth/login', { account, email: account, password });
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
      user, config, loading, refresh, refreshConfig, register, login, sendRegisterCode, logout,
      setUser: setUserState,
    }),
    [user, config, loading, refresh, refreshConfig, register, login, sendRegisterCode, logout],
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
