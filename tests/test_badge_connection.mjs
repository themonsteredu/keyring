import assert from 'node:assert/strict';
import test from 'node:test';
import { createPayloadWriter, uploadExpression } from '../web/badge/bluetooth.mjs';
import { command, frameReader, normalRequest, response, u16, u32, crc16 } from '../web/badge/protocol.mjs';

import { BadgeAuth } from '../web/badge/vendor/jl-auth.mjs';
import { buildMjpgAvi } from '../web/badge/vendor/avi-builder.mjs';

class Channel extends EventTarget {
  constructor(confirmed = false) {
    super();
    this.properties = { write: confirmed, writeWithoutResponse: !confirmed };
  }
  async startNotifications() { return this; }
  async writeValueWithResponse(bytes) { this.write(bytes); }
  async writeValueWithoutResponse(bytes) { this.write(bytes); }
  notify(bytes) {
    this.value = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.dispatchEvent(new Event('characteristicvaluechanged'));
  }
}

function badge({ confirmed = true, onWrite }) {
  const primary = new Channel(), auxiliary = new Channel(), normal = new Channel(confirmed);
  const media = new Channel(true), mediaRead = new Channel();
  const controls = new Map([['01', primary], ['02', normal], ['03', auxiliary]]);
  const decode = frameReader(true);
  const operations = [];
  const notify = (op, data) => primary.notify(normalRequest(op, data, 0));
  normal.write = (bytes) => {
    for (const { op } of decode(bytes)) {
      operations.push(op);
      if (op === 0xc6) notify(0xc7, [1, 112, 1, 112, 1, 112, 1, 112, 1, 0, 0, 0, 1]);
      else onWrite(op, notify);
    }
  };
  const device = new EventTarget();
  device.id = 'test-badge';
  device.gatt = {
    connected: false,
    async connect() { this.connected = true; return this; },
    async getPrimaryService(service) {
      return { async getCharacteristic(id) {
        return service === 0xae00 ? (id === 0xae01 ? media : mediaRead) : controls.get(id.slice(6, 8));
      } };
    },
    disconnect() {
      this.connected = false;
      device.dispatchEvent(new Event('gattserverdisconnected'));
    }
  };
  return { device, notify, media, mediaRead, operations };
}

test('pairing alone sends no image; explicit approval after a status continues the original request', async () => {
  const seen = Promise.withResolvers();
  const controller = new AbortController();
  const peer = badge({ onWrite(op, notify) {
    if (op === 0x60) {
      notify(0xff, [0x60, 0]); // command receipt, not authorization
      notify(0x61, [1]);
    }
    // Confirmed media-mode write with no application-level echo.
  } });
  const mediaWrites = [];
  peer.media.write = (bytes) => {
    mediaWrites.push(bytes);
    controller.abort(new Error('reached media authentication'));
  };
  let encoded = false;
  const result = uploadExpression(peer.device, async (size) => {
    encoded = true;
    assert.deepEqual(size, { width: 368, height: 368 });
    return Uint8Array.of(1);
  }, (stage) => { if (stage.includes('B61-01')) seen.resolve(); }, controller.signal);
  await seen.promise;
  assert.deepEqual(peer.operations, [0x60]);
  assert.equal(encoded, false);
  peer.notify(0x61, [0]);
  await assert.rejects(result, /reached media authentication/);
  assert.deepEqual(peer.operations, [0x60, 0xc6, 0xdc]);
  assert.deepEqual(mediaWrites, [command(6, 0, [1])]);
  assert.equal(peer.device.gatt.connected, false);
});

test('unapproved status times out with its code without requesting a screen size or opening media', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const seen = Promise.withResolvers();
  const peer = badge({ onWrite: (_, notify) => notify(0x61, [4]) });
  const result = uploadExpression(peer.device, () => assert.fail('premature encode'),
    (stage) => { if (stage.includes('B61-04')) seen.resolve(); }, new AbortController().signal);
  await seen.promise;
  t.mock.timers.tick(30_001);
  await assert.rejects(result, /B61-04/);
  assert.deepEqual(peer.operations, [0x60]);
  assert.equal(peer.device.gatt.connected, false);
});

test('an explicit rejection ends binding and is distinct from an approval wait', async () => {
  const peer = badge({ onWrite: (_, notify) => notify(0xff, [0x60, 2]) });
  await assert.rejects(uploadExpression(peer.device, () => assert.fail('premature encode'),
    () => {}, new AbortController().signal), /BFF-02/);
  assert.deepEqual(peer.operations, [0x60]);
});

test('disconnect before approval retains the last status code', async () => {
  const seen = Promise.withResolvers();
  const peer = badge({ onWrite: (_, notify) => notify(0x61, [3]) });
  const result = uploadExpression(peer.device, () => assert.fail('premature encode'),
    (stage) => { if (stage.includes('B61-03')) seen.resolve(); }, new AbortController().signal);
  await seen.promise;
  peer.device.gatt.disconnect();
  await assert.rejects(result, /B61-03/);
  assert.deepEqual(peer.operations, [0x60]);
});

