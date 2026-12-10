import { clipNames } from './phrases.mjs';

export const audioRate = 16000;
export const voiceLoadMessage = '새 문장을 읽을 목소리를 준비하고 있어요. 처음에는 약 120MB를 받아요.';
const workers = new Map();
let nextId = 0;
let clearReady = false;
const pending = new Map();
const cache = new Map();

export function resampleVoice(source, rate) {
  const result = new Int16Array(Math.round(source.length * audioRate / rate));
  for (let i = 0; i < result.length; i++) {
    const sourceIndex = i * rate / audioRate;
    const left = Math.min(Math.floor(sourceIndex), source.length - 1);
    const right = Math.min(left + 1, source.length - 1);
    result[i] = Math.round(source[left] + (source[right] - source[left]) * (sourceIndex - left));
  }
  return result;
}

function getWorker(style) {
  if (workers.has(style)) return workers.get(style);
  const path = style === 'robot' ? './voice-worker.mjs' : './clear-worker.mjs';
  const worker = new Worker(new URL(path, import.meta.url), { type: 'module' });
  const close = () => {
    worker.terminate();
    workers.delete(style);
    if (style === 'clear') clearReady = false;
    for (const [id, job] of pending) {
      if (job.style !== style) continue;
      pending.delete(id);
      job.reject(new Error('목소리를 불러오지 못했어요. 인터넷을 확인하거나 다른 목소리를 골라 주세요.'));
    }
  };
  worker.onerror = close;
  worker.onmessageerror = close;
  worker.onmessage = ({ data }) => {
    if (data.ready) { clearReady = true; return; }
    const job = pending.get(data.id);
    if (!job) return;
    pending.delete(data.id);
    if (data.error) job.reject(new Error(data.error));
    else job.resolve(data.rate === audioRate ? data.audio : resampleVoice(data.audio, data.rate));
  };
  workers.set(style, worker);
  return worker;
}

async function preparedClip(name) {
  const response = await fetch(new URL('./voices/' + name + '.wav', import.meta.url));
  if (!response.ok) throw new Error('기본 대사를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.');
  const data = await response.arrayBuffer();
  // The seven bundled WAVs all use the canonical 44-byte mono PCM header.
  const view = new DataView(data);
  if (data.byteLength < 44 || view.getUint32(0) !== 0x52494646 ||
      view.getUint32(36) !== 0x64617461 || view.getUint16(20, true) !== 1 ||
      view.getUint16(22, true) !== 1 || view.getUint32(24, true) !== audioRate ||
      view.getUint16(34, true) !== 16 || view.getUint32(40, true) !== data.byteLength - 44) {
    throw new Error('기본 대사 파일을 읽지 못했어요. 페이지를 새로고침해 주세요.');
  }
  return new Int16Array(data, 44);
}

export function synthesize(text, { voice = 'clear', onVoiceLoad } = {}) {
  const key = voice + '/' + text;
  const clip = voice === 'clear' && clipNames.get(text);
  if (voice === 'clear' && !clip && !clearReady) onVoiceLoad?.();
  if (cache.has(key)) return cache.get(key);
  const promise = clip ? preparedClip(clip) : new Promise((resolve, reject) => {
    const engine = getWorker(voice);
    const id = ++nextId;
    pending.set(id, { resolve, reject, style: voice });
    engine.postMessage({ id, text });
  });
  cache.set(key, promise);
  if (cache.size > 24) cache.delete(cache.keys().next().value);
  promise.catch(() => { if (cache.get(key) === promise) cache.delete(key); });
  return promise;
}
