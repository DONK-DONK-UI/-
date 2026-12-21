/**
 * 15 题用户调查问卷 → 嗅觉 DNA → 带着结果去调香。
 *
 * 问卷在本地完成、不扣费、不需要登录；结果只是「你直接告诉我们的偏好」，
 * 带回调香页后与文字/照片一起走同一条调香链路（一步完成下单，不额外加步骤）。
 *
 * 每题都有第五个选项「自定义」：用自己的话回答。原文写进摘要交给模型，
 * 同时按本地词典折算成方向投票，题目下面即时显示读到了什么。
 * 答完最后一题会播放过场，再揭晓嗅觉 DNA。
 */
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, PenLine, RotateCcw } from 'lucide-react';

import { AppShell } from '../components/AppShell';
import { FeelingRadar, GroupBands, SsSection } from '../components/v2/ScentReport';
import { Generating, QUIZ_STEPS } from '../components/v2/Generating';
import { DIM_CN, type Dimension } from '../lib/dimensions';
import { QUIZ, customVotes, scoreQuiz, type QuizAnswers } from '../lib/olfactory-quiz';

const KEY = 'sunshine-quiz-v1';

function loadAnswers(): QuizAnswers {
  try { return JSON.parse(sessionStorage.getItem(KEY) || '{}') as QuizAnswers; } catch { return {}; }
}

