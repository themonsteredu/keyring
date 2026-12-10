import assert from 'node:assert/strict';
import test from 'node:test';
import { feelings, makeSequence, samplesPerFrame, spokenText } from '../web/badge/sequence.mjs';
import { audioRate } from '../web/badge/voice.mjs';
import { buildMjpgAvi } from '../web/badge/vendor/avi-builder.mjs';

test('only speech blocks speak, in their loop order and with the current emotion', async () => {
  const said = [];
  const timeline = await makeSequence([
    { type: 'emotion', value: 'sleepy' }, { type: 'wait', seconds: .5 },
    { type: 'sayMood' }, { type: 'emotion', value: 'love' },
    { type: 'repeat', count: 2, blocks: [{ type: 'say', text: ' 내  대사! ' }, { type: 'sayMood' }] }
  ], { speak: async (text) => { said.push(text); return Int16Array.of(321, -123); } });
  assert.deepEqual(said, [feelings.sleepy.phrase, '내 대사!', feelings.love.phrase, '내 대사!', feelings.love.phrase]);
  assert.equal(timeline.segments[0].text, '');
  assert.equal(timeline.audio[0], 0);
  for (const part of timeline.segments.slice(1)) assert.equal(timeline.audio[part.start * samplesPerFrame], 321);
  assert.equal(timeline.audio.length, timeline.totalFrames * samplesPerFrame);
  const silent = await makeSequence([{ type: 'emotion', value: 'angry' }], { speak: () => assert.fail() });
  assert.equal(silent.audio, null);
  assert.equal(silent.segments[0].emotion, 'angry');
});

test('empty, oversized or cancelled programs never silently drop student dialogue', async () => {
  assert.throws(() => spokenText('　 '), /문장/);
  assert.throws(() => spokenText('말'.repeat(49)), /48자/);
  await assert.rejects(makeSequence([]), /연결/);
  const controller = new AbortController();
  await assert.rejects(makeSequence([{ type:'say', text:'안녕!' }], {
    signal: controller.signal, speak: async () => { controller.abort(); return Int16Array.of(1); }
  }), { name:'AbortError' });
});

test('recorded clips retain their original samples, optional captions and repeat order', async () => {
  const original = Int16Array.of(-72, 892, -32768, 416);
  const timeline = await makeSequence([{ type:'emotion', value:'love' }, { type:'repeat', count:2, blocks:[
    { type:'recording', text:'같이 놀자!', audio:original }, { type:'wait', seconds:.5 }
  ] }, { type:'recording', audio:original }], { speak: () => assert.fail('A recording must never be synthesized') });
  const parts = timeline.segments.filter((part) => part.audio);
  assert.deepEqual(parts.map((part) => part.text), ['같이 놀자!', '같이 놀자!', '']);
  for (const part of parts) {
    const offset = part.start * samplesPerFrame;
    assert.deepEqual(timeline.audio.subarray(offset, offset + original.length), original);
    assert.equal(part.emotion, 'love');
  }
});

test('the Korean voice distribution really synthesizes distinct sentences', async () => {
  const factory = (await import('../web/badge/vendor/voice/espeak-ng.mjs')).default;
  const engine = await factory(), voice = new engine.eSpeakNGWorker();
  try {
    assert.equal(voice.set_voice('Korean', 'ko'), 0);
    const render = (text) => {
      const samples = [];
      voice.synthesize(text, (chunk) => { samples.push(...chunk); return false; });
      assert.ok(samples.length > voice.get_samplerate() / 3);
      assert.ok(samples.some((value) => Math.abs(value) > 1600));
      return samples;
    };
    assert.notDeepEqual(render('안녕!'), render('하암, 졸려.'));
  } finally { engine.destroy(voice); }
});

test('PCM AVI indexes each frame and its audible or silent samples at the correct offsets', () => {
  const audio = new Int16Array(2 * samplesPerFrame);
  audio[samplesPerFrame] = -1536;
  const bytes = buildMjpgAvi([Uint8Array.of(11, 22, 33), Uint8Array.of(44, 55)],
    { fps:8, audio, sampleRate:audioRate });
  const buffer = Buffer.from(bytes), movi = buffer.indexOf('movi'), index = buffer.indexOf('idx1') + 8;
  assert.equal(buffer.readUInt32LE(buffer.indexOf('avih') + 8 + 24), 2);
  for (const [n, type] of ['00dc','01wb','00dc','01wb'].entries()) {
    const entry = index + n * 16, offset = movi + buffer.readUInt32LE(entry + 8);
    assert.equal(buffer.toString('ascii', entry, entry + 4), type);
    assert.equal(buffer.toString('ascii', offset, offset + 4), type);
    assert.equal(buffer.readUInt32LE(entry + 12), buffer.readUInt32LE(offset + 4));
    if (n === 3) assert.equal(buffer.readInt16LE(offset + 8), -1536);
  }
});
