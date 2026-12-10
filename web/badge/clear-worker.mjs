// Single Korean utterance (up to 48 characters), adapted from Supertonic.
// See voices/SUPERTONIC-MIT.txt and voices/MODEL-LICENSE.txt.
import * as ort from './clear-voice-v1/ort.wasm.min.mjs';

const base = new URL('./clear-voice-v1/', import.meta.url).href;
const targetRate = 16000;
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = base;
ort.env.logLevel = 'error';

async function json(name) {
  const response = await fetch(base + name);
  if (!response.ok) throw new Error('음성 파일을 불러오지 못했어요.');
  return response.json();
}

const tensor = (values, dims) => new ort.Tensor('float32', values, dims);
const filled = (value, length) => new Float32Array(length).fill(value);
const scalar = value => tensor(Float32Array.of(value), [1]);

async function loadModel() {
  const [config, indexer, style] = await Promise.all([json('tts.json'), json('unicode_indexer.json'), json('F2.json')]);
  const sessions = {};
  try {
    for (const name of ['duration_predictor', 'text_encoder', 'vector_estimator', 'vocoder']) {
      sessions[name] = await ort.InferenceSession.create(base + name + '.onnx', {
        executionProviders: ['wasm'], executionMode: 'sequential', logSeverityLevel: 3
      });
    }
  } catch (error) {
    await Promise.allSettled(Object.values(sessions).map(session => session.release()));
    throw error;
  }
  const styleTensor = value => tensor(Float32Array.from(value.data.flat(Infinity)), value.dims);
  return { config, indexer, sessions, ttl: styleTensor(style.style_ttl), dp: styleTensor(style.style_dp) };
}

function encodeText(text, indexer) {
  const punctuation = { '‘':"'", '’':"'", '“':'"', '”':'"', '–':'-', '—':'-', '@':' at ' };
  let clean = text.normalize('NFKD').replace(/[‘’“”–—@]/gu, char => punctuation[char])
    .replace(/[_\[\]|/#←→]/gu, ' ').replace(/[♥☆♡©\\]/gu, '')
    .replace(/\p{Extended_Pictographic}|\p{Regional_Indicator}|[\uFE0F\u200D]/gu, '');
  clean = Array.from(clean).filter(char => (indexer[char.codePointAt(0)] ?? -1) >= 0).join('')
    .replace(/\s+/gu, ' ').replace(/\s+([,.!?])/gu, '$1').trim();
  if (!/[\p{L}\p{N}]/u.test(clean)) throw new Error('읽을 수 있는 글자를 입력해 주세요.');
  if (!/[.!?;:,'"…)\]]$/u.test(clean)) clean += '.';
  const ids = BigInt64Array.from(Array.from('<ko>' + clean + '</ko>', char => BigInt(indexer[char.codePointAt(0)])));
  return new ort.Tensor('int64', ids, [1, ids.length]);
}

// A stable seed keeps a line's performance consistent between playback and export.
function noiseFor(text, size) {
  let seed = 2166136261;
  for (const char of text) seed = Math.imul(seed ^ char.codePointAt(0), 16777619);
  function uniform() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return (seed + 1) / 4294967297;
  }
  const data = new Float32Array(size);
  for (let i = 0; i < size; i += 2) {
    const magnitude = Math.sqrt(-2 * Math.log(uniform()));
    const angle = 2 * Math.PI * uniform();
    data[i] = magnitude * Math.cos(angle);
    if (i + 1 < size) data[i + 1] = magnitude * Math.sin(angle);
  }
  return data;
}

async function readLine(model, text) {
  const { config, indexer, sessions, dp, ttl } = model;
  const ids = encodeText(text, indexer);
  const mask = tensor(filled(1, ids.size), [1, 1, ids.size]);
  const inputs = { text_ids: ids, text_mask: mask };
  const { duration } = await sessions.duration_predictor.run({ ...inputs, style_dp: dp });
  const seconds = duration.data[0] / 1.05;
  if (!(seconds > 0 && seconds <= 90)) throw new Error('문장을 조금 짧게 나눠 주세요.');
  const { text_emb } = await sessions.text_encoder.run({ ...inputs, style_ttl: ttl });
  const rate = config.ae.sample_rate;
  const samples = Math.floor(seconds * rate);
  const compress = config.ttl.chunk_compress_factor;
  const frames = Math.ceil(samples / (config.ae.base_chunk_size * compress));
  const channels = config.ttl.latent_dim * compress;
  let latent = tensor(noiseFor(text, channels * frames), [1, channels, frames]);
  const steps = 8;
  const conditions = {
    text_emb, style_ttl: ttl, text_mask: mask, total_step: scalar(steps),
    latent_mask: tensor(filled(1, frames), [1, 1, frames])
  };
  for (let step = 0; step < steps; step++) {
    const output = await sessions.vector_estimator.run({ ...conditions, noisy_latent: latent, current_step: scalar(step) });
    latent = output.denoised_latent;
  }
  const { wav_tts } = await sessions.vocoder.run({ latent });
  return badgePcm(wav_tts.data.subarray(0, samples), rate);
}

// Low-pass before downsampling to the badge's mono PCM format.
function badgePcm(wave, rate) {
  const ratio = targetRate / rate;
  const radius = 18, phases = 160;
  const filter = Array.from({ length: phases }, (_, phase) => {
    const weights = [];
    let total = 0;
    for (let tap = 1 - radius; tap <= radius; tap++) {
      const x = tap - phase / phases;
      const cutoff = .95 * ratio;
      const sinc = x === 0 ? cutoff : Math.sin(Math.PI * cutoff * x) / (Math.PI * x);
      const weight = sinc * (.5 + .5 * Math.cos(Math.PI * x / radius));
      weights.push(weight); total += weight;
    }
    return weights.map(w => w / total);
  });
  const out = new Float32Array(Math.round(wave.length * ratio));
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    const pos = i / ratio, left = Math.floor(pos);
    const weights = filter[Math.min(phases - 1, Math.floor((pos - left) * phases))];
    let value = 0;
    for (let j = 0; j < weights.length; j++) {
      const index = left + 1 - radius + j;
      if (index >= 0 && index < wave.length) value += wave[index] * weights[j];
    }
    out[i] = value;
    peak = Math.max(peak, Math.abs(value));
  }
  const gain = Math.min(3, .87 / Math.max(peak, .001)) * 32767;
  return Int16Array.from(out, value => Math.round(value * gain));
}

let model;
let queue = Promise.resolve();
self.onmessage = ({ data: { id, text } }) => {
  queue = queue.then(async () => {
    try {
      if (!model) {
        model = await loadModel();
        self.postMessage({ ready: true });
      }
      const audio = await readLine(model, text);
      self.postMessage({ id, audio, rate: targetRate }, [audio.buffer]);
    } catch (error) {
      const message = error.message;
      self.postMessage({ id, error: /입력해|나눠/.test(message) ? message :
        '맑은 목소리를 준비하지 못했어요. 인터넷을 확인하고 다시 실행하거나 로봇 목소리를 골라 주세요.' });
    }
  });
};
