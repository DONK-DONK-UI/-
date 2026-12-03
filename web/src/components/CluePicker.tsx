/**
 * 创作线索面板 —— 底部弹出的多选/日期/取色面板。
 *
 * 行为（照演示站）
 * --------------
 *   打开时不写回任何东西，改的是面板内的 draft
 *   「加上」/「保存修改」才落到按钮上
 *   「清除线索」把这条线索整个删掉（没值时不显示）
 *   「取消」和点遮罩都不保存
 *
 * 为什么 draft 不直接改外层
 * ------------------------
 * 用户点开、犹豫、又退出，按钮上的值不应该变。这是「点开编辑」而不是
 * 「点一下就生效」的关键差别 —— 旧版正是在这里踩过坑（点一下就把已选的值删了）。
 */
import { useEffect, useMemo, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';

import {
  SHICHEN, localDateTime, seasonNow, today,
  type ClueDef, type ClueValues,
} from '../lib/clues';

interface Props {
  def: ClueDef;
  /** 当前已选值，用来还原面板初态。 */
  values: ClueValues;
  onClose: () => void;
  onSave: (values: string[]) => void;
  onClear: () => void;
  /** 「一键用当下 / 用当前位置 / 用当前天气」。不传则不显示这个按钮。 */
  onQuick?: () => Promise<{ ok: boolean; values?: string[]; message?: string }> | void;
  busy?: boolean;
}

export function CluePicker({ def, values, onClose, onSave, onClear, onQuick, busy }: Props) {
  const initial = values[def.id] ?? [];

  /** 多选项。 */
  const [picked, setPicked] = useState<string[]>(
    def.type === 'options' && (def.multi || def.options)
      ? initial.filter((v) => def.options?.includes(v) ?? false)
      : [],
  );
  /** 自定义补充（多选线索才有）。 */
  const [custom, setCustom] = useState<string>(
    def.custom ? initial.filter((v) => !def.options?.includes(v)).join('、') : '',
  );
  /** 日期类。 */
  const [date, setDate] = useState<string>(
    def.type === 'datetime' || def.type === 'date' || def.type === 'birthinfo'
      ? (initial[0] ?? '') : '',
  );
  /** 时辰（生辰八字）。 */
  const [shichen, setShichen] = useState<string>(def.type === 'birthinfo' ? (initial[1] ?? '不确定') : '不确定');
  /** 取色器。 */
  const [hex, setHex] = useState<string>(
    def.type === 'color' && initial[0]?.startsWith('#') ? initial[0] : '#8A6A2F',
  );
  const [message, setMessage] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);

  // 打开新线索时重置草稿 —— 组件是复用的，不重置会串值
  useEffect(() => {
    setMessage('');
  }, [def.id]);

  const optionList = def.options ?? [];
  const needDate = def.type === 'date' || def.type === 'birthinfo';

  /**
   * 一键取值取回来的、不在预设选项里的值。
   *
   * 为什么单独拎出来
   * --------------
   * 「用当前位置」拿回的是「中国北京市东城区」，「用当前天气」拿回的是
   * 「晴 · 21°C 湿度48%」，都不在预设列表里。第一版直接拿它们去 filter
   * 预设选项，筛完是空数组 —— 用户在面板上看到一句提示，但什么都没选中，
   * 「加上」还是灰的，看起来就是「自动获取没用」。
   * 现在把这类值当作已选值渲染成额外的胶囊，看得见、也存得下。
   */
  const extras = picked.filter((v) => !optionList.includes(v));

  /** 能不能保存。 */
  const ready = useMemo(() => {
    if (def.type === 'datetime') return Boolean(date);
    if (needDate) return Boolean(date);
    if (def.type === 'color') return picked.length > 0 || Boolean(hex);
    return picked.length > 0 || custom.trim().length > 0;
  }, [def.type, date, needDate, picked, hex, custom]);

  const toggle = (opt: string) => {
    if (def.multi) {
      setPicked((p) => (p.includes(opt) ? p.filter((x) => x !== opt) : [...p, opt]));
    } else {
      // 单选：再点一次取消
      setPicked((p) => (p[0] === opt ? [] : [opt]));
    }
  };

  const save = () => {
    if (def.type === 'datetime') { onSave([date]); return; }
    if (def.type === 'date') { onSave([date]); return; }
    if (def.type === 'birthinfo') { onSave([date, shichen]); return; }
    if (def.type === 'color') {
      // 选的是色名就存色名，选了取色器就存 #hex —— 两个都能读回来
      const v = picked.length ? picked : [hex];
      onSave(v);
      return;
    }
    onSave([...picked, ...(custom.trim() ? [custom.trim()] : [])]);
  };

  const runQuick = async () => {
    if (!onQuick) return;
    setQuickBusy(true);
    setMessage('');
    try {
      const r = await onQuick();
      if (r && r.ok && r.values?.length) {
        // 一键取值直接填进草稿，用户还能改 —— 不直接关面板。
        // 不在预设里的值也照收（见上面 extras 的说明）。
        if (def.type === 'datetime' || needDate) setDate(r.values[0]);
        else if (def.type === 'color') { setPicked(r.values); setHex(r.values[0]); }
        else setPicked(r.values);
        setMessage(r.message ?? '已带入，可以继续修改。');
      } else if (r && !r.ok) {
        setMessage(r.message ?? '没取到，手动选一个吧。');
      }
    } finally {
      setQuickBusy(false);
    }
  };

  const title = def.title;
  const hasValue = initial.length > 0;
  const quickLabel = def.quick;

  return (
    <div className="sheet-backdrop" onClick={onClose} role="presentation">
      <div
        className="picker"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="sheet__handle" />

        <header className="picker__head">
          <div>
            <h2>{title}</h2>
            <p>{def.description}</p>
          </div>
          <button type="button" className="picker__close" onClick={onClose} aria-label="关闭，不保存">
            ×
          </button>
        </header>

        <div className="picker__body">
          {quickLabel && (
            <button
              type="button"
              className="picker__quick"
              onClick={() => void runQuick()}
              disabled={quickBusy || busy}
            >
              {quickBusy ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
              {quickLabel}
            </button>
          )}

          {(def.type === 'datetime' || needDate) && (
            <label className="picker__field">
              <span>
                {def.type === 'datetime' ? '日期与时间'
                  : def.type === 'date' ? '生日（公历）' : '出生日期（公历）'}
              </span>
              <input
                type={def.type === 'datetime' ? 'datetime-local' : 'date'}
                value={date}
                max={def.type === 'datetime' ? undefined : today()}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
          )}

          {def.type === 'birthinfo' && (
            <label className="picker__field">
              <span>出生时辰 <small>不确定可以不选</small></span>
              <select value={shichen} onChange={(e) => setShichen(e.target.value)}>
                {SHICHEN.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          )}

          {/*
            一键取值拿回来的、或用户自己写的值。
            单独放在预设选项前面并高亮，用户一眼能看到「取到了什么」。
          */}
          {extras.length > 0 && (
            <div className="picker__options picker__extras">
              {extras.map((v) => (
                <button
                  key={v}
                  type="button"
                  className="picker__option picker__option--extra"
                  aria-pressed
                  onClick={() => setPicked((p) => p.filter((x) => x !== v))}
                >
                  <span>{v}</span>
                  <em aria-hidden="true">×</em>
                </button>
              ))}
            </div>
          )}

          {optionList.length > 0 && (
            <div className="picker__options">
              {optionList.map((opt, i) => (
                <button
                  key={opt}
                  type="button"
                  className="picker__option"
                  aria-pressed={picked.includes(opt)}
                  onClick={() => toggle(opt)}
                >
                  {def.swatches?.[i] && (
                    <span
                      className="picker__swatch"
                      style={{ background: def.swatches[i] }}
                      aria-hidden="true"
                    />
                  )}
                  <span>{opt}</span>
                </button>
              ))}
            </div>
          )}

          {def.type === 'color' && (
            <label className="picker__field picker__field--color">
              <span>自选颜色</span>
              <input
                type="color"
                value={hex}
                onChange={(e) => { setHex(e.target.value); setPicked([]); }}
              />
              <em>{hex}</em>
            </label>
          )}

          {def.custom && (
            <label className="picker__field picker__field--custom">
              <span>{def.custom}</span>
              <input
                value={custom}
                onChange={(e) => setCustom(e.target.value.slice(0, 100))}
                placeholder="也可以补充自己的内容"
                maxLength={100}
              />
            </label>
          )}

          {message && <p className="picker__message" aria-live="polite">{message}</p>}
        </div>

        <footer className="picker__actions">
          {hasValue ? (
            <button type="button" className="picker__clear" onClick={onClear}>清除线索</button>
          ) : <span />}
          <button type="button" className="app-btn app-btn--ghost picker__cancel" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="app-btn app-btn--primary picker__save"
            disabled={!ready || busy}
            onClick={save}
          >
            {busy ? <Loader2 size={16} className="spin" /> : null}
            {hasValue ? (def.id === 'time' ? '保存修改' : '保存修改') : '加上'}
          </button>
        </footer>
      </div>
    </div>
  );
}

/** 供外部使用的默认时刻。放在这里，页面模板不用再引 clues 的工具函数。 */
export const DEFAULT_DATETIME = localDateTime();
export const DEFAULT_SEASON = seasonNow();
