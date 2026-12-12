import { drawGlow, glowFrames, glowFps } from './glow.mjs';
import { drawWeatherFace, prepareWeatherDisplay } from './weather-face.mjs';
import { buildMjpgAvi } from './vendor/avi-builder.mjs';
import { makeSequence } from './sequence.mjs';
import { audioRate } from './voice.mjs';

export const phases = [0, 0, 8, 12, 14, 16, 20, 24, 28];
const backgrounds = { happy: '#bfead9', excited: '#ffd5a0', sleepy: '#d9d6ef', sad: '#c5dfed', angry: '#f8c1b6', love: '#ffd6df' };
const sprites = new Map();

function sprite(encoded, emotion) {
  const key = emotion + encoded;
  if (sprites.has(key)) return sprites.get(key);
  const pixel = document.createElement('canvas');
  pixel.width = 128;
  pixel.height = 64;
  const ctx = pixel.getContext('2d');
  const frame = ctx.createImageData(128, 64);
  const buffer = atob(encoded);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 128; x++) {
      if (!(buffer.charCodeAt(x + (y >> 3) * 128) & 1 << (y & 7))) continue;
      const color = emotion === 'love' && y < 39 ? [161, 43, 77] : [32, 53, 59];
      frame.data.set([...color, 255], (y * 128 + x) * 4);
    }
  }
  ctx.putImageData(frame, 0, 0);
  sprites.set(key, pixel);
  return pixel;
}

export function paint(canvas, design, phase = 0) {
  if (Object.hasOwn(design,'weather')) return drawWeatherFace(canvas, design.weather, phase);
  if (!design.image && design.eye === 'glow') return drawGlow(canvas, design.emotion, phase);
  const ctx = canvas.getContext('2d', { alpha: false });
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = design.image ? '#f6f4ef' : backgrounds[design.emotion];
  ctx.fillRect(0, 0, w, h);
  if (design.image) {
    const image = design.image;
    const k = Math.max(w / image.naturalWidth, h / image.naturalHeight) * design.zoom;
    const sw = k * image.naturalWidth, sh = k * image.naturalHeight;
    const dx = (w - sw) * design.x, dy = (h - sh) * design.y;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, dx, dy, sw, sh);
  } else if (design.frames) {
    const scale = w / 116;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(sprite(design.frames[phase], design.emotion),
      (w - 128 * scale) / 2, h / 2 - 34 * scale, 128 * scale, 64 * scale);
  }
}

function captionLines(ctx, text, width) {
  const lines = [];
  let line = '';
  for (const letter of Array.from(text)) {
    if (line && ctx.measureText(line + letter).width > width) {
      const split = line.lastIndexOf(' ');
      if (split > line.length / 2) {
        lines.push(line.slice(0, split));
        line = line.slice(split + 1);
      } else { lines.push(line); line = ''; }
    }
    line = (line + letter).trimStart();
  }
  if (line) lines.push(line);
  return lines;
}

export function drawSequenceFrame(canvas, part, index) {
  drawGlow(canvas, part.emotion, index);
  if (!part.text) return;
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  ctx.save();
  let size = Math.round(height * .061);
  let lines;
  do {
    ctx.font = '600 ' + size + 'px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR",sans-serif';
    lines = captionLines(ctx, part.text, width * .64);
    if (lines.length <= 2 || size <= 8) break;
    size--;
  } while (true);
  ctx.fillStyle = '#f4f8ff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, i) => ctx.fillText(line, width / 2, height * .775 + (i - (lines.length - 1) / 2) * size * 1.23));
  ctx.restore();
}

async function jpeg(canvas, quality) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob || blob.type !== 'image/jpeg') throw new Error('이 브라우저에서 그림을 배지 형식으로 바꾸지 못했어요.');
  return new Uint8Array(await blob.arrayBuffer());
}

export async function encodeExpression(design, { width, height, jpegQuality = 0.78, weatherFps = 0 }, signal, onVoiceLoad) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const frames = [];
  const cache = new Map();
  if (design.program) {
    const timeline = await makeSequence(design.program, { signal, voice: design.voice, onVoiceLoad });
    for (const part of timeline.segments) {
      for (let i = 0; i < part.frames; i++) {
        signal?.throwIfAborted();
        const phase = (part.start + i) % glowFrames;
        const key = JSON.stringify([part.emotion, part.text, phase]);
        if (!cache.has(key)) {
          drawSequenceFrame(canvas, part, phase);
          cache.set(key, await jpeg(canvas, jpegQuality));
        }
        frames.push(cache.get(key));
      }
    }
    return buildMjpgAvi(frames, { width, height, fps: glowFps, audio: timeline.audio, sampleRate: audioRate });
  }
  if (design.weather) await prepareWeatherDisplay();
  const animatedFace = design.weather || (!design.image && design.eye === 'glow');
  // Both radio versions show a full animation in two seconds at native size.
  const phasesOnRadio = design.weather ? weatherFps * 2 : 0;
  const sequence = phasesOnRadio ? Array.from({length:phasesOnRadio}, (_,i)=>i*glowFrames/phasesOnRadio) :
    design.image ? [0,0,0] : animatedFace ? Array.from({length:glowFrames}, (_,i)=>i) : phases;
  for (const phase of sequence) {
    signal?.throwIfAborted();
    const key = design.image ? 'photo' : animatedFace ? phase : design.frames[phase];
    if (!cache.has(key)) {
      paint(canvas, design, phase);
      cache.set(key, await jpeg(canvas, jpegQuality));
    }
    frames.push(cache.get(key));
  }
  let comment;
  if (design.weather) {
    comment = design.weather.source === 'kma' ? 'Korea Meteorological Administration, ASOS station '+design.weather.stationId+
      ', observed '+design.weather.observedAt+', '+design.weather.temperature.replace('°C',' C')+', RH '+design.weather.humidity+'%, '+design.weather.sourceUrl :
      design.weather.source === 'lesson' ? 'MOAKIT classroom weather simulation, observation at 10:00 KST' :
      'Weather data: Open-Meteo (https://open-meteo.com/), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)';
  }
  return buildMjpgAvi(frames, { width, height, fps: phasesOnRadio ? weatherFps : animatedFace ? glowFps : 3, comment });
}

// One cache per immutable weather reading. Never reuse an earlier city's movie
// or a file sized for a different display. Failed encodes are retriable.
const weatherMovies = new WeakMap();
function cachedWeatherMovie(weather, fps, {width=368,height=368}={}) {
  let versions = weatherMovies.get(weather);
  if (!versions) weatherMovies.set(weather, versions=new Map());
  const key = [width,height,fps].join('/');
  if (!versions.has(key)) {
    const movie = encodeExpression({weather}, {width,height,weatherFps:fps,jpegQuality:fps === 2 ? .5 : fps ? .58 : .78});
    versions.set(key,movie);
    movie.catch(()=>versions.delete(key));
  }
  return versions.get(key);
}

export function weatherMovie(weather, radio=false, size) {
  return cachedWeatherMovie(weather, radio ? 4 : 0, size);
}

export function smallerWeatherMovie(weather, size, signal) {
  signal?.throwIfAborted();
  const movie = cachedWeatherMovie(weather, 2, size);
  if (!signal) return movie;
  return movie.then(bytes => { signal.throwIfAborted(); return bytes; });
}
