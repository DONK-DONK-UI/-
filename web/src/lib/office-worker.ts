import { extractOfficeBuffer } from './office-zip';

self.onmessage = async (event: MessageEvent<{ buffer: ArrayBuffer; ext: string }>) => {
  try {
    const text = await extractOfficeBuffer(event.data.buffer, event.data.ext);
    self.postMessage({ text });
  } catch (error) {
    self.postMessage({ text: '', warning: error instanceof Error ? error.message : '文档解析失败' });
  }
};