for (const confirmed of [true, false]) {
  test(`media-mode rejection halts a ${confirmed ? 'confirmed' : 'write-only'} session`, async () => {
    const peer = badge({ confirmed, onWrite(op, notify) {
      if (op === 0x60) notify(0x61, [0]);
      if (op === 0xdc) notify(0xff, [0xdc, 3]);
    } });
    peer.media.write = () => assert.fail('media access after mode rejection');
    await assert.rejects(uploadExpression(peer.device, async () => Uint8Array.of(1),
      () => {}, new AbortController().signal), /MDC-03/);
  });
}

test('write-only mode selection waits for a positive badge receipt', async () => {
  const pendingMode = Promise.withResolvers();
  const controller = new AbortController();
  const peer = badge({ confirmed: false, onWrite(op, notify) {
    if (op === 0x60) notify(0x61, [0]);
    if (op === 0xdc) pendingMode.resolve();
  } });
  let mediaWrites = 0;
  peer.media.write = () => { mediaWrites++; controller.abort(new Error('received mode receipt')); };
  const result = uploadExpression(peer.device, async () => Uint8Array.of(1),
    () => {}, controller.signal);
  await pendingMode.promise;
  assert.equal(mediaWrites, 0);
  peer.notify(0xff, [0xdc, 0]);
  await assert.rejects(result, /received mode receipt/);
  assert.equal(mediaWrites, 1);
});

test('bulk writes adapt to an explicit length rejection without losing bytes or repeating a prefix', async () => {
  const source = Uint8Array.from({ length: 620 }, (_, i) => i % 251);
  const received = [], rejected = [], accepted = [];
  const writer = createPayloadWriter({
    properties: { write: true, writeWithoutResponse: true },
    async writeValueWithResponse(bytes) {
      // Exercise a rejected write after an already-delivered prefix.
      if (received.length && bytes.length > 64) {
        rejected.push(bytes.length);
        throw new DOMException('Invalid attribute value length', 'InvalidModificationError');
      }
      accepted.push(bytes.length);
      received.push(...bytes);
    }
  }, new AbortController().signal);
  await writer.write(source);
  assert.deepEqual(received, [...source]);
  assert.deepEqual(rejected, [244, 128]);
  assert.deepEqual(accepted, [244, 64, 64, 64, 64, 64, 56]);
  assert.equal(writer.triedLargeWrite, true);
  accepted.length = 0;
  await writer.write(new Uint8Array(129));
  assert.deepEqual(accepted, [64, 64, 1]);
});

test('a write-only badge uses an observed notification size, and a conservative retry stays at 20', async () => {
  const lengths = [];
  const characteristic = {
    properties: { writeWithoutResponse: true },
    async writeValueWithoutResponse(bytes) { lengths.push(bytes.length); }
  };
  const signal = new AbortController().signal;
  const writer = createPayloadWriter(characteristic, signal);
  await writer.write(new Uint8Array(47));
  writer.observeNotification(80);
  await writer.write(new Uint8Array(161));
  assert.deepEqual(lengths, [20, 20, 7, 80, 80, 1]);
  lengths.length = 0;
  const conservative = createPayloadWriter(characteristic, signal, true);
  conservative.observeNotification(244);
  await conservative.write(new Uint8Array(48));
  assert.deepEqual(lengths, [20, 20, 8]);
  assert.equal(conservative.triedLargeWrite, false);
});

test('bulk transport issues one write at a time and never replays an ambiguous failure', async () => {
  const lengths = [];
  const first = Promise.withResolvers();
  const writer = createPayloadWriter({
    properties: { write: true },
    async writeValueWithResponse(bytes) {
      lengths.push(bytes.length);
      if (lengths.length === 1) return first.promise;
      throw new DOMException('Connection lost', 'NetworkError');
    }
  }, new AbortController().signal);
  const result = writer.write(new Uint8Array(700));
  assert.deepEqual(lengths, [244]);
  first.resolve();
  await assert.rejects(result, { name: 'NetworkError' });
  assert.deepEqual(lengths, [244, 244]);
});

test('aborting an outstanding payload stops every later fragment', async () => {
  const controller = new AbortController();
  let attempts = 0;
  const writer = createPayloadWriter({
    properties: { write: true },
    writeValueWithResponse() { attempts++; return new Promise(() => {}); }
  }, controller.signal);
  const result = writer.write(new Uint8Array(512));
  controller.abort(new Error('수업 전송 취소'));
  await assert.rejects(result, /수업 전송 취소/);
  assert.equal(attempts, 1);
});

