/**
 * 主动式调香 —— 单卡「投料式」核心调香台。
 *
 *   1. 自由描述   —— 主输入区（resize-none）
 *   2. 使用场合   —— 单选互斥（点击新项自动替换旧项，再点已选项取消）
 *   3. 环境氛围   —— 分组互斥（空间地点组最多 1 个 + 天气季节组最多 1 个，跨组可共存）
 *
 * 原有 ActiveFields 数据结构与 composeActiveText 提交格式保持 100% 一致。
 */
import { useState } from 'react';
import { Briefcase, ChevronDown, CloudSun, X } from 'lucide-react';

export interface ActiveFields {
  description: string;
  occasion: string;
  background: string;
}

export const EMPTY_ACTIVE: ActiveFields = {
  description: '', occasion: '', background: '',
};

/** 使用场合（单选互斥） */
export const OCCASION_PRESETS = ['通勤', '约会', '独处', '聚会', '睡前', '正式场合', '运动'];

/** 环境氛围 · 空间地点组（组内互斥，最多 1 个） */
export const SPACE_PRESETS = ['办公室', '家里', '户外', '咖啡馆', '旅行'];

/** 环境氛围 · 天气季节组（组内互斥，最多 1 个） */
export const WEATHER_PRESETS = ['雨天', '晴天', '冬天', '夏天'];

/** 兼容导出：全部环境预设词 */
export const BACKGROUND_PRESETS = [...SPACE_PRESETS, ...WEATHER_PRESETS];

const MAX = 500;

function splitTags(raw: string): string[] {
  return raw.split(/[、,，]/).map((s) => s.trim()).filter(Boolean);
}

