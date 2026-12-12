// E01 normal service and RCSP media transfer. See vendor/NOTICE.txt.
import { artworkNames } from './artwork.mjs';
export const u16 = (value) => [value >>> 8 & 255, value & 255];
export const u32 = (value) => [value >>> 24, value >>> 16 & 255, value >>> 8 & 255, value & 255];
export const read16 = (b, i) => b[i] * 256 + b[i + 1];
const little16 = (b, i) => b[i] + b[i + 1] * 256;

export function crc16(bytes, crc = 0) {
  for (const value of bytes) {
    crc ^= value << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = ((crc << 1) ^ ((crc & 0x8000) ? 0x1021 : 0)) & 0xffff;
    }
  }
  return crc;
}

export function bindPayload(now = Date.now()) {
  const timestamp = Array.from({ length: 6 }, (_, n) => Math.floor(now / 256 ** n) & 255);
  return [2, ...timestamp, ...timestamp];
}

export function normalRequest(op, payload, seq) {
  const body = [(seq & 15) << 3 | 6, op, payload.length & 255, payload.length >>> 8, ...payload];
  return Uint8Array.of(0x9e, body.reduce((sum, b) => sum + b, 0) & 255, ...body);
}

export function command(op, seq, payload, reply = true) {
  return Uint8Array.of(0xfe, 0xdc, 0xba, reply ? 0xc0 : 0x80, op, ...u16(payload.length + 1), seq, ...payload, 0xef);
}

export function response(op, seq, payload = []) {
  return Uint8Array.of(0xfe, 0xdc, 0xba, 0, op, ...u16(payload.length + 2), 0, seq, ...payload, 0xef);
}

// Each notification characteristic has its own stream. BLE notifications can
// split a header or contain the tail of one message and the next full message.
export function frameReader(normal) {
  const prefix = normal ? [0x9e] : [0xfe, 0xdc, 0xba];
  let pending = [];
  return (fragment) => {
    pending.push(...fragment);
    const messages = [];
    while (pending.length >= prefix.length) {
      if (!prefix.every((byte, i) => pending[i] === byte)) {
        pending.shift();
        continue;
      }
      const head = normal ? 6 : 7;
      if (pending.length < head) break;
      const length = normal ? little16(pending, 4) : read16(pending, 5);
      if (length > 4096) {
        pending.shift();
        continue;
      }
      const end = head + length + (normal ? 0 : 1);
      if (pending.length < end) break;
      const frame = pending.splice(0, end);
      if (normal) {
        const sum = frame.slice(2).reduce((a, b) => a + b, 0);
        if ((sum & 255) === frame[1]) messages.push({ op: frame[3], data: frame.slice(6) });
      } else {
        const request = Boolean(frame[3] & 0x80);
        if (frame[end - 1] !== 0xef || length < (request ? 1 : 2)) continue;
        messages.push({ op: frame[4], request, status: request ? null : frame[7],
          seq: frame[request ? 7 : 8], data: frame.slice(request ? 8 : 9, -1) });
      }
    }
    return messages;
  };
}

export function pictureSize(info) {
  if (info.length !== 13 || info[0] !== 1) throw new Error('E01 화면 정보를 확인하지 못했어요.');
  const width = little16(info, 5);
  const height = little16(info, 7);
  if (width !== height || width < 32 || width > 1024) throw new Error('이 배지의 원형 화면 크기를 확인해 주세요.');
  return { width, height };
}

function storageHandle(info) {
  for (let i = 1; i + 2 <= info.length;) {
    const length = info[i];
    const end = i + 1 + length;
    if (!length || end > info.length) break;
    if (info[i + 1] === 2 && length >= 14 && (info[i + 2] & 4)) return info.slice(i + 11, i + 15);
    i = end;
  }
  throw new Error('배지의 사진 저장 공간을 열 수 없어요.');
}

export function mediaFileNames() {
  const value = crypto.getRandomValues(new Uint32Array(1))[0];
  const stem = 'M' + value.toString(16).padStart(8, '0').slice(-7).toUpperCase();
  return { temporary: stem + '.TMP' };
}