// A badge that negotiates 490-byte RCSP blocks, asks for byte ranges, then
// requests the final filename. Each new link starts a new receiver and handshake.
function transferringBadge(original, onPacket = () => {}, gallery = { files:new Map() }) {
  const sessions = [];
  let receive;
  const peer = badge({ onWrite(op, notify) {
    if (op !== 0x60) return;
    const file = sessions.length && gallery.smaller ? gallery.smaller : original;
    const session = { bytes: new Uint8Array(file.length), offset: 0, committed: false, maxFragment:0 };
    if (gallery.resumeFrom) {
      session.offset = sessions.length ? gallery.resumeFrom : 490;
      if (sessions.length) session.bytes.set(sessions[0].bytes.subarray(0, session.offset));
    }
    sessions.push(session);
    receive = mediaReceiver(session, file);
    notify(0x61, [0]);
  } });
  function mediaReceiver(session, file) {
    const decode = frameReader(false), auth = new BadgeAuth();
    const notify = bytes => peer.mediaRead.notify(bytes);
    let authenticated = false, first = true, queued = [], windowEnd = 0;
    let requestingHeader = false;
    function nextRange() {
      if (gallery.resumeFrom && !requestingHeader && session.offset === file.length) {
        requestingHeader = true;
        session.offset = 0;
        windowEnd = 490;
        return notify(command(0x1d, 11, [0, ...u16(490), ...u32(0)]));
      }
      if (requestingHeader) return notify(command(0x20, 12, []));
      if (session.offset === file.length) return notify(command(0x20, 12, []));
      const length = Math.min(1960, file.length - session.offset);
      windowEnd = session.offset + length;
      notify(command(0x1d, 10, [0, ...u16(length), ...u32(session.offset)]));
    }
    return fragment => {
      session.maxFragment = Math.max(session.maxFragment,fragment.length);
      if (!authenticated && fragment.length <= 17 && fragment[0] <= 2) {
        first = false;
        for (const bytes of queued) queueMicrotask(() => notify(bytes));
        queued = [];
        auth.handlerAuth(peer.device.id, fragment.slice().buffer);
        return;
      }
      for (const packet of decode(fragment)) {
        if (!packet.request) {
          if (packet.op === 0x20) {
            session.name = String.fromCharCode(...packet.data).split('\0')[0];
            onPacket('naming', session, sessions.length, peer.device);
            session.saveError = gallery.saveReasons?.shift() ?? (gallery.rejectSave ? 1 : 0);
            if (peer.device.gatt.connected) notify(command(0x1c, 13, [session.saveError]));
          } else if (packet.op === 0x1c && !session.saveError) {
            session.committed = true;
            if (!gallery.skipFile) gallery.files.set(session.name, gallery.storedBytes || session.bytes.slice());
          }
          continue;
        }
        if (packet.op === 6) {
          auth.startAuth(peer.device.id, {
            onSendData(_id, buffer) {
              const bytes = new Uint8Array(buffer);
              if (first) queued.push(bytes); else queueMicrotask(() => notify(bytes));
            },
            onAuthSuccess() { authenticated = true; },
            onAuthFailed() { assert.fail('mutual authentication'); }
          });
          continue;
        }
        assert.ok(authenticated);
        if (gallery.deny === packet.op) {
          const refusal=response(packet.op,packet.seq);
          refusal[7]=1;
          notify(refusal);
          continue;
        }
        if (gallery.stall === packet.op && sessions.length <= (gallery.stalls || 1)) return;
        if (packet.op === 0x0c) {
          if (gallery.noDirectory || (session.deleted && gallery.loseDirectoryAfterDelete)) {
            const rejected = response(0x0c, packet.seq); rejected[7] = 1; notify(rejected);
            continue;
          }
          const first = packet.data[2] * 256 + packet.data[3], count = packet.data[1];
          const isRoot = packet.data[9] === 4;
          const entries = isRoot ? ['BAG'] : [...gallery.files.keys()];
          if (!isRoot && gallery.delayedName && sessions.length === 2) {
            entries.splice(entries.indexOf(gallery.delayedName), 1);
            gallery.delayedName = null;
          }
          if (!isRoot && gallery.hiddenListings > 0 && entries.includes(session.name)) {
            entries.splice(entries.indexOf(session.name), 1);
            gallery.hiddenListings--;
          }
          notify(response(packet.op, packet.seq));
          const data = [];
          for (const [i, name] of entries.slice(first - 1, first - 1 + count).entries()) {
            const ascii = [...new TextEncoder().encode(name)];
            data.push(isRoot ? 2 : 3, ...u32(first + i + 5), ...u16(first + i), ascii.length, ...ascii);
          }
          if (data.length) notify(command(1, 4, [0x0c, ...data], false));
          notify(command(0x0d, 5, [first + count > entries.length ? 1 : 0]));
          continue;
        }
        if (packet.op === 0x24) {
          if (packet.data[0] === 0x81) { notify(response(0x24, packet.seq, [0x81])); continue; }
          const name = String.fromCharCode(...packet.data.slice(10)), source = gallery.files.get(name);
          if (!source || gallery.noReadback) { notify(response(0x24, packet.seq, [])); continue; }
          notify(response(0x24, packet.seq, [2, ...u32(source.length)]));
          let checksum = 0;
          for (let i = 0; i < Math.min(5800, source.length); i += 400) {
            const part = source.subarray(i, i + 400);
            checksum = crc16(part, checksum);
            notify(command(1, 9, [0x24, ...u32(i), ...u16(checksum), ...part], false));
          }
          if (source.length <= 5800) notify(command(0x24, 10, [0x80, 0, 0, 0, 0]));
          continue;
        }
        if (packet.op === 0x23) {
          assert.ok(session.committed, 'the old file must survive until storage confirmation');
          const name = String.fromCharCode(...packet.data.slice(1));
          assert.notEqual(name, session.name);
          if (gallery.rejectDelete) {
            const rejected = response(0x23, packet.seq); rejected[7] = 1; notify(rejected);
          } else {
            if (!gallery.keepAfterAck) assert.ok(gallery.files.delete(name));
            session.deleted = true;
            notify(response(0x23, packet.seq));
          }
          continue;
        }
        if (packet.op === 1) {
          const block = packet.data.slice(4);
          assert.equal(crc16(block), packet.data[2] * 256 + packet.data[3]);
          session.bytes.set(block, session.offset);
          session.offset += block.length;
          onPacket('data', session, sessions.length, peer.device);
          if (gallery.failAt === session.offset && sessions.length <= (gallery.failCount || 1)) {
            session.saveError = 1;
            notify(command(0x1c, 13, [1]));
          } else if (peer.device.gatt.connected && session.offset === windowEnd) nextRange();
          continue;
        }
        const replies = {
          7: [0xff,14,2,4,0,0,0,0,0,0,0,0,0,0,0,5],
          0x21: [], 0x27: [1], 0x1b: u16(490)
        };
        if (packet.op === 0x1b) {
          session.temporary = String.fromCharCode(...packet.data.slice(6)).split('\0')[0];
          assert.deepEqual(packet.data.slice(0,4),u32(file.length));
          assert.equal(crc16(file), packet.data[4] * 256 + packet.data[5]);
          if (gallery.failAt===0 && sessions.length===1) {
            session.saveError=1;
            notify(command(0x1c, 13, [1]));
            continue;
          }
        }
        notify(response(packet.op, packet.seq, replies[packet.op]));
        if (packet.op === 0x1b && !(gallery.stall===0x1d&&sessions.length===1)) nextRange();
      }
    };
  }
  peer.media.write = fragment => receive(fragment);
  return { device: peer.device, sessions };
}

