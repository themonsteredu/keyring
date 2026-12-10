import { BadgeAuth } from './vendor/jl-auth.mjs';
import { bindPayload, command, frameReader, normalRequest, pictureSize, sendFile } from './protocol.mjs';

const uuid = (suffix) => 'c2e6fd' + suffix + '-e966-1000-8000-bef9c223df6a';
const services = [uuid('00'), 0xfd00, 0xae00];
const stageTimeout = 18000;
const approvalTimeout = 30000;

const hex = (value) => value.toString(16).toUpperCase().padStart(2, '0');
const commandAck = (packet, op) =>
  packet.op === 0xff && packet.data.length >= 2 && packet.data[0] === op;

export function chooseBadge() {
  return navigator.bluetooth.requestDevice({
    filters: [{ namePrefix: 'E01' }],
    optionalServices: services
  });
}

function abortable(promise, signal, timeout = stageTimeout, timeoutMessage) {
  if (signal.aborted) return Promise.reject(signal.reason);
  let timer, cancel;
  const stopped = new Promise((_, reject) => {
    cancel = () => reject(signal.reason || new Error('연결이 끊겼어요.'));
    timer = setTimeout(() => reject(new Error(timeoutMessage || '배지 응답을 기다리다 연결이 끝났어요. 배지를 깨우고 다시 보내 주세요.')), timeout);
    signal.addEventListener('abort', cancel, { once: true });
  });
  return Promise.race([promise, stopped]).finally(() => {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  });
}

// Buffer notifications that arrive before the GATT write promise resolves.
function inbox(signal) {
  const queue = [];
  let waiter;
  return {
    clear() { queue.length = 0; },
    put(message) {
      if (waiter && waiter.match(message)) {
        const { resolve } = waiter;
        waiter = null;
        resolve(message);
      } else if (queue.length < 128) {
        queue.push(message);
      }
    },
    async take(match, timeout, timeoutMessage) {
      if (signal.aborted) throw signal.reason;
      const i = queue.findIndex(match);
      if (i >= 0) return queue.splice(i, 1)[0];
      try {
        return await abortable(new Promise((resolve) => { waiter = { match, resolve }; }), signal, timeout, timeoutMessage);
      } finally { waiter = null; }
    }
  };
}

async function writeBytes(characteristic, bytes, signal) {
  const withReply = characteristic.properties.write;
  const method = withReply ? characteristic.writeValueWithResponse : characteristic.writeValueWithoutResponse;
  const send = method || characteristic.writeValue;
  if (!send) throw new Error('이 브라우저에서 배지에 쓸 수 없어요.');
  // Web Bluetooth does not expose the negotiated ATT MTU. Reassemble the
  // larger media packets on the badge across standard 20-byte GATT writes.
  for (let i = 0; i < bytes.length; i += 20) {
    signal.throwIfAborted?.();
    if (signal.aborted) throw signal.reason;
    await abortable(send.call(characteristic, bytes.subarray(i, i + 20)), signal);
  }
}

async function authenticate(characteristic, deviceId, signal, setReceiver) {
  const auth = new BadgeAuth();
  const send = (bytes) => writeBytes(characteristic, bytes, signal);
  const early = [];
  // A badge may start its half of the mutual handshake during the reset write.
  setReceiver((bytes) => { if (early.length < 8) early.push(bytes); });
  try {
    await send(command(6, 0, [1]));
    await abortable(new Promise((resolve) => setTimeout(resolve, 50)), signal);
    await abortable(new Promise((resolve, reject) => {
      let outgoing = Promise.resolve();
      const receive = (bytes) => {
        try { auth.handlerAuth(deviceId, bytes.slice().buffer); }
        catch { reject(new Error('배지 인증 응답을 읽지 못했어요.')); }
      };
      setReceiver(receive);
      auth.startAuth(deviceId, {
        onSendData(_id, buffer) {
          if (signal.aborted) return;
          outgoing = outgoing.then(() => send(new Uint8Array(buffer)));
          outgoing.catch(reject);
        },
        onAuthSuccess() { outgoing.then(resolve, reject); },
        onAuthFailed() { reject(new Error('배지 인증에 실패했어요. 다른 앱의 연결을 종료하고 다시 보내 주세요.')); }
      });
      early.forEach(receive);
    }), signal);
  } finally { setReceiver(null); }
}

