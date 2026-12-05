/**
 * 登录 / 注册页。
 *
 * 注册改成邮箱制：邮箱 + 验证码 + 密码。
 * 验证码是必须的 —— 保证邮箱真实可用，也防止拿别人的邮箱注册。
 *
 * 登录仍兼容老的用户名账号（linan / AChen 是用户名注册的），
 * 所以输入框的标签写「邮箱」但后端会先按邮箱找、找不到再按用户名找。
 *
 * 手机端优先：大输入框（16px 防 iOS 放大）、大按钮、错误就近显示。
 */
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Loader2, Lock, Mail, User } from 'lucide-react';

import { useAuth } from '../lib/auth';
import { Logo } from '../components/Logo';
import { DEFAULT_MESH } from '../lib/scent-aura';
import { clearAuthDraftHandoff } from '../lib/shared-device';

export function AuthPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // 只允许内部已知目标，避免通过 URL 参数制造开放重定向。
  // 只允许回到站内这几类页面（共同创作邀请链接需要登录后回到原处），防止开放重定向。
  const rawReturn = params.get('returnTo') ?? '';
  const returnTo = /^\/app\/(make|quiz|shared(\/[A-Za-z0-9_-]{1,64})?|join\/[A-Za-z0-9_-]{1,64})$/.test(rawReturn)
    ? rawReturn : '/app/me';
  const { config, register, login, sendRegisterCode, user } = useAuth();

  const [mode, setMode] = useState<'login' | 'register'>(
    params.get('mode') === 'register' ? 'register' : 'login',
  );
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // 重发倒计时，避免连点烧邮件配额
  useEffect(() => {
    if (countdown <= 0) return;
    const t = window.setTimeout(() => setCountdown((n) => n - 1), 1000);
    return () => window.clearTimeout(t);
  }, [countdown]);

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

  const emailReady = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  /** 邮件服务不可用时不让走注册，避免用户填完才发现发不出码。 */
  const mailOff = config ? config.mailAvailable === false : false;
  const dailyLimit = config?.dailyRegisterLimit ?? 5;
  const remainingQuota = config?.remainingRegisterQuota ?? dailyLimit;
  const quotaFull = remainingQuota <= 0;

  const doSendCode = async () => {
    setBusy(true); setError('');
    try {
      await sendRegisterCode(email.trim());
      setSent(true);
      setCountdown(60);
    } catch (err) {
      setError(err instanceof Error ? err.message : '验证码发送失败');
    } finally { setBusy(false); }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (mode === 'register') {
        await register(
          email.trim(), password, confirmation, code.trim(),
          username.trim() || undefined,
        );
      } else {
        await login(email.trim(), password);
      }
      navigate(returnTo, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败，请重试');
      setBusy(false);
    }
  };

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError('');
    setConfirmation('');
    setCode('');
    setSent(false);
    setCountdown(0);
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
      {/* 顶部返回退路：解决未登录用户点进「我的」后被困在登录页的痛点 */}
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
              <p>{mode === 'register' ? '开启你的个人气味档案' : '欢迎回到你的气味档案馆'}</p>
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
                    : `今日剩余体验名额：${remainingQuota} / ${dailyLimit}`}
                </span>
              </div>
            )}
            {/* 老账号可用用户名登录；邮箱格式仅约束注册。 */}
            <label className="app-field">
              <span><Mail size={13} /> {mode === 'register' ? '邮箱' : '邮箱或用户名'}</span>
              <input
                type={mode === 'register' ? 'email' : 'text'}
                value={email}
                onChange={(e) => { setEmail(e.target.value); if (mode === 'register') { setSent(false); setCode(''); } }}
                placeholder={mode === 'login' ? '邮箱或原有用户名' : config?.emailDomains?.length
                  ? `支持 ${config.emailDomains.join(' / ')}`
                  : 'yourname@qq.com'}
                autoComplete={mode === 'register' ? 'email' : 'username'}
                autoCapitalize="none"
                autoCorrect="off"
                inputMode={mode === 'register' ? 'email' : 'text'}
                maxLength={120}
                required
              />
            </label>

            {/* 注册流程：验证码 */}
            {mode === 'register' && (
              <div className="auth-code">
                <label className="app-field">
                  <span>验证码</span>
                  <input
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6 位数字"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                  />
                </label>
                <button
                  type="button"
                  className="auth-code__btn"
                  disabled={busy || !emailReady || countdown > 0 || mailOff || quotaFull}
                  onClick={() => void doSendCode()}
                >
                  {countdown > 0 ? `${countdown}s` : sent ? '重发' : '获取验证码'}
                </button>
              </div>
            )}

            {mode === 'register' && sent && (
              <p className="app-hint" style={{ marginTop: -4 }}>
                验证码已发到 {email.trim()}，10 分钟内有效。
              </p>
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
              <label className="app-field">
                <span><Lock size={13} /> 确认密码</span>
                <input
                  type="password"
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                  placeholder="再输入一次"
                  autoComplete="new-password"
                  maxLength={64}
                  required
                />
              </label>
            )}

            {/* 昵称可选 —— 不填就从邮箱前缀取 */}
            {mode === 'register' && (
              <label className="app-field">
                <span><User size={13} /> 昵称 <em className="auth-optional">可选</em></span>
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="不填就用邮箱名"
                  autoComplete="nickname"
                  autoCapitalize="none"
                  autoCorrect="off"
                  maxLength={20}
                />
              </label>
            )}

            {mailOff && mode === 'register' && (
              <p className="auth-note">
                邮件服务暂时不可用，注册稍后再试。已有账号可以直接登录。
              </p>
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
                  ? (quotaFull ? '今日名额已满' : '注册')
                  : '登录'}
              {!busy && !(mode === 'register' && quotaFull) && <ArrowRight size={16} />}
            </button>
          </form>

          <p className="auth-foot">
            {mode === 'register'
              ? '注册即表示同意我们保存你的邮箱，仅用于账号登录与订单通知。'
              : '还没有账号？点上面的「注册」。'}
          </p>
        </div>
      </div>
    </div>
    </>
  );
}