test('a long file advances past four minutes of simulated radio time and commits once', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const file = Uint8Array.from({ length: 40000 }, (_, i) => i % 247);
  let radioMs = 0;
  const {device, sessions} = transferringBadge(file, kind => {
    if (kind === 'data') { radioMs += 5000; t.mock.timers.tick(5000); }
  });
  const result = uploadExpression(device, async () => file, () => {}, new AbortController().signal);
  // Let the explicit 50ms authentication turn-around run on the simulated clock.
  await new Promise(setImmediate);
  t.mock.timers.tick(50);
  const stats = await result;
  assert.ok(radioMs > 4 * 60000);
  assert.equal(stats.byteLength, file.length);
  assert.equal(sessions.length, 1);
  assert.ok(sessions[0].committed);
  assert.deepEqual(sessions[0].bytes, file);
});

test('a mid-file disconnect reconnects once, reuses the prepared file and commits the full bytes', async () => {
  const file = Uint8Array.from({ length: 12000 }, (_, i) => i % 247);
  const {device, sessions} = transferringBadge(file, (kind, current, number, peer) => {
    if (number === 1 && kind === 'data' && current.offset >= 4410) peer.gatt.disconnect();
  });
  const stages = [];
  let encodes = 0;
  const stats = await uploadExpression(device, async () => { encodes++; return file; },
    (stage, percent) => stages.push([stage, percent]), new AbortController().signal);
  assert.ok(stages.some(([, percent]) => percent > 0 && percent < 100));
  assert.ok(stages.some(([stage]) => stage.includes('재전송')));
  assert.equal(stats.retried, true);
  assert.equal(encodes, 1);
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0].temporary, sessions[1].temporary);
  assert.equal(sessions[0].committed, false);
  assert.equal(sessions[1].committed, true);
  assert.deepEqual(sessions[1].bytes, file);
});

test('a link lost during the final filename write never starts another upload', async () => {
  const file = new Uint8Array(2400);
  const {device, sessions} = transferringBadge(file, (kind, current, number, peer) => {
    if (kind === 'naming') peer.gatt.disconnect();
  });
  await assert.rejects(uploadExpression(device, async () => file, () => {}, new AbortController().signal), /앨범/);
  assert.equal(sessions.length, 1);
  assert.ok(sessions[0].name.endsWith('.AVI'));
});

test('a disconnected badge resumes its saved suffix and requests the first 490 bytes last', async () => {
  const file = Uint8Array.from({ length:12000 }, (_, i) => i % 247);
  const gallery = { files:new Map(), resumeFrom:3920 };
  const {device, sessions} = transferringBadge(file, (kind, current, attempt, peer) => {
    if (attempt === 1 && kind === 'data' && current.offset >= 4900) peer.gatt.disconnect();
  }, gallery);
  const stats = await uploadExpression(device, () => file, () => {}, new AbortController().signal);
  assert.equal(stats.retried, true);
  assert.equal(sessions.length, 2);
  assert.deepEqual(gallery.files.get(stats.name), file);
});