// Track acknowledged requests as ranges: some badges re-read their header.
function addCoveredRange(ranges, start, end) {
  const merged = [];
  for (const range of [...ranges, [start,end]].sort((a,b) => a[0]-b[0])) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push(range.slice());
  }
  return merged;
}

export class FileChecksumError extends Error {}

// Only an explicit negative finish is a write rejection. Missing responses
// after a filename are ambiguous and must never take this recovery path.
export class FileWriteError extends Error {
  constructor(written, total, proposed) {
    const percent = Math.floor(100 * written / total);
    const stage = proposed.size ? '최종 저장' : !written ? '파일 준비' :
      written === total ? '파일 확인' : '전송 중 ' + (percent ? percent + '%' : '1% 미만');
    super('배지가 파일을 쓰지 못했어요. (E01-1 · ' + stage + ') ' +
      (proposed.size ? '배지 앨범과 남은 공간을 확인해 주세요.' : 'USB를 분리하고 배지를 껐다 켜 주세요.'));
    this.name = 'FileWriteError';
    this.proposed = [...proposed.values()];
  }
}

export async function sendFile(io, bytes, progress, names = mediaFileNames(), checkpoint = {}) {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0 || bytes.length > 8 * 1024 * 1024) {
    throw new Error('배지에 담을 그림의 크기를 확인해 주세요.');
  }
  let seq = 0;
  const next = io.nextSequence || (() => seq++ & 255);
  const proposed = new Map();
  const writeFailed = p => p.request && p.op === 0x1c && p.data[0] === 1;
  async function rejectWrite(packet, written) {
    await io.write(response(packet.op, packet.seq));
    throw new FileWriteError(written, bytes.length, proposed);
  }
  async function exchange(op, payload) {
    const id = next();
    await io.write(command(op, id, payload));
    const reply = await io.take((m) => (!m.request && m.op === op && m.seq === id) ||
      (op === 0x1b && writeFailed(m)));
    if (writeFailed(reply)) return rejectWrite(reply, 0);
    if (reply.status !== 0) throw new Error('배지가 전송을 거절했어요. 저장 공간과 연결을 확인해 주세요.');
    return reply.data;
  }

  io.onSetup?.('S07', '배지 저장공간 확인 중');
  const handle = storageHandle(await exchange(0x07, [0xff,0,0,0,4]));
  io.onSetup?.('S0C', '기존 앨범 확인 중');
  const occupied = new Set(await io.inspectGallery?.(handle));
  const candidates = artworkNames.filter(name => !occupied.has(name));
  // Some firmware asks again when a proposed filename exists. A retry of the
  // same notification keeps its original response. Never overwrite a listed file.
  if (!candidates.length) throw new Error('이전 작품 정리가 필요해요. USB로 키링의 BAG 폴더에 저장해 주세요.');
  io.onSetup?.('S21', '파일 전송 준비 중');
  await exchange(0x21, [0]);
  io.onSetup?.('S27', '배지의 저장 방식 확인 중');
  const capabilities = await exchange(0x27, [0,...handle,1]);
  const usesCRC = capabilities.at(-1) === 1;
  const tempName = new TextEncoder().encode(names.temporary);
  io.onSetup?.('S1B', '배지에 파일 크기를 알리는 중');
  const start = await exchange(0x1b, [...u32(bytes.length), ...u16(crc16(bytes)), ...tempName, 0]);
  const chunkSize = read16(start, 0);
  if (!Number.isInteger(chunkSize) || chunkSize < 1 || chunkSize > 4096) throw new Error('배지에서 전송 크기를 확인하지 못했어요.');

  io.onSetup?.('S1D', '배지의 첫 데이터 요청 대기 중');
  const writeData = io.writeData || ((data) => io.write(data));
  const previous = checkpoint.file === bytes && checkpoint.temporary === names.temporary ? checkpoint.ranges : [];
  Object.assign(checkpoint, { file:bytes, temporary:names.temporary, ranges:[] });
  let covered = [];
  let coveredBytes = 0;
  let firstRange = true;
  let finalName;
  let complete = false;
  for (;;) {
    const packet = await io.take((p) => p.request && [0x1d,0x20,0x1c,0x1e].includes(p.op));
    if (packet.op === 0x1e) {
      await io.write(response(packet.op, packet.seq));
      throw new Error('키링이 ' + Math.floor(100 * coveredBytes / bytes.length) + '%에서 전송을 중단했어요. USB로 BAG 폴더에 저장할 수 있어요.');
    }
    if (packet.op === 0x1c) {
      if (writeFailed(packet)) return rejectWrite(packet, coveredBytes);
      await io.write(response(packet.op, packet.seq));
      const reason = packet.data[0];
      if (reason !== 0) {
        const messages = { 2:'받은 데이터가 파일 범위를 벗어났어요', 3:'받은 파일의 검사값이 달라요' };
        const message = '키링에서 저장을 마치지 못했어요. ' + (messages[reason] || '키링이 저장을 확인하지 않았어요') +
          (reason === undefined ? '.' : ' (E01-' + reason + ').') + ' USB로 BAG 폴더에 저장할 수 있어요.';
        throw reason === 3 ? new FileChecksumError(message) : new Error(message);
      }
      if (!finalName || !complete) throw new Error('파일 이름과 전체 전송을 확인하기 전에 저장 응답이 왔어요. 키링 앨범을 확인해 주세요.');
      return finalName;
    }
    if (packet.op === 0x20) {
      if (!complete) throw new Error('파일 전체를 보내기 전에 배지가 저장을 요청했어요. 이전 작품을 확인해 주세요.');
      io.onNaming?.();
      if (!proposed.has(packet.seq)) {
        const candidate = candidates[proposed.size];
        if (!candidate) throw new Error('키링이 새 작품의 파일 이름을 받을 수 없어요. USB로 BAG 폴더에 저장해 주세요.');
        proposed.set(packet.seq, candidate);
      }
      finalName = proposed.get(packet.seq);
      const name = new TextEncoder().encode(finalName);
      await io.write(response(packet.op, packet.seq, [...name, 0, 0]));
      continue;
    }
    const request = packet.data;
    if (request.length < 7 || request[0] !== 0) throw new Error('배지의 전송 요청을 읽지 못했어요.');
    const length = read16(request, 1);
    const startByte = read16(request, 3) * 65536 + read16(request, 5);
    if (!length || startByte >= bytes.length) throw new Error('배지가 요청한 그림 범위를 확인할 수 없어요.');
    const end = Math.min(startByte + length, bytes.length);
    if (firstRange) {
      firstRange = false;
      // The device can restart from zero, restore a prefix from its temporary
      // file, or request just the deferred header after retaining the whole body.
      const headerOnly = startByte === 0 && end === chunkSize &&
        previous.some(([lo, hi]) => lo <= chunkSize && hi === bytes.length);
      covered = headerOnly ? previous : previous.filter(([lo]) => lo < startByte)
        .map(([lo, hi]) => [lo, Math.min(hi, startByte)]);
    }
    for (let pos = startByte, part = 0; pos < end; pos += chunkSize, part++) {
      // A rejection can arrive while a range is still being written.
      // Stop at a complete RCSP frame instead of sending the rest of the range.
      const failure = io.takePending?.(writeFailed);
      if (failure) return rejectWrite(failure, coveredBytes);
      const block = bytes.subarray(pos, Math.min(pos + chunkSize, end));
      const checksum = usesCRC ? u16(crc16(block)) : [];
      await writeData(command(1, next(), [0x1d, part & 255, ...checksum, ...block], false));
      covered = addCoveredRange(covered, pos, pos + block.length);
      checkpoint.ranges = covered;
      const total = covered.reduce((sum, [lo, hi]) => sum + hi - lo, 0);
      if (total > coveredBytes) {
        coveredBytes = total;
        io.onNewBytes?.(total,bytes.length);
      }
    }
    complete = coveredBytes === bytes.length;
    progress(Math.floor(100 * coveredBytes / bytes.length));
  }
}
