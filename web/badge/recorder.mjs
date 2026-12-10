import { audioRate, resampleVoice } from './voice.mjs';

export const maxRecordingSeconds = 10;

async function decodeRecording(blob) {
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const decoder = new Offline(1, 1, audioRate);
  const decoded = await decoder.decodeAudioData(await blob.arrayBuffer());
  const length = Math.min(decoded.length, Math.round(decoded.sampleRate * maxRecordingSeconds));
  if (!length) throw new Error('녹음된 소리가 없어요. 다시 녹음해 주세요.');
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i));
  const mono = new Int16Array(length);
  for (let i = 0; i < length; i++) {
    let total = 0;
    for (const channel of channels) total += channel[i];
    mono[i] = Math.round(Math.max(-1, Math.min(1, total / channels.length)) * 32767);
  }
  return decoded.sampleRate === audioRate ? mono : resampleVoice(mono, decoded.sampleRate);
}

function microphoneError(error) {
  if (['NotAllowedError', 'SecurityError'].includes(error.name)) return '마이크 사용을 허용해 주세요. 브라우저의 사이트 설정에서 바꿀 수 있어요.';
  if (error.name === 'NotFoundError') return '마이크를 찾을 수 없어요. 연결한 뒤 다시 눌러 주세요.';
  if (error.name === 'NotReadableError') return '마이크를 열 수 없어요. 다른 앱에서 사용 중인지 확인해 주세요.';
  return '녹음을 읽지 못했어요. 마이크를 확인하고 다시 녹음해 주세요.';
}

export function createRecorder({ beforeCapture, onBusyChange, onInsert }) {
  const el = (id) => document.getElementById(id);
  const supported = Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder &&
    (window.OfflineAudioContext || window.webkitOfflineAudioContext));
  let session = null;
  let draft = null;
  let listening = null;

  function message(text, error = false) {
    el('mic-status').textContent = text;
    el('mic-status').dataset.error = String(error);
  }
  function controls() {
    el('mic-start').disabled = !supported || Boolean(session);
    el('mic-start').textContent = draft ? '다시 녹음' : '녹음 시작';
    el('mic-stop').hidden = !session || session.phase === 'decoding';
    el('mic-stop').textContent = session?.phase === 'waiting' ? '취소' : '녹음 마치기';
    el('mic-review').hidden = !draft || Boolean(session);
    el('mic-time').hidden = session?.phase !== 'recording';
    el('mic-listen').textContent = listening ? '듣기 멈추기' : '녹음 듣기';
    onBusyChange(Boolean(session));
  }
  function release(take) {
    clearInterval(take.timer);
    clearTimeout(take.limit);
    take.stream?.getTracks().forEach((track) => track.stop());
  }
  function stopListening() {
    const old = listening; listening = null;
    if (!old) return;
    if (old.source) { old.source.onended = null; old.source.stop(); old.source.disconnect(); }
    old.context.close().catch(() => {});
    controls();
  }
  function cancel() {
    stopListening();
    const take = session; session = null;
    if (!take) return;
    if (take.media?.state === 'recording') take.media.stop();
    release(take); controls(); message('녹음을 취소했어요.');
  }
  function finish() {
    if (session?.phase === 'waiting') { cancel(); return; }
    if (session?.media?.state !== 'recording') return;
    session.phase = 'decoding'; clearTimeout(session.limit); clearInterval(session.timer);
    session.media.stop(); controls(); message('녹음을 준비하고 있어요…');
  }
  async function begin() {
    if (!supported || session) return;
    stopListening();
    beforeCapture();
    const take = { phase:'waiting' }; session = take;
    controls(); message('마이크 사용을 허용해 주세요.');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 }, video: false });
      take.stream = stream;
      if (session !== take) { release(take); return; }
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus']
        .find((type) => MediaRecorder.isTypeSupported?.(type));
      const media = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks = [];
      take.media = media;
      media.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      media.onerror = () => {
        if (session !== take) return;
        cancel(); message('녹음이 끊겼어요. 마이크를 확인하고 다시 녹음해 주세요.', true);
      };
      media.onstop = async () => {
        release(take);
        if (session !== take) return;
        take.phase = 'decoding'; controls();
        try {
          const audio = await decodeRecording(new Blob(chunks, { type: media.mimeType || chunks[0]?.type }));
          if (session !== take) return;
          draft = audio;
          message('녹음했어요. 들어보고 블록에 넣어 주세요.');
        } catch (error) { if (session === take) message(microphoneError(error), true); }
        finally { if (session === take) { session = null; controls(); } }
      };
      media.start();
      take.phase = 'recording';
      const start = performance.now();
      function showTime() {
        el('mic-time').textContent = Math.min(maxRecordingSeconds, Math.floor((performance.now() - start) / 1000)) + ' / ' + maxRecordingSeconds + '초';
      }
      showTime();
      take.timer = setInterval(showTime, 250);
      take.limit = setTimeout(finish, maxRecordingSeconds * 1000);
      controls(); message('녹음 중이에요. 말을 마치면 ‘녹음 마치기’를 누르세요.');
    } catch (error) {
      release(take);
      if (session === take) { session = null; controls(); message(microphoneError(error), true); }
    }
  }
  async function listen() {
    if (listening) { stopListening(); return; }
    if (!draft || session) return;
    beforeCapture();
    const Audio = window.AudioContext || window.webkitAudioContext;
    let playback;
    try {
      playback = { context: new Audio() }; listening = playback; controls();
      await playback.context.resume();
      if (playback !== listening) return;
      const buffer = playback.context.createBuffer(1, draft.length, audioRate);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < channel.length; i++) channel[i] = draft[i] / 32768;
      const source = playback.context.createBufferSource();
      source.buffer = buffer; source.connect(playback.context.destination);
      source.onended = stopListening; playback.source = source;
      source.start();
    } catch { if (playback === listening) stopListening(); message('녹음을 재생하지 못했어요. 다시 눌러 주세요.', true); }
  }
  el('mic-start').addEventListener('click', begin);
  el('mic-stop').addEventListener('click', finish);
  el('mic-listen').addEventListener('click', listen);
  el('mic-add').addEventListener('click', () => {
    if (!draft || session) return;
    try {
      stopListening();
      onInsert({ audio:draft, caption:el('mic-caption').value.trim() });
      draft = null; el('mic-caption').value = ''; controls();
      message('다른 대사도 녹음해서 추가할 수 있어요.');
      el('mic-panel').open = false;
    } catch (error) { message(error.message, true); }
  });
  el('mic-panel').addEventListener('toggle', () => { if (!el('mic-panel').open) cancel(); });
  controls();
  if (!supported) message('이 브라우저는 마이크 녹음을 지원하지 않아요. HTTPS 수업 링크를 Safari, Chrome 또는 Edge로 열어 주세요.');
  return { cancel, stopListening };
}