test('a resume request cannot skip bytes neither connection sent', async () => {
  const file = new Uint8Array(12000), gallery = { files:new Map(), resumeFrom:6860 };
  const {device} = transferringBadge(file, (kind, current, attempt, peer) => {
    if (attempt === 1 && kind === 'data' && current.offset >= 4900) peer.gatt.disconnect();
  }, gallery);
  await assert.rejects(uploadExpression(device, () => file, () => {}, new AbortController().signal), /파일 전체/);
  assert.equal(gallery.files.size, 0);
});

test('an explicit checksum rejection retries the same picture once into a fresh temporary file', async () => {
  const file = new Uint8Array(12000), gallery = { files:new Map(), saveReasons:[3, 0] };
  const {device, sessions} = transferringBadge(file, undefined, gallery);
  let encodes = 0;
  const stats = await uploadExpression(device, () => { encodes++; return file; }, () => {}, new AbortController().signal);
  assert.equal(stats.retried, true);
  assert.equal(encodes, 1);
  assert.equal(sessions.length, 2);
  assert.notEqual(sessions[0].temporary, sessions[1].temporary);
  assert.deepEqual(gallery.files.get(stats.name), file);
});

test('two checksum rejections stop after one retry and leave the old work on the badge', async () => {
  const file = new Uint8Array(12000), gallery = { files:new Map([['MOAKIT.AVI', file]]), saveReasons:[3, 3] };
  const {device, sessions} = transferringBadge(file, undefined, gallery);
  await assert.rejects(uploadExpression(device, () => file, () => {}, new AbortController().signal), /E01-3/);
  assert.equal(sessions.length, 2);
  assert.deepEqual([...gallery.files.keys()], ['MOAKIT.AVI']);
});

test('updates from two browsers replace old studio media and keep other gallery files', async () => {
  const work = value => buildMjpgAvi([new Uint8Array(2500).fill(value)], { width:368, height:368, fps:8 });
  const first = work(20), second = work(90), third = work(30);
  const personal = new TextEncoder().encode('unrelated personal video');
  const gallery = { files:new Map([['MABC1234.AVI', first], ['M0000001.AVI', personal], ['TRIP.AVI', personal]]) };
  const upload = bytes => {
    const {device} = transferringBadge(bytes, undefined, gallery);
    return uploadExpression(device, () => bytes, () => {}, new AbortController().signal);
  };
  const a = await upload(second);
  assert.equal(a.removed, 1);
  assert.equal(a.cleanupIncomplete, false);
  assert.ok(!gallery.files.has('MABC1234.AVI'));
  assert.deepEqual(gallery.files.get(a.name), second);
  const b = await upload(third);
  assert.notEqual(b.name, a.name);
  assert.equal(b.removed, 1);
  assert.equal(b.cleanupIncomplete, false);
  assert.deepEqual([...gallery.files.keys()].sort(), ['M0000001.AVI', 'TRIP.AVI', b.name].sort());
  assert.deepEqual(gallery.files.get(b.name), third);
});

test('a delete acknowledgement alone cannot confirm that the old work left the album', async () => {
  const old = buildMjpgAvi([new Uint8Array(2500)], { width:368, height:368 });
  const next = buildMjpgAvi([new Uint8Array(2600)], { width:368, height:368 });
  const gallery = { files:new Map([['MOAKIT.AVI', old]]), keepAfterAck:true };
  const send = () => uploadExpression(transferringBadge(next, undefined, gallery).device,
    () => next, () => {}, new AbortController().signal);
  const result = await send();
  assert.deepEqual([...gallery.files], [['MOAKIT.AVI', old], [result.name, next]]);
  assert.equal(result.removed, 0);
  assert.equal(result.cleanupIncomplete, true);
  gallery.keepAfterAck = false;
  const retry = await send();
  assert.equal(retry.removed, 2);
  assert.equal(retry.cleanupIncomplete, false);
  assert.deepEqual([...gallery.files], [[retry.name, next]]);
});

test('losing album access just after a delete never reports a confirmed removal', async () => {
  const work = buildMjpgAvi([new Uint8Array(2500)], { width:368, height:368 });
  const gallery = { files:new Map([['MOAKIT.AVI', work]]), loseDirectoryAfterDelete:true };
  const result = await uploadExpression(transferringBadge(work, undefined, gallery).device,
    () => work, () => {}, new AbortController().signal);
  assert.deepEqual([...gallery.files], [[result.name, work]]);
  assert.equal(result.removed, 0);
  assert.equal(result.cleanupIncomplete, true);
});

test('a remembered studio filename can now belong to a different personal file', async (t) => {
  const data = new Map();
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable:true, value:{
    getItem: key => data.get(key), setItem: (key, value) => data.set(key, value)
  } });
  t.after(() => {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else delete globalThis.localStorage;
  });
  const work = buildMjpgAvi([new Uint8Array(2500)], { width:368, height:368 });
  const gallery = { files:new Map() };
  const send = () => uploadExpression(transferringBadge(work, undefined, gallery).device,
    () => work, () => {}, new AbortController().signal);
  const first = await send();
  const personal = new TextEncoder().encode('private video now using the old name');
  gallery.files.set(first.name, personal);
  const next = await send();
  assert.equal(next.removed, 0);
  assert.deepEqual([...gallery.files], [[first.name, personal], [next.name, work]]);
});

