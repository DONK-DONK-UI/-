import { MAX_OFFICE_BYTES } from './office-zip';

export function readOfficeText(file: File, ext: string): Promise<{ text: string; warning?: string }> {
  if (file.size > MAX_OFFICE_BYTES) return Promise.resolve({ text: '', warning: '超过 8MB 正文解析上限' });
  return new Promise((resolve) => {
    let worker: Worker | undefined;
    let finished = false;
    const done = (text: string, warning?: string) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      worker?.terminate();
      resolve({ text, warning });
    };
    const timer = window.setTimeout(() => done('', '正文解析超过 3 秒，已停止'), 3000);
    try {
      worker = new Worker(new URL('./office-worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<{ text?: unknown; warning?: string }>) => {
        const text = typeof event.data.text === 'string' ? event.data.text.slice(0, 8000) : '';
        done(text, event.data.warning || (text ? undefined : '未提取到可读正文'));
      };
      worker.onerror = (event) => { event.preventDefault(); done('', '浏览器无法安全解析此文档'); };
      const currentWorker = worker;
      void file.arrayBuffer().then((buffer) => { if (!finished) currentWorker.postMessage({ buffer, ext }, [buffer]); })
        .catch(() => done('', '文档读取失败'));
    } catch { done('', '浏览器不支持独立线程解析'); }
  });
}
