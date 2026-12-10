import loadEngine from './vendor/voice/espeak-ng.mjs';

let voice;
async function getVoice() {
  if (!voice) {
    voice = loadEngine().then((engine) => {
      const speaker = new engine.eSpeakNGWorker();
      if (speaker.set_voice('Korean', 'ko') !== 0) throw new Error('한국어 목소리를 열 수 없어요.');
      speaker.set_rate(162);
      return speaker;
    });
  }
  return voice;
}

self.onmessage = async ({ data: { id, text } }) => {
  try {
    const speaker = await getVoice();
    const pieces = [];
    let length = 0;
    speaker.synthesize(text, (samples) => {
      pieces.push(samples);
      length += samples.length;
      return false;
    });
    if (!length) throw new Error('읽을 수 있는 글자를 입력해 주세요.');
    const audio = new Int16Array(length);
    let offset = 0;
    for (const piece of pieces) { audio.set(piece, offset); offset += piece.length; }
    self.postMessage({ id, audio, rate: speaker.get_samplerate() }, [audio.buffer]);
  } catch (error) {
    self.postMessage({ id, error: error.message || '목소리를 만들지 못했어요.' });
  }
};