test('rejected new media keeps the old project; an interrupted cleanup is retried on the next send', async () => {
  const bytes = buildMjpgAvi([new Uint8Array(2500)], { width:368, height:368 });
  const gallery = { files:new Map([['MOAKIT.AVI', bytes]]), rejectSave:true };
  const upload = () => uploadExpression(transferringBadge(bytes, undefined, gallery).device,
    () => bytes, () => {}, new AbortController().signal);
  await assert.rejects(upload(), /저장/);
  assert.deepEqual([...gallery.files.keys()], ['MOAKIT.AVI']);
  gallery.rejectSave = false;
  gallery.rejectDelete = true;
  const partial = await upload();
  assert.equal(partial.cleanupIncomplete, true);
  assert.deepEqual([...gallery.files.keys()], ['MOAKIT.AVI', partial.name]);
  gallery.rejectDelete = false;
  const recovered = await upload();
  assert.equal(recovered.removed, 2);
  assert.deepEqual([...gallery.files.keys()], [recovered.name]);
});

test('a successful finish with no new picture keeps the previous picture and reports the missing save', async () => {
  const old = buildMjpgAvi([new Uint8Array(2500).fill(45)], { width:368, height:368 });
  const picture = buildMjpgAvi([new Uint8Array(2500).fill(81)], { width:368, height:368 });
  const gallery = { files:new Map([['MOAKIT.AVI', old]]), skipFile:true };
  await assert.rejects(uploadExpression(transferringBadge(picture, undefined, gallery).device,
    () => picture, () => {}, new AbortController().signal), /MOAKIT2\.AVI.*확인하지 못했어요/);
  assert.deepEqual([...gallery.files], [['MOAKIT.AVI', old]]);
});

test('a newly listed but truncated picture never replaces the previous picture', async () => {
  const old = buildMjpgAvi([new Uint8Array(2500)], { width:368, height:368 });
  const gallery = { files:new Map([['MOAKIT.AVI', old]]), storedBytes:old.slice(0, 80) };
  await assert.rejects(uploadExpression(transferringBadge(old, undefined, gallery).device,
    () => old, () => {}, new AbortController().signal), /저장된 파일.*달라요/);
  assert.deepEqual(gallery.files.get('MOAKIT.AVI'), old);
});

test('a slow album index is allowed to catch up when file readback is unavailable', async () => {
  const old = buildMjpgAvi([new Uint8Array(2500)], { width:368, height:368 });
  const gallery = { files:new Map([['MOAKIT.AVI', old]]), hiddenListings:1, noReadback:true };
  const {name, cleanupIncomplete, removed} = await uploadExpression(transferringBadge(old, undefined, gallery).device,
    () => old, () => {}, new AbortController().signal);
  assert.equal(gallery.hiddenListings, 0);
  assert.deepEqual(gallery.files.get(name), old);
  assert.deepEqual(gallery.files.get('MOAKIT.AVI'), old);
  assert.equal(removed, 0);
  assert.equal(cleanupIncomplete, true);
});

test('when directory browsing is unavailable only a matching readback confirms the picture', async () => {
  const file = Uint8Array.from({length:12000}, (_, i) => i % 247);
  const gallery = { files:new Map(), noDirectory:true };
  const upload = () => uploadExpression(transferringBadge(file, undefined, gallery).device,
    () => file, () => {}, new AbortController().signal);
  const {name} = await upload();
  assert.deepEqual(gallery.files.get(name), file);
  gallery.noReadback = true;
  await assert.rejects(upload(), /확인하지 못했어요/);
});

for (const [stall,code] of [[7,'S07'],[0x21,'S21'],[0x27,'S27'],[0x1b,'S1B'],[0x1d,'S1D']]) {
  test('lost initial response '+code+' reconnects with one complete file and no misleading zero',async t=>{
    t.mock.timers.enable({apis:['setTimeout']});
    const file=new Uint8Array(13000).fill(41),stages=[];
    const {device,sessions}=transferringBadge(file,undefined,{files:new Map(),stall});
    let encodes=0;
    const result=uploadExpression(device,async()=>{encodes++;return file;},(label,p)=>stages.push([label,p]),new AbortController().signal);
    for (const ms of [50,12001,600,50]) {
      await new Promise(setImmediate);t.mock.timers.tick(ms);
    }
    assert.ok((await result).retried);
    assert.equal(sessions.length,2);
    assert.equal(sessions[0].offset,0);
    assert.deepEqual(sessions[1].bytes,file);
    assert.ok(stages.some(([label])=>label.includes(code)));
    assert.ok(!stages.some(([,percent])=>percent===0));
    assert.equal(encodes,1);
  });
}
test('two unanswered storage queries leave the previous artwork alone and identify S07', async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const file=new Uint8Array(7000),files=new Map([['MOAKIT.AVI',file]]);
  const {device,sessions}=transferringBadge(file,undefined,{files,stall:7,stalls:2});
  const outcome=assert.rejects(uploadExpression(device,async()=>file,()=>{},new AbortController().signal),/S07/);
  for(const ms of [50,12001,600,50,12001]){
    await new Promise(setImmediate);t.mock.timers.tick(ms);
  }
  await outcome;
  assert.equal(sessions.length,2);
  assert.deepEqual([...files.keys()],['MOAKIT.AVI']);
});