export function ActiveForm({
  value,
  onChange,
  disabled,
  onOpenSample,
  onTagAction,
  footer,
}: {
  value: ActiveFields;
  onChange: (next: ActiveFields) => void;
  disabled?: boolean;
  onOpenSample?: () => void;
  /** 用户点选某个标签时传入该标签名（驱动 Hero 实时响应该标签）；取消/叉掉/打字时传入 null */
  onTagAction?: (tag: string | null) => void;
  /** 收进卡片底部的提交按钮区（消除底部双重悬浮遮挡） */
  footer?: React.ReactNode;
}) {
  const [openDim, setOpenDim] = useState<'occasion' | 'background' | null>(null);

  const setField = (k: keyof ActiveFields) => (
    e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>,
  ) => {
    onChange({ ...value, [k]: e.target.value.slice(0, MAX) });
    onTagAction?.(null);
  };

  /** 使用场合：严格单选互斥（点新替旧，再点已选项取消） */
  const pickOccasion = (word: string) => {
    const current = splitTags(value.occasion);
    const alreadyOn = current.includes(word);
    const nextVal = alreadyOn ? '' : word;
    onChange({ ...value, occasion: nextVal });
    onTagAction?.(alreadyOn ? null : word);
  };

  /** 环境氛围：分组互斥（同组自动替换旧项，跨组如“雨天 + 咖啡馆”可共存） */
  const pickBackgroundGroup = (group: string[], word: string) => {
    const current = splitTags(value.background);
    const alreadyOn = current.includes(word);
    // 先移除同组所有旧项，保留另一组和自定义项
    const withoutGroup = current.filter((item) => !group.includes(item));
    const nextList = alreadyOn ? withoutGroup : [...withoutGroup, word];
    onChange({ ...value, background: nextList.join('、') });
    onTagAction?.(alreadyOn ? null : word);
  };

  const removeTag = (k: 'occasion' | 'background', word: string) => {
    const parts = splitTags(value[k]).filter((p) => p !== word);
    onChange({ ...value, [k]: parts.join('、') });
    onTagAction?.(null);
  };

  const isPicked = (k: 'occasion' | 'background', word: string) =>
    splitTags(value[k]).includes(word);

  const occasionTags = splitTags(value.occasion);
  const backgroundTags = splitTags(value.background);

  return (
    <div className="active-composer">
      <div className="active-composer__head">
        <h2>你想要什么样的气味？</h2>
        {onOpenSample && (
          <button type="button" className="make-link" onClick={onOpenSample}>
            作品示例 →
          </button>
        )}
      </div>

      {/* 上半区：主输入区「自由描述」 */}
      <div className="active-composer__input">
        <textarea
          value={value.description}
          onChange={setField('description')}
          placeholder="想要什么味道？比如：干净的雪松木质，带一点白茶与微凉雨气，不要甜……"
          maxLength={MAX}
          disabled={disabled}
          aria-label="自由描述你想要的气味"
        />
        <div className="active-composer__meta">
          <span className="active-composer__tip">直接描述偏好的香调、留香气质或忌口</span>
          <span className="active-composer__count">{value.description.length} / {MAX}</span>
        </div>
      </div>

      {/* 下半区：双联微质感维度卡片（与被动式上传卡片风格完全统一） */}
      <div className="active-dims">
        <div className="active-dim-cards">
          <button
            type="button"
            className={`active-dim-card active-dim-card--occasion ${openDim === 'occasion' ? 'is-open' : ''} ${occasionTags.length ? 'has-val' : ''}`}
            onClick={() => setOpenDim((prev) => (prev === 'occasion' ? null : 'occasion'))}
            aria-expanded={openDim === 'occasion'}
            disabled={disabled}
          >
            <span className="active-dim-card__icon" aria-hidden="true">
              <Briefcase size={16} />
            </span>
            <span className="active-dim-card__copy">
              <strong>使用场合</strong>
              <small className={occasionTags.length ? 'is-selected' : ''}>
                {occasionTags.length ? occasionTags.join(' · ') : '单选 · 通勤/约会等'}
              </small>
            </span>
            <ChevronDown size={15} className={`active-dim-card__chevron ${openDim === 'occasion' ? 'is-open' : ''}`} aria-hidden="true" />
          </button>

          <button
            type="button"
            className={`active-dim-card active-dim-card--env ${openDim === 'background' ? 'is-open' : ''} ${backgroundTags.length ? 'has-val' : ''}`}
            onClick={() => setOpenDim((prev) => (prev === 'background' ? null : 'background'))}
            aria-expanded={openDim === 'background'}
            disabled={disabled}
          >
            <span className="active-dim-card__icon" aria-hidden="true">
              <CloudSun size={16} />
            </span>
            <span className="active-dim-card__copy">
              <strong>环境氛围</strong>
              <small className={backgroundTags.length ? 'is-selected' : ''}>
                {backgroundTags.length ? backgroundTags.join(' · ') : '空间与天气季节'}
              </small>
            </span>
            <ChevronDown size={15} className={`active-dim-card__chevron ${openDim === 'background' ? 'is-open' : ''}`} aria-hidden="true" />
          </button>
        </div>

        {/* 实时已选标签条（点 × 即可移除） */}
        {(occasionTags.length > 0 || backgroundTags.length > 0) && (
          <div className="active-selected" aria-label="已选气味维度">
            {occasionTags.map((tag) => (
              <span key={`occ-${tag}`} className="active-selected__tag">
                <Briefcase size={11} aria-hidden="true" />
                <span>{tag}</span>
                <button
                  type="button"
                  onClick={() => removeTag('occasion', tag)}
                  aria-label={`移除场合 ${tag}`}
                  disabled={disabled}
                >
                  <X size={11} />
                </button>
              </span>
            ))}
            {backgroundTags.map((tag) => (
              <span key={`bg-${tag}`} className="active-selected__tag active-selected__tag--env">
                <CloudSun size={11} aria-hidden="true" />
                <span>{tag}</span>
                <button
                  type="button"
                  onClick={() => removeTag('background', tag)}
                  aria-label={`移除环境 ${tag}`}
                  disabled={disabled}
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* 展开的使用场合面板（单选互斥） */}
        {openDim === 'occasion' && (
          <div className="active-dim-panel">
            <div className="active-dim-group__title">选择主场合（单选）</div>
            <div className="active-dim-panel__chips">
              {OCCASION_PRESETS.map((w) => (
                <button
                  key={w}
                  type="button"
                  className={isPicked('occasion', w) ? 'is-on' : ''}
                  onClick={() => pickOccasion(w)}
                  disabled={disabled}
                >
                  {w}
                </button>
              ))}
            </div>
            <input
              value={value.occasion}
              onChange={setField('occasion')}
              placeholder="也可自定义主场合，如：画展开幕、晚宴"
              maxLength={120}
              disabled={disabled}
            />
          </div>
        )}

        {/* 展开的环境氛围面板（空间地点 + 天气季节分组互斥） */}
        {openDim === 'background' && (
          <div className="active-dim-panel">
            <div className="active-dim-group__title">空间地点（单选）</div>
            <div className="active-dim-panel__chips">
              {SPACE_PRESETS.map((w) => (
                <button
                  key={w}
                  type="button"
                  className={isPicked('background', w) ? 'is-on' : ''}
                  onClick={() => pickBackgroundGroup(SPACE_PRESETS, w)}
                  disabled={disabled}
                >
                  {w}
                </button>
              ))}
            </div>
            <div className="active-dim-group__title">天气季节（单选，可与空间组合）</div>
            <div className="active-dim-panel__chips">
              {WEATHER_PRESETS.map((w) => (
                <button
                  key={w}
                  type="button"
                  className={isPicked('background', w) ? 'is-on' : ''}
                  onClick={() => pickBackgroundGroup(WEATHER_PRESETS, w)}
                  disabled={disabled}
                >
                  {w}
                </button>
              ))}
            </div>
            <input
              value={value.background}
              onChange={setField('background')}
              placeholder="也可自定义环境或天气，如：安静的雨夜书房"
              maxLength={120}
              disabled={disabled}
            />
          </div>
        )}
      </div>

      {footer}
    </div>
  );
}

/** 把三项拼成一段给服务端的文字。空字段不发。 */
export function composeActiveText(f: ActiveFields): string {
  const lines: string[] = [];
  if (f.description.trim()) lines.push(f.description.trim());
  if (f.occasion.trim()) lines.push(`当前场合：${f.occasion.trim()}`);
  if (f.background.trim()) lines.push(`环境背景：${f.background.trim()}`);
  return lines.join('\n');
}

/** 至少要填一项才允许提交。 */
export function activeFilled(f: ActiveFields): boolean {
  return Boolean(f.description.trim() || f.occasion.trim() || f.background.trim());
}
