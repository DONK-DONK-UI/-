/**
 * 登录 / 注册页（V1.1 极简手机号 + 4 位图形验证码版）。
 *
 * - 注册：11 位大陆手机号 + 4 位图形验证码 + 密码 + 可选中文昵称；
 *   彻底省去邮箱收码阻力，同时保留「同一手机号最多 2 个账号」与「全站每日 5 个名额」双重防刷。
 * - 登录：手机号 / 邮箱 / 昵称 + 密码，100% 兼容历史邮箱/用户名老账号。
 * - 错误保留：提交报错时绝不清空已填手机号、昵称与密码，仅清空并刷新图形验证码。
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Loader2, Lock, RefreshCw, ShieldCheck, Smartphone, User } from 'lucide-react';

import { useAuth } from '../lib/auth';
import { Logo } from '../components/Logo';
import { DEFAULT_MESH } from '../lib/scent-aura';
import { clearAuthDraftHandoff } from '../lib/shared-device';

export function AuthPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // 只允许回到站内已知目标，防止开放重定向。
  const rawReturn = params.get('returnTo') ?? '';
  const returnTo = /^\/app\/(make|quiz|survey|shared(\/[A-Za-z0-9_-]{1,64})?|join\/[A-Za-z0-9_-]{1,64})$/.test(rawReturn)
    ? rawReturn : '/app/me';
  const { config, register, login, refreshConfig, user } = useAuth();

  const [mode, setMode] = useState<'login' | 'register'>(
    params.get('mode') === 'register' ? 'register' : 'login',
  );
  const [account, setAccount] = useState('');
  const [phone, setPhone] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [captchaId, setCaptchaId] = useState('');
  const [captchaSvg, setCaptchaSvg] = useState('');
  const [captchaCode, setCaptchaCode] = useState('');
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadCaptcha = useCallback(async () => {
    setCaptchaLoading(true);
    try {
      const res = await fetch('/api/auth/captcha', { cache: 'no-store' });
      const data = await res.json();
      if (data?.captchaId && data?.svg) {
        setCaptchaId(String(data.captchaId));
        setCaptchaSvg(String(data.svg));
      }
    } catch {
      // 忽略偶发加载失败，用户可点击重刷
    } finally {
      setCaptchaLoading(false);
    }
  }, []);

  useEffect(() => {
    if (mode === 'register') {
      void loadCaptcha();
      void refreshConfig();
    }
  }, [mode, loadCaptcha, refreshConfig]);

  // 挂载时应用全站暖宣纸氛围底
  useEffect(() => {
    document.body.classList.add('sf-light');
    return () => document.body.classList.remove('sf-light');
  }, []);

  // 登录完成后返回原创作；不在 render 阶段调用 navigate。
  useEffect(() => {
    if (user) navigate(returnTo, { replace: true });
  }, [user, navigate, returnTo]);
  if (user) return null;

  const dailyLimit = config?.dailyRegisterLimit ?? 5;
  const remainingQuota = config?.remainingRegisterQuota ?? dailyLimit;
  const quotaFull = remainingQuota <= 0;
  const maxPerPhone = config?.maxAccountsPerPhone ?? 2;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (mode === 'register') {
        const cleanedPhone = phone.replace(/\D/g, '').trim();
        if (!/^1[3-9]\d{9}$/.test(cleanedPhone)) {
          setError('请输入正确的 11 位中国大陆手机号');
          setBusy(false);
          return;
        }
        if (password.length < 6) {
          setError('密码太短，至少 6 位');
          setBusy(false);
          return;
        }
        if (password !== confirmation) {
          setError('两次密码不一样，请核对');
          setBusy(false);
          return;
        }
        if (!captchaId || captchaCode.trim().length < 4) {
          setError('请输入 4 位图形验证码');
          setBusy(false);
          return;
        }
        await register(
          cleanedPhone,
          password,
          confirmation,
          captchaId,
          captchaCode.trim(),
          username.trim() || undefined,
        );
      } else {
        await login(account.trim(), password);
      }
      navigate(returnTo, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败，请重试');
      // 报错时保留手机号、昵称与密码，仅清空并刷新图形验证码
      if (mode === 'register') {
        setCaptchaCode('');
        void loadCaptcha();
        void refreshConfig();
      }
      setBusy(false);
    }
  };

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError('');
    setConfirmation('');
    setCaptchaCode('');
  };

  return (
    <>
      <div
        className="ambient-mesh"
        style={{ backgroundColor: DEFAULT_MESH.base }}
        aria-hidden="true"
      >
        <span className="ambient-mesh__orb ambient-mesh__orb--1" style={{ background: DEFAULT_MESH.orb1 }} />
        <span className="ambient-mesh__orb ambient-mesh__orb--2" style={{ background: DEFAULT_MESH.orb2 }} />
        <span className="ambient-mesh__orb ambient-mesh__orb--3" style={{ background: DEFAULT_MESH.orb3 }} />
      </div>
      <div className="auth-page auth-shell-v5">
        <header className="auth-topbar-v5">
          <button
            type="button"
            className="auth-back-v5"
            onClick={() => {
              clearAuthDraftHandoff();
              navigate('/app/make');
            }}
          >
            <ArrowLeft size={16} />
            <span>返回调香</span>
          </button>
        </header>

        <div className="auth-card-v5">
          {/* 顶部深林绿暖金品牌头图条 */}
          <div className="auth-card-v5__banner">
            <span className="auth-card-v5__glow" aria-hidden="true" />
            <svg className="auth-card-v5__ornament" viewBox="0 0 180 120" fill="none" aria-hidden="true">
              <circle cx="136" cy="54" r="42" stroke="#E6C783" strokeWidth="0.9" strokeDasharray="3 5" opacity="0.38" />
              <path d="M136 22C136 22 122 44 122 57C122 64.7 128.3 71 136 71C143.7 71 150 64.7 150 57C150 44 136 22 136 22Z" stroke="#E6C783" strokeWidth="1" opacity="0.5" />
            </svg>
            <div className="auth-card-v5__brand">
              <span className="auth-card-v5__logo">
                <Logo size={30} tone="white" />
              </span>
              <div>
                <span className="auth-card-v5__en">SUNSHINE PERFUMER</span>
                <h1>阳光调香师</h1>
                <p>{mode === 'register' ? '10 秒开启你的个人气味档案' : '欢迎回到你的气味档案馆'}</p>
              </div>
            </div>
          </div>

          <div className="auth-card-v5__body">
            <div className="auth-switch auth-switch--v5" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                className={mode === 'login' ? 'is-active' : ''}
                onClick={() => switchMode('login')}
              >
                登录
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                className={mode === 'register' ? 'is-active' : ''}
                onClick={() => switchMode('register')}
              >
                注册
              </button>
            </div>

            <form className="auth-form auth-form--v5" onSubmit={submit}>
              {mode === 'register' && (
                <div className={`auth-quota-badge ${quotaFull ? 'is-full' : ''}`} role="status">
                  <span className="auth-quota-badge__dot" aria-hidden="true" />
                  <span>
                    {quotaFull
                      ? `今日 ${dailyLimit} 个 AI 调香体验名额已满，明日 0 点开放新名额`
                      : `今日剩余体验名额：${remainingQuota} / ${dailyLimit} · 同手机号可建 ${maxPerPhone} 个号`}
                  </span>
                </div>
              )}

              {mode === 'register' ? (
                <>
                  <label className="app-field">
                    <span><Smartphone size={13} /> 手机号</span>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 11))}
                      placeholder="11 位中国大陆手机号"
                      autoComplete="tel"
                      inputMode="numeric"
                      maxLength={11}
                      required
                    />
                  </label>

                  <label className="app-field">
                    <span><User size={13} /> 昵称 <em className="auth-optional">可选 · 支持中文</em></span>
                    <input
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="例如：林间白茶、阿宇（2–20 字，不填自动生成）"
                      autoComplete="nickname"
                      maxLength={20}
                    />
                  </label>
                </>
              ) : (
                <label className="app-field">
                  <span><Smartphone size={13} /> 手机号 / 邮箱 / 昵称</span>
                  <input
                    type="text"
                    value={account}
                    onChange={(e) => setAccount(e.target.value)}
                    placeholder="手机号、原有邮箱或昵称"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    maxLength={120}
                    required
                  />
                </label>
              )}

              <label className="app-field">
                <span><Lock size={13} /> 密码</span>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="至少 6 位"
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  maxLength={64}
                  required
                />
              </label>

              {mode === 'register' && (
                <>
                  <label className="app-field">
                    <span><Lock size={13} /> 确认密码</span>
                    <input
                      type="password"
                      value={confirmation}
                      onChange={(e) => setConfirmation(e.target.value)}
                      placeholder="再输入一次密码"
                      autoComplete="new-password"
                      maxLength={64}
                      required
                    />
                  </label>

                  <div className="auth-code" style={{ alignItems: 'flex-end', gap: 10 }}>
                    <label className="app-field" style={{ flex: 1 }}>
                      <span><ShieldCheck size={13} /> 图形验证码</span>
                      <input
                        value={captchaCode}
                        onChange={(e) => setCaptchaCode(e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase())}
                        placeholder="输入右侧 4 位字符"
                        autoCapitalize="characters"
                        autoCorrect="off"
                        maxLength={4}
                        required
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => void loadCaptcha()}
                      title="点击换一张图形验证码"
                      aria-label="刷新图形验证码"
                      style={{
                        height: 46,
                        minWidth: 130,
                        padding: 0,
                        borderRadius: 12,
                        border: '1px solid rgba(31, 68, 50, 0.16)',
                        background: '#F6F2EA',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        position: 'relative',
                        overflow: 'hidden',
                        cursor: 'pointer',
                      }}
                    >
                      {captchaSvg ? (
                        <span
                          style={{ display: 'inline-flex', lineHeight: 0 }}
                          dangerouslySetInnerHTML={{ __html: captchaSvg }}
                        />
                      ) : (
                        <span style={{ fontSize: 12, color: '#6B665D', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <RefreshCw size={13} className={captchaLoading ? 'spin' : ''} /> 加载中
                        </span>
                      )}
                      <span
                        style={{
                          position: 'absolute',
                          right: 4,
                          bottom: 2,
                          fontSize: 10,
                          color: 'rgba(31, 68, 50, 0.55)',
                          background: 'rgba(246, 242, 234, 0.85)',
                          padding: '0 4px',
                          borderRadius: 4,
                        }}
                      >
                        换一张
                      </span>
                    </button>
                  </div>
                </>
              )}

              {error && <p className="app-error">{error}</p>}

              <button
                type="submit"
                className="app-btn app-btn--primary app-btn--block"
                disabled={busy || (mode === 'register' && quotaFull)}
              >
                {busy ? <Loader2 size={17} className="spin" /> : null}
                {busy
                  ? '请稍候'
                  : mode === 'register'
                    ? (quotaFull ? '今日名额已满' : '立即注册并进入')
                    : '登录'}
                {!busy && !(mode === 'register' && quotaFull) && <ArrowRight size={16} />}
              </button>
            </form>

            <p className="auth-foot">
              {mode === 'register'
                ? '无需邮箱收码，11 位手机号仅用于账号识别与摊位取香核对。'
                : '还没有账号？点上面的「注册」，10 秒完成。'}
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