test('an explicit file size rejection identifies S1B and never reconnects', async () => {
  const file=new Uint8Array(13000), files=new Map([['MOAKIT.AVI',file]]);
  const {device,sessions}=transferringBadge(file,undefined,{files,deny:0x1b});
  await assert.rejects(uploadExpression(device,async()=>file,()=>{},new AbortController().signal),/거절.*S1B/);
  assert.equal(sessions.length,1);
  assert.deepEqual([...files.keys()],['MOAKIT.AVI']);
});

for (const failAt of [0,490,1960]) {
  test('E01-1 after '+failAt+' bytes stops the range immediately and sends a fresh, smaller weather movie once', async () => {
    const original=new Uint8Array(68000).fill(1), smaller=new Uint8Array(31000).fill(2);
    const files=new Map([['OTHER.AVI',new Uint8Array([3])]]);
    const {device,sessions}=transferringBadge(original,undefined,{files,smaller,failAt});
    const stages=[];
    const result=await uploadExpression(device,()=>original,label=>stages.push(label),
      new AbortController().signal,()=>smaller);
    assert.equal(sessions.length,2);
    assert.equal(sessions[0].offset,failAt);
    assert.equal(sessions[0].committed,false);
    assert.equal(sessions[1].committed,true);
    assert.notEqual(sessions[0].temporary,sessions[1].temporary);
    assert.ok(sessions[1].maxFragment<=20);
    assert.ok(result.retried && result.reduced);
    assert.equal(result.byteLength,smaller.length);
    assert.deepEqual(files.get(result.name),smaller);
    assert.equal(files.size,2);
    assert.ok(stages.some(label=>label.includes('E01-1')));
  });
}

test('late E01-1 followed by confirmed absence permits one smaller file under a spare name',async()=>{
  const original=new Uint8Array(9000),smaller=new Uint8Array(6800).fill(39);
  const gallery={files:new Map(),smaller,saveReasons:[1,0]};
  const {device,sessions}=transferringBadge(original,undefined,gallery);
  const result=await uploadExpression(device,()=>original,()=>{},new AbortController().signal,()=>smaller);
  assert.notEqual(sessions[0].name,sessions[1].name);
  assert.equal(sessions.length,2);
  assert.deepEqual([...gallery.files],[[result.name,smaller]]);
});

for (const noDirectory of [false,true]) {
  test('E01-1 with '+(noDirectory?'inaccessible':'occupied')+' final name blocks another write',async()=>{
    const original=new Uint8Array(9000),smaller=new Uint8Array(6800).fill(39);
    const gallery={files:new Map(),smaller,saveReasons:[1,0],noDirectory};
    const {device,sessions}=transferringBadge(original,(kind,s)=>{
      if (kind==='naming'&&!noDirectory) gallery.files.set(s.name,s.bytes.slice());
    },gallery);
    await assert.rejects(uploadExpression(device,()=>original,()=>{},new AbortController().signal,()=>smaller),/E01-1.*최종 저장.*중복/);
    assert.equal(sessions.length,2);
    assert.equal(sessions[1].temporary,undefined);
    assert.equal(gallery.files.size,noDirectory ? 0 : 1);
  });
}

test('two E01-1 responses show the write stage and leave the old project untouched',async()=>{
  const original=new Uint8Array(68000),smaller=new Uint8Array(9800);
  const old=buildMjpgAvi([new Uint8Array(2000)],{width:368,height:368});
  const files=new Map([['MOAKIT.AVI',old]]);
  const {device,sessions}=transferringBadge(original,undefined,{files,smaller,failAt:490,failCount:2});
  await assert.rejects(uploadExpression(device,()=>original,()=>{},new AbortController().signal,()=>smaller),/E01-1 · 전송 중 5%/);
  assert.equal(sessions.length,2);
  assert.deepEqual([...files],[['MOAKIT.AVI',old]]);
});

test('a late directory entry after E01-1 cancels the second write before metadata',async()=>{
  const file=new Uint8Array(9000),gallery={files:new Map(),saveReasons:[1,0]};
  const {device,sessions}=transferringBadge(file,(kind,s)=>{
    if(kind==='naming'){
      gallery.files.set(s.name,file);
      gallery.delayedName=s.name;
    }
  },gallery);
  await assert.rejects(uploadExpression(device,()=>file,()=>{},new AbortController().signal,
    ()=>file.slice(0,6000)),/최종 저장.*중복/);
  assert.equal(sessions[1].temporary,undefined);
  assert.equal(gallery.files.size,1);
});

test('cancel after E01-1 prevents retrying and preserves the old media',async()=>{
  const original=new Uint8Array(68000), stop=new AbortController();
  const {device,sessions}=transferringBadge(original,undefined,{files:new Map(),failAt:490});
  await assert.rejects(uploadExpression(device,()=>original,label=>{
    if(label.includes('E01-1')) stop.abort();
  },stop.signal,()=>assert.fail('canceled upload')), {name:'AbortError'});
  assert.equal(sessions.length,1);
  assert.equal(sessions[0].committed,false);
});

