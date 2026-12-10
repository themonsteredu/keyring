import { makeSequence } from './sequence.mjs';
import { glowFps } from './glow.mjs';
import { audioRate } from './voice.mjs';

export function createPlayer({ render, onPart, onState }) {
  let context, gain, source, animation, controller, applyLoop;
  let muted = false, looping = false;
  function setLoop(enabled) {
    looping = enabled;
    applyLoop?.();
  }
  function stop() {
    controller?.abort(); controller = null; applyLoop = null;
    if (source) { source.stop(); source.disconnect(); source = null; }
    if (animation !== undefined) cancelAnimationFrame(animation);
    animation = undefined;
  }
  function mute(value) {
    muted = value;
    if (gain) gain.gain.value = muted ? 0 : 1;
  }
  async function run(blocks, voice = 'clear') {
    stop();
    const current = new AbortController(); controller = current;
    const Audio = window.AudioContext || window.webkitAudioContext;
    try {
      // Resume in the Run button gesture, before loading the voice worker.
      if (Audio && (!context || context.state === 'closed')) {
        context = new Audio(); gain = context.createGain(); gain.connect(context.destination); mute(muted);
      }
      const unlock = context?.resume().then(() => true, () => false);
      onState('preparing');
      const [timeline, audioReady] = await Promise.all([makeSequence(blocks, { signal: current.signal, voice,
        onVoiceLoad: () => { if (!current.signal.aborted) onState('loadingVoice'); } }), unlock]);
      current.signal.throwIfAborted();
      const canPlay = audioReady && context.state === 'running';
      let now = () => performance.now() / 1000;
      if (canPlay && timeline.audio) {
        const buffer = context.createBuffer(1, timeline.audio.length, audioRate);
        const channel = buffer.getChannelData(0);
        for (let i = 0; i < channel.length; i++) channel[i] = timeline.audio[i] / 32768;
        source = context.createBufferSource(); source.buffer = buffer; source.connect(gain);
        now = () => context.currentTime;
      }
      const start = now();
      const elapsedFrames = () => Math.max(0, Math.floor((now() - start) * glowFps));
      const length = timeline.totalFrames;
      let endAt, previousRound = -1, previous = -1, partIndex = 0;
      applyLoop = () => {
        if (source) source.loop = looping;
        // Turning the switch off finishes the round already underway.
        endAt = looping ? Infinity : (Math.floor(elapsedFrames() / length) + 1) * length;
        if (!canPlay && timeline.audio) onState('captions');
        else onState(looping ? 'looping' : 'playing');
      };
      applyLoop();
      source?.start(start);
      function tick() {
        const elapsed = elapsedFrames();
        if (elapsed >= endAt) {
          const last = timeline.segments.at(-1);
          render(last, timeline.totalFrames - 1); onPart(last); stop(); onState('done');
          return;
        }
        const round = Math.floor(elapsed / length);
        const frame = elapsed % length;
        if (round !== previousRound) {
          previousRound = round;
          partIndex = 0;
          previous = -1;
        }
        if (frame !== previous) {
          while (partIndex + 1 < timeline.segments.length && frame >= timeline.segments[partIndex + 1].start) partIndex++;
          const part = timeline.segments[partIndex];
          if (previous < part.start) onPart(part);
          render(part, frame);
          previous = frame;
        }
        animation = requestAnimationFrame(tick);
      }
      tick();
    } catch (error) {
      if (current.signal.aborted) return;
      stop(); throw error;
    }
  }
  return { run, stop, mute, setLoop, get active() { return Boolean(controller); } };
}
