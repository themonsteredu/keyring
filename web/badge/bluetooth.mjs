import { BadgeAuth } from './vendor/jl-auth.mjs';
import { bindPayload, command, FileChecksumError, FileWriteError, frameReader, mediaFileNames, normalRequest, pictureSize, sendFile } from './protocol.mjs';
import { createGallery } from './gallery.mjs';

const uuid = (suffix) => 'c2e6fd' + suffix + '-e966-1000-8000-bef9c223df6a';
const services = [uuid('00'), 0xfd00, 0xae00];
const stageTimeout = 18000;
const approvalTimeout = 30000;
const activityTimeout = 240000;
const firstRequestTimeout = 12000;
const requestTimeout = 60000;
const saveTimeout = 90000;
const payloadSizes = [244, 128, 64, 32, 20];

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
  // A GATT call can synchronously dispatch a disconnect and then return a
  // rejected promise. Always observe the native operation, even when canceled.
  if (signal.aborted) {
    Promise.resolve(promise).catch(() => {});
    return Promise.reject(signal.reason);
  }
  let timer, cancel;
  const stopped = new Promise((_, reject) => {
    cancel = () => reject(signal.reason || new Error('연결이 끊겼어요.'));
    timer = setTimeout(() => reject(new DOMException(timeoutMessage || '배지 응답을 기다리다 연결이 끝났어요. 배지를 깨우고 다시 보내 주세요.', 'TimeoutError')), timeout);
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
  function takePending(match) {
    const i = queue.findIndex(match);
    if (i >= 0) return queue.splice(i, 1)[0];
  }
  return {
    takePending,
    clear() { queue.length = 0; },
    drain(match) {
      const found = queue.filter(match);
      for (let i = queue.length - 1; i >= 0; i--) if (match(queue[i])) queue.splice(i, 1);
      return found;
    },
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
      const pending = takePending(match);
      if (pending) return pending;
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
  // Keep pairing, authentication and storage commands on baseline ATT writes.
  for (let i = 0; i < bytes.length; i += 20) {
    signal.throwIfAborted?.();
    if (signal.aborted) throw signal.reason;
    await abortable(send.call(characteristic, bytes.subarray(i, i + 20)), signal);
  }
}

// The RCSP file block size and the ATT write size are independent.
// Only payloads requested by the badge reach this writer. Keep one write in
// flight so that the receiver sees the same byte stream at every ATT size.
export function createPayloadWriter(characteristic, signal, conservative = false) {
  const confirmed = characteristic.properties.write && characteristic.writeValueWithResponse;
  const unconfirmed = characteristic.properties.writeWithoutResponse && characteristic.writeValueWithoutResponse;
  const send = confirmed || unconfirmed;
  let ceiling = conservative ? 20 : payloadSizes[0];
  let observed = 20;
  let triedLargeWrite = false;
  return {
    observeNotification(length) {
      // A single notification on AE02 gives a lower bound on this connection's
      // ATT payload. A write command has no ATT response to report truncation.
      observed = Math.max(observed, length);
    },
    get triedLargeWrite() { return triedLargeWrite; },
    async write(bytes) {
      if (!send) return writeBytes(characteristic, bytes, signal);
      for (let offset = 0; offset < bytes.length;) {
        if (signal.aborted) throw signal.reason;
        const limit = confirmed ? ceiling : Math.min(ceiling, observed);
        const count = Math.min(limit, bytes.length - offset);
        if (count > 20) triedLargeWrite = true;
        try {
          await abortable(send.call(characteristic, bytes.subarray(offset, offset + count)), signal);
        } catch (error) {
          // Only a definite rejection permits retrying the same offset.
          const sizeRejected = error.name === 'InvalidModificationError' ||
            /invalid (?:attribute |value )*(?:length|size)|attribute (?:is )?not long/i.test(error.message) ||
            (confirmed && error.name === 'NotSupportedError');
          if (signal.aborted || count <= 20 || !sizeRejected) throw error;
          ceiling = payloadSizes.find(size => size < count);
          continue;
        }
        offset += count;
      }
    }
  };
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

// A previous, slow connect() must not tear down a newer session.
const connectionOwners = new WeakMap();

class SetupDisconnected extends Error {
  constructor(stage, cause) {
    super(stage + ' 중 연결이 끊겼어요. 배지 화면을 켜고 다른 앱의 배지 연결을 종료해 주세요.', {cause});
    this.stage = stage;
  }
}

class InterruptedTransfer extends Error {
  constructor(percent, cause, useSmallWrites, setup, sentBytes) {
    const waiting = setup && !sentBytes;
    const progress = percent ? percent + '%' : '1% 미만';
    super(waiting
      ? '배지에서 응답이 없어요. ' + setup.label + ' (' + setup.code + '). USB 케이블을 빼고 배지를 다시 켠 뒤 보내 주세요.'
      : '파일 전송 중 연결이 끊겼어요. (' + progress + ') 배지 화면을 켜고 다른 앱의 배지 연결을 종료해 주세요.', { cause });
    this.setup = waiting ? setup : null;
    this.useSmallWrites = useSmallWrites;
  }
}

export function uploadExpression(device, makeMedia, onStage, signal, makeSmaller) {
  const upload = () => updateArtwork(device, makeMedia, onStage, signal, makeSmaller);
  return device.id && globalThis.navigator?.locks
    ? navigator.locks.request('e01-update:' + device.id, {signal}, upload) : upload();
}

async function updateArtwork(device, makeMedia, onStage, signal, makeSmaller) {
  const transfer = { names:mediaFileNames(), checkpoint:{} };
  let prepared, preparedSize;
  let reopened = false;
  // Share one extra connection attempt across the entire operation, including
  // an E01-1 retry. This never replays a file or skips approval/authentication.
  async function send(prepare, notify, conservative = false) {
    try {
      return await transferOnce(device, prepare, notify, signal, transfer, conservative);
    } catch (error) {
      if (signal.aborted || reopened || !(error instanceof SetupDisconnected)) throw error;
      reopened = true;
      notify(error.stage + ' 중 연결이 끊겼어요. 잠시 후 같은 배지에 다시 연결해요');
      await abortable(new Promise(resolve => setTimeout(resolve, 2000)), signal);
      const reconnect = (stage, percent) => notify('재연결 · ' + stage, percent);
      const result = await transferOnce(device, prepare, reconnect, signal, transfer, conservative);
      return {...result, retried:true};
    }
  }
  async function mediaFor(size, attemptSignal) {
    if (!prepared || size.width !== preparedSize.width || size.height !== preparedSize.height) {
      const bytes = await makeMedia(size, attemptSignal);
      attemptSignal.throwIfAborted();
      if (prepared) transfer.names = mediaFileNames();
      prepared = bytes;
      preparedSize = size;
    }
    return prepared;
  }
  try {
    return await send(mediaFor, onStage);
  } catch (error) {
    const rejectedFile = error instanceof FileChecksumError;
    const reduce = error instanceof FileWriteError && typeof makeSmaller === 'function';
    if (signal.aborted || (!reduce && !rejectedFile && !(error instanceof InterruptedTransfer))) throw error;
    if (reduce) {
      // A different movie may not reuse a temporary file or any acknowledged
      // byte ranges from the original. The second session gets one try only.
      transfer.names = mediaFileNames();
      transfer.checkpoint = {};
      transfer.failedNames = error.proposed;
      onStage('배지 저장 실패 (E01-1) · 용량을 줄여 한 번 다시 연결해요');
    } else if (rejectedFile) {
      transfer.names = mediaFileNames();
      onStage('받은 데이터가 달라서 키링이 저장을 중단했어요. 작은 단위로 한 번 다시 보내요');
    } else if (error.setup) {
      onStage('첫 전송을 시작하지 못했어요 (' + error.setup.code + '). 같은 배지에 한 번 다시 연결해요');
    } else {
      onStage('중간에 연결이 끊겼어요. 같은 키링에 다시 연결해서 필요한 부분을 보내요');
    }
    await abortable(new Promise(resolve => setTimeout(resolve, reduce ? 1800 : 600)), signal);
    const retryStage = (stage, percent) => onStage('재전송 · ' + stage, percent);
    try {
      const result = await send(reduce ? makeSmaller : mediaFor, retryStage,
        reduce || rejectedFile || error.useSmallWrites);
      return { ...result, retried: true, reduced: reduce };
    } catch (retryError) {
      if (!reduce || signal.aborted || retryError.message?.includes('E01-1')) throw retryError;
      const detail = retryError.name === 'NotFoundError' ? '배지의 전송 기능을 찾지 못했어요.' : retryError.message;
      throw new Error('저장 실패(E01-1) 후 재시도 · ' + detail, {cause:retryError});
    }
  }
}

async function transferOnce(device, makeMedia, onStage, externalSignal, transfer, conservative = false) {
  const stop = new AbortController();
  const signal = stop.signal;
  const cancel = () => stop.abort(externalSignal.reason || new Error('전송을 취소했어요.'));
  let bindCode = '', setupStage = '블루투스 연결';
  const lost = () => {
    // A queued disconnect from the previous session can arrive after connect.
    if (device.gatt?.connected) return;
    if (bindCode) stop.abort(new Error('전송 승인 중 연결이 끊겼어요. 배지 화면을 켜고 다시 보내 주세요. (' + bindCode + ')'));
    else if (setupStage) stop.abort(new SetupDisconnected(setupStage));
    else stop.abort(new DOMException('배지 연결이 끊겼어요.', 'NetworkError'));
  };
  const subscriptions = [];
  const normal = inbox(signal);
  const media = inbox(signal);
  let receiveAuth = null;
  let mediaModeRequested = false;
  let succeeded = false;
  let idleTimer;
  function markProgress() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => stop.abort(new DOMException('전송 진행이 멈췄어요. 배지 연결을 확인해 주세요.', 'TimeoutError')), activityTimeout);
  }
  markProgress();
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
    signal.throwIfAborted();
    onStage('배지 연결 중');
    if (!device.gatt) throw new Error('이 기기에서 블루투스 배지에 연결할 수 없어요.');
    connectionOwners.set(device, signal);
    const connecting = device.gatt.connect();
    connecting.then(() => {
      if (signal.aborted && connectionOwners.get(device) === signal && device.gatt.connected) device.gatt.disconnect();
    }, () => {});
    const server = await abortable(connecting, signal);
    setupStage = '배지 기능 확인';
    let normalService;
    try { normalService = await abortable(server.getPrimaryService(uuid('00')), signal); }
    catch (err) {
      if (err.name !== 'NotFoundError') throw err;
      normalService = await abortable(server.getPrimaryService(0xfd00), signal);
    }
    const rcsp = await abortable(server.getPrimaryService(0xae00), signal);
    const normalWrite = await abortable(normalService.getCharacteristic(uuid('02')), signal);
    const mediaWrite = await abortable(rcsp.getCharacteristic(0xae01), signal);
    const payload = createPayloadWriter(mediaWrite, signal, conservative);
    for (const suffix of ['01','03']) {
      const channel = await abortable(normalService.getCharacteristic(uuid(suffix)), signal);
      const parse = frameReader(true);
      await listen(channel, (b) => parse(b).forEach(receiveNormal));
    }
    const mediaRead = await abortable(rcsp.getCharacteristic(0xae02), signal);
    const parseMedia = frameReader(false);
    await listen(mediaRead, (bytes) => {
      payload.observeNotification(bytes.byteLength);
      if (receiveAuth && bytes[0] <= 2) receiveAuth(bytes);
      else parseMedia(bytes).forEach(media.put);
    });
    await bind(normalWrite);
    setupStage = '화면 크기 확인';
    onStage('키링 화면 크기를 확인하는 중');
    normal.clear();
    await writeBytes(normalWrite, normalRequest(0xc6, [1], 1), signal);
    const info = await normal.take((p) => p.op === 0xc7 || (commandAck(p, 0xc6) && p.data[1] !== 0));
    if (info.op === 0xff) throw new Error(`키링에서 화면 정보를 읽지 못했어요. (SC6-${hex(info.data[1])})`);
    const size = pictureSize(info.data);
    setupStage = '영상 준비';
    onStage('원형 화면에 맞추는 중');
    markProgress();
    const file = await abortable(makeMedia(size, signal), signal, activityTimeout, '키링용 영상을 준비하는 데 시간이 오래 걸려요. 인터넷을 확인하고 다시 보내 주세요.');
    setupStage = '전송 모드 전환';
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
    setupStage = '배지 인증';
    onStage('배지 인증 중');
    await authenticate(mediaWrite, device.id || 'E01', signal, (fn) => { receiveAuth = fn; });
    setupStage = '';
    // File control, directory listing and transfer share one RCSP link. Avoid
    // reusing the same request ID for two consecutive storage commands.
    let seq = 0, setup = null;
    const nextSequence = () => seq++ & 255;
    let lastPercent = 0, writingData = false, sentBytes = 0, naming = false;
    function onSetup(code, label) {
      setup = {code, label};
      onStage(label + ' · ' + code);
      markProgress();
    }
    const started = performance.now();
    markProgress();
    const gallery = createGallery({
      nextSequence,
      write: b => writeBytes(mediaWrite, b, signal),
      take: (match, milliseconds) => media.take(match, milliseconds),
      connected: () => !signal.aborted && device.gatt.connected,
      checkConnection(error) { if (signal.aborted || !device.gatt.connected) throw signal.reason || error; },
      onProgress: markProgress,
      drainReadback: () => media.drain(p => p.request && (p.op === 0x24 || (p.op === 1 && p.data[0] === 0x24)))
    }, device.id);
    let finalName;
    try {
      const report = percent => {
        if (percent <= lastPercent) return;
        lastPercent = percent;
        onStage(percent === 100 ? '배지의 저장 확인을 기다리는 중' : '그림 전송 중', percent);
      };
      finalName = await sendFile({
        nextSequence, onSetup, takePending:media.takePending,
        write: (b) => writeBytes(mediaWrite, b, signal),
        inspectGallery: handle => gallery.inspect(handle, transfer.failedNames),
        writeData: (bytes) => {
          if (!writingData) onSetup('W01', '첫 데이터 보내는 중');
          writingData = true;
          return payload.write(bytes);
        },
        onNewBytes: (count, total) => {
          if (!sentBytes) onStage('전송 시작 · ' + Math.ceil(total/1024) + ' KB');
          sentBytes = count;
          report(Math.floor(100 * count / total));
          markProgress();
        },
        onNaming: () => { naming = true; },
        take: (match) => media.take(match, naming || sentBytes === file.byteLength ? saveTimeout : sentBytes ? requestTimeout : firstRequestTimeout)
      }, file, report, transfer.names, transfer.checkpoint);
    } catch (error) {
      const linkInterrupted = error.name === 'NetworkError' || error.name === 'TimeoutError' || !device.gatt.connected;
      if (externalSignal.aborted || error instanceof FileWriteError) throw error;
      if (!linkInterrupted) {
        if (setup && !sentBytes && error.name === 'Error' && !(error instanceof FileChecksumError)) {
          throw new Error(error.message + ' (' + setup.code + ')', {cause:error});
        }
        throw error;
      }
      if (naming || sentBytes === file.byteLength || lastPercent === 100) {
        throw new Error('키링의 마지막 저장 응답을 받지 못했어요. 키링 앨범에서 방금 보낸 표정을 확인해 주세요.', { cause: error });
      }
      // Re-open the link once for a lost setup response too. Do not retry
      // explicit refusals, user cancellation, or ambiguous final saves.
      if (!setup) throw error;
      throw new InterruptedTransfer(lastPercent, error, !sentBytes || payload.triedLargeWrite, setup, sentBytes);
    }
    const elapsedMs = performance.now() - started;
    onStage('키링 앨범에서 ' + finalName + ' 저장을 확인하는 중', 100);
    let cleanup;
    try { cleanup = await gallery.retire(finalName, file); }
    catch (error) {
      if (!externalSignal.aborted && !device.gatt.connected) {
        throw new Error('키링 연결이 끊겨 ' + finalName + ' 저장을 확인하지 못했어요. 키링 앨범을 확인해 주세요.', {cause:error});
      }
      throw error;
    }
    succeeded = true;
    return { name: finalName, byteLength: file.byteLength, elapsedMs, ...cleanup };
  } catch (error) {
    if (externalSignal.aborted) throw externalSignal.reason;
    if (setupStage && !bindCode && setupStage !== '영상 준비' && error.name === 'NetworkError' && !signal.aborted) {
      throw new SetupDisconnected(setupStage, error);
    }
    throw error;
  } finally {
    clearTimeout(idleTimer);
    externalSignal.removeEventListener('abort', cancel);
    device.removeEventListener('gattserverdisconnected', lost);
    for (const [channel, handler] of subscriptions) channel.removeEventListener('characteristicvaluechanged', handler);
    if (!signal.aborted) stop.abort(new Error(succeeded ? '전송을 마쳤어요.' : '연결을 종료했어요.'));
    if (device.gatt?.connected) device.gatt.disconnect();
  }
}
