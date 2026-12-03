/**
 * 气味凭证页 / Certificate
 *
 * 产品约定：客户看不到配方。
 * 本页只呈现「拥有权凭证」—— 编号、气味画像、结构分布、配方指纹。
 * 原料名与比例不出现在此页面，也不在接口响应里。
 */
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Fingerprint, Lock, ShieldCheck, Sparkles } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { fetchCertificate, type Certificate, type IssuedAsset } from '../lib/engine';

const GROUP_ORDER = ['清透感', '鲜活感', '温度感', '质地感', '花色感', '情绪感'];

function useStoredAsset(id: string | null) {
  return useMemo<IssuedAsset | null>(() => {
    if (!id) return null;
    try {
      const raw = sessionStorage.getItem(`sunshine.asset.${id}`);
      return raw ? (JSON.parse(raw) as IssuedAsset) : null;
    } catch {
      return null;
    }
  }, [id]);
}

export function CertificatePage() {
  const navigate = useNavigate();
  const { certificateId } = useParams();
  const [params] = useSearchParams();
  const stored = useStoredAsset(certificateId ?? null);

  const [cert, setCert] = useState<Certificate | null>(stored?.certificate ?? null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(!stored?.certificate);

  useEffect(() => {
    if (stored?.certificate) return;
    const text = params.get('text') ?? '';
    const id = certificateId ?? '';
    if (!text && !id) {
      setError('缺少凭证信息');
      setLoading(false);
      return;
    }
    let alive = true;
    fetchCertificate({ text, certificateId: id })
      .then((res) => {
        if (!alive) return;
        setCert(res.certificate);
        setLoading(false);
      })
      .catch((err: Error) => {
        if (!alive) return;
        setError(err.message || '凭证暂时无法读取');
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [certificateId, params, stored]);

  if (loading) {
    return (
      <main className="cert-page cert-page--state">
        <div className="cert-loading">
          <Sparkles size={20} />
          <span>正在签发凭证</span>
        </div>
      </main>
    );
  }

  if (error || !cert) {
    return (
      <main className="cert-page cert-page--state">
        <div className="cert-empty">
          <Lock size={26} />
          <h1>凭证没有找到</h1>
          <p>{error || '这份凭证不存在或已失效。'}</p>
          <button type="button" className="atelier-action" onClick={() => navigate('/passive')}>
            重新调香
          </button>
        </div>
      </main>
    );
  }

  const groups = [...cert.feelingProfile].sort(
    (a, b) => GROUP_ORDER.indexOf(a.label) - GROUP_ORDER.indexOf(b.label),
  );
  const issued = cert.issuedAt ? new Date(cert.issuedAt) : null;

  return (
    <main className="cert-page">
      <header className="cert-nav">
        <button type="button" className="atelier-back" onClick={() => navigate('/passive')}>
          <ArrowLeft size={16} /> 再调一支
        </button>
        <span>SCENT CERTIFICATE / 气味凭证</span>
      </header>

      <section className="cert-hero">
        <span className="atelier-eyebrow">
          <i /> 已签发
        </span>
        <h1>{cert.displayCode}</h1>
        <p className="cert-hero__lede">
          这是一支属于你的气味。它由 {cert.materialCount} 种原料构成，
          配方内容已密封存档，仅以本凭证证明其存在与归属。
        </p>
      </section>

      {/* 凭证本体：编号、指纹、密封状态、签发信息集中在一处 */}
      <section className="cert-card">
        <div className="cert-card__head">
          <span className="cert-card__seal" aria-hidden="true">
            <span className="cert-card__seal-ring" />
            <Fingerprint size={19} />
          </span>
          <div>
            <span className="cert-card__tag">
              <Lock size={12} /> SEALED
            </span>
            <h2>配方已密封</h2>
          </div>
        </div>
        <p className="cert-card__note">{cert.disclosure.statement}</p>
        <dl className="cert-card__meta">
          <div>
            <dt>凭证编号</dt>
            <dd className="font-mono">{cert.certificateId}</dd>
          </div>
          <div>
            <dt>配方指纹</dt>
            <dd className="font-mono">{cert.formulaFingerprint}</dd>
          </div>
          <div>
            <dt>签发时间</dt>
            <dd>{issued ? issued.toLocaleString('zh-CN') : '—'}</dd>
          </div>
          <div>
            <dt>来源</dt>
            <dd>{cert.inputType === 'IMAGE' ? '图像转译' : '文字描述'}</dd>
          </div>
        </dl>
      </section>

      {cert.inputText ? (
        <section className="cert-source">
          <span>本次线索</span>
          <p>{cert.inputText}</p>
        </section>
      ) : null}

      <section className="cert-section">
        <div className="cert-section__head">
          <span>01</span>
          <div>
            <small>FEELING PROFILE</small>
            <h2>气味画像</h2>
          </div>
        </div>
        <div className="cert-profile">
          {groups.map((g) => (
            <article key={g.label} className="cert-profile__group">
              <h3>{g.label}</h3>
              <span className="cert-profile__meter" aria-hidden="true">
                <i style={{ width: `${Math.max(6, Math.round(g.intensity * 100))}%` }} />
              </span>
              {g.high.length ? (
                <p className="cert-profile__high">
                  {g.high.map((h) => (
                    <em key={h}>{h}</em>
                  ))}
                </p>
              ) : (
                <p className="cert-profile__none">未突出</p>
              )}
              {g.low.length ? (
                <p className="cert-profile__low">克制 {g.low.join(' · ')}</p>
              ) : null}
            </article>
          ))}
        </div>
      </section>

      <section className="cert-section">
        <div className="cert-section__head">
          <span>02</span>
          <div>
            <small>COMPOSITION</small>
            <h2>配方结构</h2>
          </div>
        </div>
        {/* 结构用单条横向分布，与上方形画像卡区分开 */}
        <div className="cert-strip">
          {Object.entries(cert.structureSummary).map(([role, count], i, arr) => (
            <div
              key={role}
              className="cert-strip__seg"
              style={{ flexGrow: Math.max(1, count) }}
              data-last={i === arr.length - 1 ? 'true' : undefined}
            >
              <strong>{count}</strong>
              <span>{ROLE_CN[role] ?? role}</span>
            </div>
          ))}
        </div>
        {cert.dimensionCoverage?.coverage_ratio !== undefined ? (
          <div className="cert-coverage">
            <div className="cert-coverage__bar">
              <i style={{ width: `${Math.round((cert.dimensionCoverage.coverage_ratio ?? 0) * 100)}%` }} />
            </div>
            <p>
              覆盖目标气味维度
              <b>{Math.round((cert.dimensionCoverage.coverage_ratio ?? 0) * 100)}%</b>
              {cert.dimensionCoverage.target_count
                ? `（${cert.dimensionCoverage.covered_count}/${cert.dimensionCoverage.target_count} 维）`
                : ''}
            </p>
          </div>
        ) : null}
      </section>

      <section className="cert-actions">
        <div>
          <span>想把它留给自己？</span>
          <p>凭此编号可申请纸质凭证与实物样品。</p>
        </div>
        <button
          type="button"
          className="atelier-action"
          onClick={() => navigate(`/pay?certificate_id=${encodeURIComponent(cert.certificateId)}`)}
        >
          收藏这份气味 <ArrowRight size={17} />
        </button>
      </section>

      <footer className="cert-footer">
        <span>
          <ShieldCheck size={13} /> 研究级凭证 · 未经实物与安全验证
        </span>
        <span>{cert.architectureRef}</span>
      </footer>
    </main>
  );
}

const ROLE_CN: Record<string, string> = {
  CORE: '主香',
  SUPPORT: '辅香',
  BRIDGE: '衔接',
  MODIFIER: '修饰',
  BASE_SUPPORT: '定香',
  TRACE_EFFECT: '点缀',
};
