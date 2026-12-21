/**
 * 三列联动「年 / 月 / 日」生日选择器（彻底替代原生 <input type="date">）。
 *
 * - 年份范围：1950–2025（倒序更方便选生日）
 * - 月份：1–12 月
 * - 日期：根据所选年月动态计算当月最大天数（闰年 2 月 29 天、平年 28 天、小月 30 天），
 *         切换年月导致原「日」超出当月天数时自动回落到当月最后一天。
 * - 兼容电脑鼠标下拉与手机触屏原生滚轮选择，100% 不卡死。
 */
import { useEffect, useState, type CSSProperties } from 'react';

const YEARS = Array.from({ length: 2025 - 1950 + 1 }, (_, i) => 2025 - i);
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function daysInYearMonth(year: number, month: number): number {
  if (!year || !month) return 31;
  return new Date(year, month, 0).getDate();
}

export function parseYmd(value?: string): { y: string; m: string; d: string } {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return { y: '', m: '', d: '' };
  return {
    y: String(Number(match[1])),
    m: String(Number(match[2])),
    d: String(Number(match[3])),
  };
}

export function formatBirthdayCN(value?: string): string {
  const { y, m, d } = parseYmd(value);
  return y && m && d ? `${y} 年 ${m} 月 ${d} 日` : '';
}

interface BirthdayTripletPickerProps {
  value: string;
  onChange: (nextValue: string) => void;
  /** 可选：提供确认按钮文案（例如结果页星盘卡中点击确认才触发推算与保存） */
  confirmLabel?: string;
  onConfirm?: (nextValue: string) => void;
  onCancel?: () => void;
  busy?: boolean;
  /** 视觉主题：默认浅色宣纸表单风；card 适配深林绿/暖金卡片 */
  tone?: 'light' | 'card';
}

export function BirthdayTripletPicker({
  value,
  onChange,
  confirmLabel,
  onConfirm,
  onCancel,
  busy = false,
  tone = 'light',
}: BirthdayTripletPickerProps) {
  const parsed = parseYmd(value);
  const [year, setYear] = useState(parsed.y);
  const [month, setMonth] = useState(parsed.m);
  const [day, setDay] = useState(parsed.d);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    const p = parseYmd(value);
    if (p.y && p.m && p.d) {
      setYear(p.y);
      setMonth(p.m);
      setDay(p.d);
    }
  }, [value]);

  const maxDay = daysInYearMonth(Number(year) || 2000, Number(month) || 1);
  const days = Array.from({ length: maxDay }, (_, i) => i + 1);

  const emitIfComplete = (ny: string, nm: string, nd: string) => {
    setLocalError('');
    if (ny && nm && nd) {
      onChange(`${ny}-${pad2(Number(nm))}-${pad2(Number(nd))}`);
    } else if (!ny && !nm && !nd) {
      onChange('');
    }
  };

  const handleYearChange = (ny: string) => {
    const nextMax = daysInYearMonth(Number(ny) || 2000, Number(month) || 1);
    const clampedDay = day && Number(day) > nextMax ? String(nextMax) : day;
    setYear(ny);
    setDay(clampedDay);
    emitIfComplete(ny, month, clampedDay);
  };

  const handleMonthChange = (nm: string) => {
    const nextMax = daysInYearMonth(Number(year) || 2000, Number(nm) || 1);
    const clampedDay = day && Number(day) > nextMax ? String(nextMax) : day;
    setMonth(nm);
    setDay(clampedDay);
    emitIfComplete(year, nm, clampedDay);
  };

  const handleDayChange = (nd: string) => {
    setDay(nd);
    emitIfComplete(year, month, nd);
  };

  const handleConfirmClick = () => {
    if (!year || !month || !day) {
      setLocalError('请完整选择出生年、月、日');
      return;
    }
    const formatted = `${year}-${pad2(Number(month))}-${pad2(Number(day))}`;
    setLocalError('');
    onChange(formatted);
    onConfirm?.(formatted);
  };

  const selectStyle: CSSProperties = {
    width: '100%',
    minHeight: 42,
    padding: '0 10px',
    borderRadius: 12,
    border: tone === 'card'
      ? '1px solid rgba(200, 164, 93, 0.48)'
      : '1px solid rgba(31, 68, 50, 0.22)',
    background: '#FFFFFF',
    color: '#1E2420',
    fontSize: 14,
    fontWeight: 500,
    cursor: 'pointer',
    outline: 'none',
    appearance: 'auto',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%' }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1.25fr 1fr 1fr',
          gap: 8,
          width: '100%',
        }}
        role="group"
        aria-label="出生年月日选择"
      >
        <select
          aria-label="出生年份"
          value={year}
          onChange={(e) => handleYearChange(e.target.value)}
          style={selectStyle}
        >
          <option value="">请选择年</option>
          {YEARS.map((y) => (
            <option key={y} value={String(y)}>{y} 年</option>
          ))}
        </select>

        <select
          aria-label="出生月份"
          value={month}
          onChange={(e) => handleMonthChange(e.target.value)}
          style={selectStyle}
        >
          <option value="">请选择月</option>
          {MONTHS.map((m) => (
            <option key={m} value={String(m)}>{m} 月</option>
          ))}
        </select>

        <select
          aria-label="出生日期"
          value={day}
          onChange={(e) => handleDayChange(e.target.value)}
          style={selectStyle}
        >
          <option value="">请选择日</option>
          {days.map((d) => (
            <option key={d} value={String(d)}>{d} 日</option>
          ))}
        </select>
      </div>

      {(!year || !month || !day) && !localError && (
        <span style={{ fontSize: 12, color: '#787166' }}>
          请选择年 / 月 / 日（如 1998 年 10 月 24 日）
        </span>
      )}

      {localError && (
        <p className="app-error" style={{ margin: 0 }}>{localError}</p>
      )}

      {confirmLabel && (
        <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
          <button
            type="button"
            disabled={busy}
            onClick={handleConfirmClick}
            style={{
              flex: 1,
              minHeight: 40,
              padding: '8px 16px',
              borderRadius: 999,
              border: '1px solid #C8A45D',
              background: 'linear-gradient(135deg, #183A2B 0%, #24523D 100%)',
              color: '#FAF6EC',
              fontSize: 13.5,
              fontWeight: 600,
              cursor: busy ? 'wait' : 'pointer',
            }}
          >
            {busy ? '保存中…' : confirmLabel}
          </button>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              style={{
                minHeight: 40,
                padding: '8px 14px',
                borderRadius: 999,
                border: '1px solid rgba(31, 68, 50, 0.2)',
                background: 'rgba(255, 255, 255, 0.85)',
                color: '#3E3A34',
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              取消
            </button>
          )}
        </div>
      )}
    </div>
  );
}