export function QuizPage() {
  const navigate = useNavigate();
  const [answers, setAnswers] = useState<QuizAnswers>(loadAnswers);
  const firstOpen = QUIZ.findIndex((q) => answers[q.id] === undefined);
  const [step, setStep] = useState(firstOpen < 0 ? QUIZ.length : firstOpen);
  const [revealing, setRevealing] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const done = step >= QUIZ.length;
  const result = useMemo(() => scoreQuiz(answers), [answers]);

  const save = (next: QuizAnswers) => {
    setAnswers(next);
    try { sessionStorage.setItem(KEY, JSON.stringify(next)); } catch { /* 私密模式 */ }
  };

  const goTo = (n: number) => {
    const q = QUIZ[n];
    const a = q ? answers[q.id] : undefined;
    setCustomOpen(typeof a === 'string');
    setDraft(typeof a === 'string' ? a : '');
    setStep(n);
  };

  const advance = () => {
    if (step + 1 >= QUIZ.length) setRevealing(true);
    window.setTimeout(() => goTo(Math.min(QUIZ.length, step + 1)), 160);
  };

  const pick = (i: number) => {
    const q = QUIZ[step];
    save({ ...answers, [q.id]: i });
    advance();
  };

  const confirmCustom = () => {
    const q = QUIZ[step];
    if (!draft.trim()) return;
    save({ ...answers, [q.id]: draft.trim().slice(0, 60) });
    advance();
  };

  const restart = () => { save({}); goTo(0); };

  if (done) {
    const toMake = () => navigate('/app/make', {
      state: { quizResult: { explicit: result.explicit, name: result.name, summary: result.summary } },
    });
    return (
      <AppShell title="嗅觉 DNA" back>
        {revealing && (
          <Generating
            steps={QUIZ_STEPS}
            title="正在生成你的嗅觉 DNA"
            eyebrow="15 CHOICES → 24 DIMENSIONS → OLFACTORY DNA"
            words={[...result.likes.slice(0, 4), ...result.customs.map((c) => c.text.slice(0, 6)).slice(0, 2)]}
            minMs={3600}
            onDone={() => setRevealing(false)}
            foot="偏好方向，不是性格或心理判断"
          />
        )}
        {!revealing && (
          <div className="v3-reveal">
            <section className="v3-dna-hero" aria-labelledby="dna-name">
              <span className="v3-dna-hero__en">YOUR OLFACTORY DNA</span>
              <h1 id="dna-name" className="v3-dna-hero__name ss-dna__name">{result.name}</h1>
              <div className="v3-dna-hero__divider" aria-hidden="true">◆</div>
              <p className="v3-dna-hero__line">{result.line}</p>
              <FeelingRadar feeling={result.explicit} label="嗅觉偏好的六组强度" />
            </section>

            <SsSection no="01" en="OLFACTORY DNA" title="你的嗅觉 DNA">
              <ul className="ss-dna-list">
                {result.likes.length > 0 && <li><b>想放大</b><span>{result.likes.join('、')}</span></li>}
                {result.avoids.length > 0 && <li><b>想避开</b><span>{result.avoids.join('、')}</span></li>}
                {result.customs.length > 0 && (
                  <li><b>你的原话</b><span className="is-custom">{result.customs.map((c) => `「${c.text}」`).join(' ')}</span></li>
                )}
                <li><b>这是什么</b><span>这是你偏好的气味方向，不是性格或心理判断。</span></li>
              </ul>
            </SsSection>

            <SsSection no="02" en="WHAT WILL BE SENT" title="会带进调香的设定">
              <p className="ss-lead">带金点的方向会以「你直接告诉我们」的身份进入调香，作品里也会这样标注。其余方向仍由你写的内容和照片决定。</p>
              <GroupBands feeling={result.explicit} compact origins={Object.fromEntries(Object.keys(result.explicit).map((d) => [d, 'USER_EXPLICIT']))} />
            </SsSection>

            <div className="ss-card">
              <h3>下一步</h3>
              <p>问卷只告诉了我们偏好。再写一两句想留下的场景，或传一张照片，配出来会更像你。</p>
              <button type="button" className="app-btn app-btn--primary app-btn--block" style={{ marginTop: 12 }} onClick={toMake}>
                带着嗅觉 DNA 去调香 <ArrowRight size={16} />
              </button>
              <button type="button" className="app-btn app-btn--ghost app-btn--block" style={{ marginTop: 8 }} onClick={restart}>
                <RotateCcw size={14} /> 重新做一遍
              </button>
            </div>
          </div>
        )}
      </AppShell>
    );
  }

  const q = QUIZ[step];
  const cur = answers[q.id];
  const readDims = draft.trim() ? Object.entries(customVotes(draft)) as Array<[Dimension, number]> : [];
  return (
    <AppShell title="用户调查问卷" back>
      <div className="ss-quiz">
        <div className="ss-quiz__progress" aria-label={`第 ${step + 1} 题，共 ${QUIZ.length} 题`}>
          <span>{String(step + 1).padStart(2, '0')} / {QUIZ.length}</span>
          <span className="ss-quiz__bar"><i style={{ width: `${(step / QUIZ.length) * 100}%` }} /></span>
        </div>
        <h1 key={q.id} className="ss-quiz__q">{q.title}</h1>
        <p className="ss-quiz__hint">{q.hint ?? '凭第一感觉选，没有对错。都不像？就用自己的话说。'}</p>
        <div className="ss-quiz__opts" role="radiogroup" aria-label={q.title}>
          {q.options.map((o, i) => (
            <button
              key={o.label}
              type="button"
              role="radio"
              aria-checked={cur === i}
              className={`ss-quiz__opt ${cur === i ? 'is-on' : ''}`}
              onClick={() => { setCustomOpen(false); pick(i); }}
            >
              <i>{'ABCD'[i]}</i>{o.label}
            </button>
          ))}
          <button
            type="button"
            role="radio"
            aria-checked={typeof cur === 'string' || customOpen}
            className={`ss-quiz__opt ss-quiz__opt--custom ${typeof cur === 'string' || customOpen ? 'is-on' : ''}`}
            onClick={() => setCustomOpen(true)}
          >
            <i>E</i>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><PenLine size={14} aria-hidden="true" /> 自定义：用我自己的话说</span>
          </button>
          {customOpen && (
            <div className="v3-custom">
              <textarea
                autoFocus
                aria-label="自定义答案"
                value={draft}
                maxLength={60}
                placeholder="比如：下过雨的山路，有一点青苔味"
                onChange={(e) => setDraft(e.target.value)}
              />
              <div className="v3-custom__foot">
                <div className="v3-custom__read" aria-live="polite">
                  {readDims.length > 0
                    ? readDims.map(([d, v]) => <span key={d}>{DIM_CN[d]}{v > 0 ? '↑' : '↓'}</span>)
                    : <span>{draft.trim() ? '原话会带进调香，由调香时一起解读' : '最多 60 字'}</span>}
                </div>
                <button type="button" className="app-btn app-btn--primary" disabled={!draft.trim()} onClick={confirmCustom}>
                  就这样 <ArrowRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
        <div className="ss-quiz__nav">
          <button
            type="button"
            className="app-btn app-btn--ghost"
            disabled={step === 0}
            onClick={() => goTo(Math.max(0, step - 1))}
          >
            <ArrowLeft size={15} /> 上一题
          </button>
          {cur !== undefined && (
            <button type="button" className="app-btn app-btn--ghost" onClick={() => { if (step + 1 >= QUIZ.length) setRevealing(true); goTo(step + 1); }}>
              下一题 <ArrowRight size={15} />
            </button>
          )}
        </div>
      </div>
    </AppShell>
  );
}
