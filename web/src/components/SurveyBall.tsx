/**
 * 问卷入口。
 *
 * 为什么从「悬浮球」改成顶栏按钮
 * ------------------------------
 * 悬浮球是固定定位的浮层，它一定会盖住滚动内容。实测在 375×667 上，
 * 球（右起 317–361、纵向 487–531）正好压住「心情」这个线索按钮和
 * 下面那行「添加更多创作线索」—— 用户点「心情」会点到球上。
 *
 * 客户的要求是明确的：「问卷入口和弹出键盘不能挡住输入、上传、生成及付款操作。」
 * 只要还是浮层，就只能靠调坐标躲，换个机型又会压住别的东西。
 * 放进顶栏之后它有了自己的位置，永远不压内容，标签也保住了。
 *
 * 分寸没变：
 *   答过就不再显示（问一次就够了）
 *   可以手动关掉，关掉后本次会话不再出现
 */
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ClipboardList } from 'lucide-react';

const DEVICE_KEY = 'sunshine_survey_device';
const DISMISS_KEY = 'sunshine_survey_dismissed';

function deviceId(): string {
  try {
    let v = localStorage.getItem(DEVICE_KEY);
    if (!v) {
      v = `d_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
      localStorage.setItem(DEVICE_KEY, v);
    }
    return v;
  } catch { return ''; }
}

/** 这些页面不显示：问卷页自身、登录页、订单页（付款流程别打扰）。 */
const HIDE_ON = ['/app/survey', '/app/login', '/app/order'];

export function SurveyEntry() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [show, setShow] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(DISMISS_KEY) === '1') return;
    } catch { /* 忽略 */ }

    let alive = true;
    fetch(`/api/survey/status?device=${encodeURIComponent(deviceId())}`,
      { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => { if (alive && !d.answered) setShow(true); })
      .catch(() => { if (alive) setShow(true); });
    return () => { alive = false; };
  }, []);

  if (!show) return null;
  if (HIDE_ON.some((p) => pathname.startsWith(p))) return null;

  return (
    <button
      type="button"
      className="sv-entry"
      onClick={() => navigate('/app/survey')}
      aria-label="填一份调查问卷"
    >
      <ClipboardList size={15} />
      <span>调查问卷</span>
    </button>
  );
}
