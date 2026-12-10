import { BadgeAuth } from './vendor/jl-auth.mjs';
import { bindPayload, command, frameReader, normalRequest, pictureSize, sendFile } from './protocol.mjs';

const uuid = (suffix) => 'c2e6fd' + suffix + '-e966-1000-8000-bef9c223df6a';
const services = [uuid('00'), 0xfd00, 0xae00];
const stageTimeout = 18000;

export function chooseBadge() {
  return navigator.bluetooth.requestDevice({
    filters: [{ namePrefix: 'E01' }],
    optionalServices: services
  });
}

function abortable(promise, signal, timeout = stageTimeout) {
  if (signal.aborted) return Promise.reject(signal.reason);
  let timer, cancel;
  const stopped = new Promise((_, reject) => {
    cancel = () => reject(signal.reason || new Error('연결이 끊겼어요.'));
    timer = setTimeout(() => reject(new Error('배지 응답을 기다리다 연결이 끝났어요. 배지를 깨우고 다시 보내 주세요.')), timeout);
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
    put(message) {
      if (waiter && waiter.match(message)) {
        const { resolve } = waiter;
        waiter = null;
        resolve(message);
      } else if (queue.length < 128) {
        queue.push(message);
      }
    },
    async take(match) {
      const i = queue.findIndex(match);
      if (i >= 0) return queue.splice(i, 1)[0];
      try {
        return await abortable(new Promise((resolve) => { waiter = { match, resolve }; }), signal);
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
  // Start a fresh RCSP session using the normal E01 media handshake.
  await send(command(6, 0, [1]));
  await abortable(new Promise((resolve) => setTimeout(resolve, 50)), signal);
  try {
    await abortable(new Promise((resolve, reject) => {
      let outgoing = Promise.resolve();
      setReceiver((bytes) => {
        try { auth.handlerAuth(deviceId, bytes.slice().buffer); }
        catch { reject(new Error('배지 인증 응답을 읽지 못했어요.')); }
      });
      auth.startAuth(deviceId, {
        onSendData(_id, buffer) {
          if (signal.aborted) return;
          outgoing = outgoing.then(() => send(new Uint8Array(buffer)));
          outgoing.catch(reject);
        },
        onAuthSuccess() { outgoing.then(resolve, reject); },
        onAuthFailed() { reject(new Error('배지 인증에 실패했어요. 다른 앱의 연결을 종료하고 다시 보내 주세요.')); }
      });
    }), signal);
  } finally { setReceiver(null); }
}

export async function uploadExpression(device, makeMedia, onStage, externalSignal) {
  const stop = new AbortController();
  const signal = stop.signal;
  const cancel = () => stop.abort(externalSignal.reason || new Error('전송을 취소했어요.'));
  const lost = () => stop.abort(new Error('배지 연결이 끊겼어요. 가까이 두고 다시 보내 주세요.'));
  const subscriptions = [];
  const normal = inbox(signal);
  const media = inbox(signal);
  let receiveAuth = null;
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
      await listen(channel, (b) => parse(b).forEach(normal.put));
    }
    const mediaRead = await abortable(rcsp.getCharacteristic(0xae02), signal);
    const parseMedia = frameReader(false);
    await listen(mediaRead, (bytes) => {
      if (receiveAuth && bytes[0] <= 2) receiveAuth(bytes);
      else parseMedia(bytes).forEach(media.put);
    });
    async function normalExchange(op, expected, data, seq) {
      await writeBytes(normalWrite, normalRequest(op, data, seq), signal);
      const msg = await normal.take((p) => p.op === expected || (p.op === 0xff && p.data[0] === op && p.data[1] !== 0));
      if (msg.op === 0xff) throw new Error('배지가 연결 요청을 거절했어요.');
      return msg.data;
    }
    const bound = await normalExchange(0x60, 0x61, bindPayload(), 0);
    if (bound[0] !== 0) throw new Error('E01 연결을 승인하지 않았어요.');
    const size = pictureSize(await normalExchange(0xc6, 0xc7, [1], 1));
    onStage('원형 화면에 맞추는 중');
    const file = await abortable(makeMedia(size), signal);
    await normalExchange(0xdc, 0xdc, [0x0c], 2);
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
