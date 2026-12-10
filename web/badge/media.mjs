import { drawGlow, glowFrames, glowFps } from './glow.mjs';
import { buildMjpgAvi } from './vendor/avi-builder.mjs';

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

export async function encodeExpression(design, { width, height }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const frames = [];
  const cache = new Map();
  const glow = !design.image && design.eye === 'glow';
  const sequence = design.image ? [0,0,0] : glow ? Array.from({length:glowFrames}, (_,i)=>i) : phases;
  for (const phase of sequence) {
    const key = design.image ? 'photo' : glow ? phase : design.frames[phase];
    if (!cache.has(key)) {
      paint(canvas, design, phase);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.78));
      if (!blob || blob.type !== 'image/jpeg') throw new Error('이 브라우저에서 그림을 배지 형식으로 바꾸지 못했어요.');
      cache.set(key, new Uint8Array(await blob.arrayBuffer()));
    }
    frames.push(cache.get(key));
  }
  return buildMjpgAvi(frames, { width, height, fps: glow ? glowFps : 3 });
}