export async function uploadExpression(device, makeMedia, onStage, externalSignal) {
  const stop = new AbortController();
  const signal = stop.signal;
  const cancel = () => stop.abort(externalSignal.reason || new Error('전송을 취소했어요.'));
  let bindCode = '';
  const lost = () => stop.abort(new Error(bindCode
    ? `승인 전에 키링 연결이 끊겼어요. 키링에서 블루투스 연결 화면을 열고 다시 보내 주세요. (${bindCode})`
    : '배지 연결이 끊겼어요. 가까이 두고 다시 보내 주세요.'));
  const subscriptions = [];
  const normal = inbox(signal);
  const media = inbox(signal);
  let receiveAuth = null;
  let mediaModeRequested = false;
  let succeeded = false;
  const hardLimit = setTimeout(() => stop.abort(new Error('전송 시간이 초과됐어요. 배지 연결을 확인해 주세요.')), 240000);
  externalSignal.addEventListener('abort', cancel, { once: true });
  if (externalSignal.aborted) cancel();
  device.addEventListener('gattserverdisconnected', lost);

  async function listen(characteristic, receive) {
    const handler = (event) => {
      if (signal.aborted) return;
      const v = event.target.value;
      receive(new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice());
    };
    characteristic.addEventListener('characteristicvaluechanged', handler);
    subscriptions.push([characteristic, handler]);
    await abortable(characteristic.startNotifications(), signal);
  }

  function receiveNormal(packet) {
    if (mediaModeRequested && commandAck(packet, 0xdc) && packet.data[1] !== 0) {
      stop.abort(new Error(`키링이 그림 전송 모드를 열지 않았어요. (MDC-${hex(packet.data[1])})`));
      return;
    }
    normal.put(packet);
  }

  async function bind(normalWrite) {
    normal.clear();
    bindCode = 'B61-WAIT';
    onStage('블루투스 연결됨 · 키링에 연결 확인창이 뜨면 승인해 주세요');
    await writeBytes(normalWrite, normalRequest(0x60, bindPayload(), 0), signal);
    const deadline = performance.now() + approvalTimeout;
    for (;;) {
      const remaining = deadline - performance.now();
      const message = `키링의 전송 승인을 확인하지 못했어요. 키링에서 블루투스 연결 화면을 열고 다시 보내 주세요. (${bindCode})`;
      if (remaining <= 0) throw new Error(message);
      const p = await normal.take((p) => p.op === 0x61 || (commandAck(p, 0x60) && p.data[1] !== 0), remaining, message);
      if (p.op === 0xff) {
        throw new Error(`키링이 연결 요청을 거절했어요. 키링의 블루투스 연결 화면을 확인해 주세요. (BFF-${hex(p.data[1])})`);
      }
      if (p.data[0] === 0) {
        bindCode = '';
        return;
      }
      // A non-success notification cannot authorize a transfer. Leave the
      // same request open briefly for explicit approval from the badge.
      bindCode = p.data.length ? `B61-${hex(p.data[0])}` : 'B61-EMPTY';
      onStage(`블루투스 연결됨 · 키링의 전송 승인을 기다리고 있어요 (${bindCode})`);
    }
  }
  try {
    onStage('배지 연결 중');
    if (!device.gatt) throw new Error('이 기기에서 블루투스 배지에 연결할 수 없어요.');
    const connecting = device.gatt.connect();
    connecting.then(() => { if (signal.aborted && device.gatt.connected) device.gatt.disconnect(); }, () => {});
    const server = await abortable(connecting, signal);
    let normalService;
    try { normalService = await abortable(server.getPrimaryService(uuid('00')), signal); }
    catch (err) {
      if (err.name !== 'NotFoundError') throw err;
      normalService = await abortable(server.getPrimaryService(0xfd00), signal);
    }
    const rcsp = await abortable(server.getPrimaryService(0xae00), signal);
    const normalWrite = await abortable(normalService.getCharacteristic(uuid('02')), signal);
    const mediaWrite = await abortable(rcsp.getCharacteristic(0xae01), signal);
    for (const suffix of ['01','03']) {
      const channel = await abortable(normalService.getCharacteristic(uuid(suffix)), signal);
      const parse = frameReader(true);
      await listen(channel, (b) => parse(b).forEach(receiveNormal));
    }
    const mediaRead = await abortable(rcsp.getCharacteristic(0xae02), signal);
    const parseMedia = frameReader(false);
    await listen(mediaRead, (bytes) => {
      if (receiveAuth && bytes[0] <= 2) receiveAuth(bytes);
      else parseMedia(bytes).forEach(media.put);
    });
    await bind(normalWrite);
    onStage('키링 화면 크기를 확인하는 중');
    normal.clear();
    await writeBytes(normalWrite, normalRequest(0xc6, [1], 1), signal);
    const info = await normal.take((p) => p.op === 0xc7 || (commandAck(p, 0xc6) && p.data[1] !== 0));
    if (info.op === 0xff) throw new Error(`키링에서 화면 정보를 읽지 못했어요. (SC6-${hex(info.data[1])})`);
    const size = pictureSize(info.data);
    onStage('원형 화면에 맞추는 중');
    const file = await abortable(makeMedia(size), signal);
    onStage('키링의 그림 전송 모드를 여는 중');
    normal.clear();
    mediaModeRequested = true;
    await writeBytes(normalWrite, normalRequest(0xdc, [0x0c], 2), signal);
    // With a confirmed GATT write some E01 firmware never echoes this mode
    // command. For an unconfirmed write, wait for an explicit badge receipt.
    if (!(normalWrite.properties.write && normalWrite.writeValueWithResponse)) {
      await normal.take((p) => p.op === 0xdc || (commandAck(p, 0xdc) && p.data[1] === 0));
    }
    if (signal.aborted) throw signal.reason;
    onStage('배지 인증 중');
    await authenticate(mediaWrite, device.id || 'E01', signal, (fn) => { receiveAuth = fn; });
    onStage('그림 전송 중', 0);
    await sendFile({
      write: (b) => writeBytes(mediaWrite, b, signal),
      take: media.take
    }, file, (percent) => onStage(percent === 100 ? '배지의 저장 확인을 기다리는 중' : '그림 전송 중', percent));
    succeeded = true;
  } finally {
    clearTimeout(hardLimit);
    externalSignal.removeEventListener('abort', cancel);
    device.removeEventListener('gattserverdisconnected', lost);
    for (const [channel, handler] of subscriptions) channel.removeEventListener('characteristicvaluechanged', handler);
    if (!signal.aborted) stop.abort(new Error(succeeded ? '전송을 마쳤어요.' : '연결을 종료했어요.'));
    if (device.gatt?.connected) device.gatt.disconnect();
  }
}
