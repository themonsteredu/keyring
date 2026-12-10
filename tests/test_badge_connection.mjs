import assert from 'node:assert/strict';
import test from 'node:test';
import { uploadExpression } from '../web/badge/bluetooth.mjs';
import { command, frameReader, normalRequest } from '../web/badge/protocol.mjs';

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
  return { device, notify, media, operations };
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