test('a link dropped while starting badge authentication gets one fresh connection and approval', async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const file = new Uint8Array(13000).fill(14);
  const {device,sessions} = transferringBadge(file);
  let prepared = 0;
  const stages = [];
  const run = uploadExpression(device,()=>{prepared++;return file;},stage=>{
    stages.push(stage);
    if (stage==='배지 인증 중') device.gatt.disconnect();
  },new AbortController().signal);
  for (const ms of [2000,50]) {await new Promise(setImmediate);t.mock.timers.tick(ms);}
  assert.ok((await run).retried);
  assert.equal(prepared,1);
  assert.equal(sessions.length,2);
  assert.equal(sessions[0].temporary,undefined);
  assert.deepEqual(sessions[1].bytes,file);
  assert.ok(stages.some(s=>s.includes('배지 인증 중 연결이 끊겼어요')));
  assert.ok(!stages.some(s=>s.includes('가까이')));
});

for (const failAgain of [false,true]) {
  test('E01-1 followed by a lost reconnection '+(failAgain?'keeps both error stages':'can finish the one smaller file'),async t=>{
    t.mock.timers.enable({apis:['setTimeout']});
    const original=new Uint8Array(13000), smaller=new Uint8Array(6400).fill(7);
    const files=new Map(),{device,sessions}=transferringBadge(original,undefined,{files,smaller,failAt:490});
    const run=uploadExpression(device,()=>original,stage=>{
      if(stage.endsWith('배지 인증 중') && (sessions.length===2 || (failAgain && sessions.length===3))) device.gatt.disconnect();
    },new AbortController().signal,()=>smaller);
    const complete=failAgain ? assert.rejects(run,e=>/E01-1.*배지 인증 중 연결이 끊겼어요/.test(e.message) && !e.message.includes('가까이')) : run;
    for (const ms of [50,1800,2000,50]) {await new Promise(setImmediate);t.mock.timers.tick(ms);}
    const result=await complete;
    assert.equal(sessions.length,3);
    assert.equal(sessions[0].offset,490);
    assert.equal(sessions[1].temporary,undefined);
    if (failAgain) {
      assert.equal(sessions[2].temporary,undefined);
      assert.equal(files.size,0);
    } else {
      assert.ok(result.reduced && result.retried);
      assert.deepEqual([...files],[[result.name,smaller]]);
    }
  });
}

test('canceling a pause after a service disconnect does not reconnect or start binding',async()=>{
  const stop=new AbortController();
  const {device,sessions}=transferringBadge(new Uint8Array(6000));
  let attempts=0;
  device.gatt.getPrimaryService=async()=>{attempts++;throw new DOMException('link down','NetworkError');};
  await assert.rejects(uploadExpression(device,()=>assert.fail('unexpected encode'),stage=>{
    if(stage.includes('잠시 후')) stop.abort();
  },stop.signal),{name:'AbortError'});
  assert.equal(attempts,1);
  assert.equal(sessions.length,0);
});

test('an old disconnect event cannot abort a newly connected badge',async()=>{
  const file=new Uint8Array(6600), {device,sessions}=transferringBadge(file);
  const outcome=await uploadExpression(device,()=>file,stage=>{
    if (stage==='배지 인증 중') device.dispatchEvent(new Event('gattserverdisconnected'));
  },new AbortController().signal);
  assert.equal(outcome.byteLength,file.length);
  assert.equal(sessions.length,1);
});

test('a canceled connect resolving late does not disconnect the new session',async()=>{
  const file=new Uint8Array(6600), {device,sessions}=transferringBadge(file);
  const stop=new AbortController(), first=Promise.withResolvers();
  const connect=device.gatt.connect;
  device.gatt.connect=()=>first.promise;
  const canceled=uploadExpression(device,()=>file,()=>{},stop.signal);
  stop.abort();
  await assert.rejects(canceled,{name:'AbortError'});
  device.gatt.connect=connect;
  const outcome=await uploadExpression(device,()=>file,stage=>{
    if (stage==='배지 인증 중') first.resolve(device.gatt);
  },new AbortController().signal);
  assert.equal(outcome.byteLength,file.length);
  assert.equal(sessions.length,1);
});

test('a second data loss is not blamed on distance and does not trigger another upload',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const file=new Uint8Array(86000), {device,sessions}=transferringBadge(file,(kind,s,n,peer)=>{
    if (kind==='data' && s.offset===980) peer.gatt.disconnect();
  });
  const result=assert.rejects(uploadExpression(device,()=>file,()=>{},new AbortController().signal),
    e=>/파일 전송 중 연결이 끊겼어요.*1%/.test(e.message) && !e.message.includes('가까이'));
  for(const ms of [50,600,50]){await new Promise(setImmediate);t.mock.timers.tick(ms);}
  await result;
  assert.equal(sessions.length,2);
  assert.ok(!sessions.some(s=>s.committed));
});
