export const audioRate = 16000;
let worker;
let nextId = 0;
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

function closeWorker() {
  worker?.terminate();
  worker = null;
  for (const { reject } of pending.values()) reject(new Error('한국어 목소리를 불러오지 못했어요. 연결을 확인하고 다시 실행해 주세요.'));
  pending.clear();
  cache.clear();
}

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./voice-worker.mjs', import.meta.url), { type: 'module' });
  worker.onerror = closeWorker;
  worker.onmessageerror = closeWorker;
  worker.onmessage = ({ data }) => {
    const job = pending.get(data.id);
    if (!job) return;
    pending.delete(data.id);
    if (data.error) job.reject(new Error(data.error));
    else job.resolve(resampleVoice(data.audio, data.rate));
  };
  return worker;
}

export function synthesize(text) {
  if (cache.has(text)) return cache.get(text);
  const promise = new Promise((resolve, reject) => {
    const engine = getWorker();
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    engine.postMessage({ id, text });
  });
  cache.set(text, promise);
  if (cache.size > 24) cache.delete(cache.keys().next().value);
  promise.catch(() => { if (cache.get(text) === promise) cache.delete(text); });
  return promise;
}
