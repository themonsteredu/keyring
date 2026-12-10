import { glowFps } from './glow.mjs';
import { audioRate, synthesize } from './voice.mjs';

export const feelings = {
  happy:   { label: '행복', phrase: '오늘 기분이 좋아!' },
  excited: { label: '신남', phrase: '우와, 신난다!' },
  sleepy:  { label: '졸림', phrase: '하암, 졸려.' },
  sad:     { label: '슬픔', phrase: '조금 속상해. 안아 줄래?' },
  angry:   { label: '화남', phrase: '나 지금 조금 화났어.' },
  love:    { label: '사랑', phrase: '네가 정말 좋아!' }
};
export const speechExample = [
  { type: 'emotion', value: 'happy' }, { type: 'sayMood' },
  { type: 'wait', seconds: 0.5 }, { type: 'emotion', value: 'love' },
  { type: 'say', text: '만나서 반가워!' }
];
export const samplesPerFrame = audioRate / glowFps;
export const textLimit = 48;

export function spokenText(input) {
  const text = String(input ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ');
  if (!text) throw new Error('말하기 블록에 읽을 문장을 입력해 주세요.');
  if (Array.from(text).length > textLimit) throw new Error('말하기 블록 한 칸에는 ' + textLimit + '자까지 입력할 수 있어요. 긴 대사는 두 블록으로 나눠 주세요.');
  return text;
}

// Each segment has one face and (optionally) exactly one line of speech.
// Sample and video boundaries are aligned, so preview and export share a clock.
export async function makeSequence(blocks, { speak = synthesize, signal } = {}) {
  const segments = [];
  let emotion = 'happy';
  let totalFrames = 0;
  let operations = 0;
  let facePending = false;

  function add(frames, text = '', audio = null, id = null) {
    if (totalFrames + frames > 90 * glowFps) throw new Error('한 작품에는 90초까지 담을 수 있어요. 기다리는 시간이나 반복 횟수를 줄여 주세요.');
    segments.push({ start: totalFrames, frames, emotion, text, audio, id });
    totalFrames += frames;
    facePending = false;
  }
  async function visit(nodes) {
    for (const block of nodes) {
      signal?.throwIfAborted();
      if (++operations > 4096) throw new Error('반복 횟수를 줄여 주세요.');
      switch (block.type) {
        case 'emotion':
          if (!Object.hasOwn(feelings, block.value)) throw new Error('표정을 다시 골라 주세요.');
          emotion = block.value; facePending = true; break;
        case 'wait':
          if (!Number.isFinite(block.seconds) || block.seconds < 0.1 || block.seconds > 30) throw new Error('기다리는 시간은 0.1초부터 30초까지예요.');
          add(Math.max(1, Math.round(block.seconds * glowFps)), '', null, block.id);
          break;
        case 'sayMood':
        case 'say':
        case 'recording': {
          let text, audio;
          if (block.type === 'recording') {
            text = block.text || '';
            audio = block.audio;
            if (!(audio instanceof Int16Array) || !audio.length) throw new Error('재생할 녹음을 골라 주세요.');
          } else {
            text = block.type === 'sayMood' ? feelings[emotion].phrase : spokenText(block.text);
            audio = await speak(text);
          }
          signal?.throwIfAborted();
          if (!audio?.length) throw new Error('목소리를 만들지 못했어요. 문장을 다시 확인해 주세요.');
          add(Math.ceil(audio.length / samplesPerFrame) + 1, text, audio, block.id);
          break;
        }
        case 'repeat':
          if (!Number.isInteger(block.count) || block.count < 1 || block.count > 20) throw new Error('반복 횟수는 1~20회로 정해 주세요.');
          for (let i = 0; i < block.count; i++) await visit(block.blocks);
          break;
        default: throw new Error('읽을 수 없는 블록이 있어요.');
      }
    }
  }
  await visit(blocks);
  if (!blocks.length) throw new Error('시작 블록 아래에 실행할 블록을 연결해 주세요.');
  if (facePending || !segments.length) add(glowFps);
  const hasSpeech = segments.some((part) => part.audio);
  const audio = hasSpeech ? new Int16Array(totalFrames * samplesPerFrame) : null;
  if (audio) for (const part of segments) {
    if (part.audio) audio.set(part.audio, part.start * samplesPerFrame);
  }
  return { segments, totalFrames, audio };
}
