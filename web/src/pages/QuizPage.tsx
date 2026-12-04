/**
 * 15 题嗅觉问卷 → 嗅觉 DNA → 带着结果去调香。
 *
 * 问卷在本地完成、不扣费、不需要登录；结果只是「你直接告诉我们的偏好」，
 * 带回调香页后与文字/照片一起走同一条真实调香链路（一步完成下单，不额外加步骤）。
 */
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react';

import { AppShell } from '../components/AppShell';
import { FeelingRadar, GroupBands, SsSection } from '../components/v2/ScentReport';
import { QUIZ, scoreQuiz, type QuizAnswers } from '../lib/olfactory-quiz';

const KEY = 'sunshine-quiz-v1';

function loadAnswers(): QuizAnswers {
  try { return JSON.parse(sessionStorage.getItem(KEY) || '{}') as QuizAnswers; } catch { return {}; }
}

export function QuizPage() {
  const navigate = useNavigate();
  const [answers, setAnswers] = useState<QuizAnswers>(loadAnswers);
  const firstOpen = QUIZ.findIndex((q) => answers[q.id] === undefined);
  const [step, setStep] = useState(firstOpen < 0 ? QUIZ.length : firstOpen);
  const done = step >= QUIZ.length;
  const result = useMemo(() => scoreQuiz(answers), [answers]);

  const save = (next: QuizAnswers) => {
    setAnswers(next);
    try { sessionStorage.setItem(KEY, JSON.stringify(next)); } catch { /* 私密模式 */ }
  };

  const pick = (i: number) => {
    const q = QUIZ[step];
    save({ ...answers, [q.id]: i });
    window.setTimeout(() => setStep((s) => Math.min(QUIZ.length, s + 1)), 160);
  };

  const restart = () => { save({}); setStep(0); };

  if (done) {
    return (
      <AppShell title="嗅觉 DNA" back>
        <SsSection no="01" en="OLFACTORY DNA" title="你的嗅觉 DNA">
          <div className="ss-dna">
            <FeelingRadar feeling={result.explicit} label="嗅觉偏好的六组强度" />
            <p className="ss-dna__name">{result.name}</p>
            <p className="ss-dna__line">{result.line}</p>
          </div>
          <ul className="ss-dna-list">
            {result.likes.length > 0 && <li><b>想放大</b><span>{result.likes.join('、')}</span></li>}
            {result.avoids.length > 0 && <li><b>想避开</b><span>{result.avoids.join('、')}</span></li>}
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
          <button
            type="button"
            className="app-btn app-btn--primary app-btn--block"
            style={{ marginTop: 12 }}
            onClick={() => navigate('/app/make', {
              state: { quizResult: { explicit: result.explicit, name: result.name, summary: result.summary } },
            })}
          >
            带着嗅觉 DNA 去调香 <ArrowRight size={16} />
          </button>
          <button type="button" className="app-btn app-btn--ghost app-btn--block" style={{ marginTop: 8 }} onClick={restart}>
            <RotateCcw size={14} /> 重新做一遍
          </button>
        </div>
      </AppShell>
    );
  }

  const q = QUIZ[step];
  return (
    <AppShell title="嗅觉问卷" back>
      <div className="ss-quiz">
        <div className="ss-quiz__progress" aria-label={`第 ${step + 1} 题，共 ${QUIZ.length} 题`}>
          <span>{String(step + 1).padStart(2, '0')} / {QUIZ.length}</span>
          <span className="ss-quiz__bar"><i style={{ width: `${((step) / QUIZ.length) * 100}%` }} /></span>
        </div>
        <h1 className="ss-quiz__q">{q.title}</h1>
        <p className="ss-quiz__hint">{q.hint ?? '凭第一感觉选，没有对错。'}</p>
        <div className="ss-quiz__opts" role="radiogroup" aria-label={q.title}>
          {q.options.map((o, i) => (
            <button
              key={o.label}
              type="button"
              role="radio"
              aria-checked={answers[q.id] === i}
              className={`ss-quiz__opt ${answers[q.id] === i ? 'is-on' : ''}`}
              onClick={() => pick(i)}
            >
              <i>{'ABCD'[i]}</i>{o.label}
            </button>
          ))}
        </div>
        <div className="ss-quiz__nav">
          <button
            type="button"
            className="app-btn app-btn--ghost"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            <ArrowLeft size={15} /> 上一题
          </button>
          {answers[q.id] !== undefined && (
            <button type="button" className="app-btn app-btn--ghost" onClick={() => setStep((s) => s + 1)}>
              下一题 <ArrowRight size={15} />
            </button>
          )}
        </div>
      </div>
    </AppShell>
  );
}
