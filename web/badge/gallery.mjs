import { artworkNames, isLegacyArtworkName, isStudioVideo } from './artwork.mjs';
import { command, crc16, read16, response, u16, u32 } from './protocol.mjs';

const timeout = 3500;
const headerSize = 5746;
const read32 = (bytes, i) => read16(bytes, i) * 65536 + read16(bytes, i + 2);

function previousNames(deviceId) {
  try {
    const saved = JSON.parse(localStorage.getItem('e01-artwork:' + deviceId));
    if (Array.isArray(saved)) return saved.filter(name => artworkNames.includes(name));
  } catch {}
  return [];
}

function remember(deviceId, names) {
  try { localStorage.setItem('e01-artwork:' + deviceId, JSON.stringify([...new Set(names)])); } catch {}
}

function directoryEntries(bytes) {
  const entries = [];
  for (let i = 0; i < bytes.length;) {
    const length = bytes[i + 7], start = i + 8;
    if (!length || start + length > bytes.length) throw new Error('키링 파일 목록을 읽지 못했어요.');
    const encoding = bytes[i] & 2 ? 'latin1' : 'utf-16le';
    const name = new TextDecoder(encoding).decode(Uint8Array.from(bytes.slice(start, start + length)))
      .replace(/\0+$/, '').toUpperCase();
    entries.push({ name, file:Boolean(bytes[i] & 1), cluster:read32(bytes, i + 1), index:read16(bytes, i + 5) });
    i = start + length;
  }
  return entries;
}

export function createGallery(io, deviceId) {
  const known = previousNames(deviceId);
  let seq = 0, storage, galleryPath, listed = null;
  async function send(op, data) {
    const id = seq++ & 255;
    await io.write(command(op, id, data));
    return id;
  }
  async function request(op, data) {
    const id = await send(op, data);
    return io.take(p => !p.request && p.op === op && p.seq === id, timeout);
  }
  const readFinished = p => p.request && p.op === 0x24 && p.data[0] === 0x80;
  async function drainReadback() {
    for (const part of io.drainReadback()) {
      if (readFinished(part)) await io.write(response(part.op, part.seq));
    }
  }
  async function directory(path) {
    const entries = [];
    for (let first = 1; first <= 65535;) {
      // A folder request returns named records on the data channel, then a stop reason.
      const ack = await request(0x0c, [0, 24, ...u16(first), ...storage, ...u16(4 * path.length), ...path.flatMap(u32)]);
      if (ack.status !== 0) throw new Error('키링에서 파일 목록을 열 수 없어요.');
      const page = [];
      for (;;) {
        const packet = await io.take(p => p.request && (p.op === 0x0d || (p.op === 1 && p.data[0] === 0x0c)), timeout);
        if (packet.op === 0x0d) {
          await io.write(response(packet.op, packet.seq));
          if (![0, 1].includes(packet.data[0])) throw new Error('키링에서 폴더를 읽지 못했어요.');
          entries.push(...page);
          if (packet.data[0] === 1) return entries;
          if (!page.length) throw new Error('키링의 다음 파일 목록을 확인하지 못했어요.');
          first = page.at(-1).index + 1;
          break;
        }
        for (const entry of directoryEntries(packet.data.slice(1))) {
          if (entry.index !== first + page.length) throw new Error('키링 파일 목록 순서가 달라요.');
          page.push(entry);
        }
      }
    }
    throw new Error('키링 파일 목록을 끝까지 확인하지 못했어요.');
  }

  // On earlier studio versions the seven random hex digits were the only identifier.
  // Verify the AVI header by name before deleting any of those files.
  async function hasStudioHeader(name) {
    const filename = Array.from(new TextEncoder().encode(name));
    await drainReadback();
    const ack = await request(0x24, [2, ...storage, ...u32(0), filename.length, ...filename]);
    if (ack.status !== 0 || ack.data.length !== 5 || ack.data[0] !== 2) return null;
    const size = read32(ack.data, 1), head = new Uint8Array(Math.min(size, headerSize));
    let received = 0, checksum = 0, finished = false;
    try {
      while (received < head.length) {
        const part = await io.take(p => p.request && ((p.op === 1 && p.data[0] === 0x24) || p.op === 0x24), timeout);
        if (part.op === 0x24) {
          await io.write(response(part.op, part.seq));
          finished = true;
          return null;
        }
        const data = part.data;
        if (data.length <= 7 || read32(data, 1) !== received) return null;
        const block = data.slice(7);
        checksum = crc16(block, checksum);
        if (checksum !== read16(data, 5)) return null;
        const count = Math.min(block.length, head.length - received);
        head.set(block.slice(0, count), received);
        received += count;
      }
      return isStudioVideo(head, size);
    } finally {
      if (!finished) {
        if (received >= size) {
          const end = await io.take(readFinished, timeout);
          await io.write(response(end.op, end.seq));
        } else {
          const id = await send(0x24, [0x81, 0]);
          const end = await io.take(p => readFinished(p) || (!p.request && p.op === 0x24 && p.seq === id), timeout);
          if (readFinished(end)) await io.write(response(end.op, end.seq));
          else if (end.status !== 0) {
            const finishedPacket = await io.take(readFinished, timeout);
            await io.write(response(finishedPacket.op, finishedPacket.seq));
          }
        }
      }
      await drainReadback();
    }
  }

  return {
    async inspect(handle) {
      storage = handle;
      try {
        const root = await directory([0]);
        const bag = root.find(entry => !entry.file && entry.name === 'BAG');
        // Some badge revisions expose the gallery itself as the browse root.
        galleryPath = bag ? [0, bag.cluster] : [0];
        const entries = bag ? await directory(galleryPath) : root;
        const files = entries.filter(entry => entry.file).map(entry => entry.name);
        if (bag || files.some(name => artworkNames.includes(name) || isLegacyArtworkName(name))) listed = new Set(files);
      } catch (error) { io.checkConnection(error); }
      return [...new Set([...known, ...(listed || [])])];
    },
    async retire(current) {
      // This function is entered only after an explicit successful storage receipt.
      // Journal pending slots first so a lost link during cleanup can recover next time.
      remember(deviceId, [current, ...known]);
      if (listed && ![...listed].some(name => artworkNames.includes(name) || isLegacyArtworkName(name))) {
        // Some revisions filter out AVI files when browsing. An empty listing
        // only proves an empty studio gallery if the new file is visible now.
        try {
          const after = await directory(galleryPath);
          if (!after.some(entry => entry.file && entry.name === current)) listed = null;
        } catch { listed = null; }
      }
      const candidates = new Set(listed || artworkNames.slice(0, 3));
      for (const name of known) candidates.add(name);
      candidates.delete(current);
      let removed = 0, incomplete = false;
      const pending = [];
      for (const name of candidates) {
        if (!artworkNames.includes(name) && !isLegacyArtworkName(name)) continue;
        try {
          const previouslyConfirmed = known.includes(name) && (!listed || listed.has(name));
          if (!previouslyConfirmed) {
            const matches = await hasStudioHeader(name);
            if (matches !== true) {
              if (matches === null && listed?.has(name)) incomplete = true;
              continue;
            }
          }
          const ack = await request(0x23, [0, ...new TextEncoder().encode(name)]);
          if (ack.status !== 0) throw new Error('키링에서 이전 작품 삭제를 확인하지 못했어요.');
          removed++;
          io.onProgress();
        } catch {
          incomplete = true;
          if (known.includes(name)) pending.push(name);
          if (!io.connected()) break;
        }
      }
      if (io.connected()) remember(deviceId, [current, ...pending]);
      return { removed, cleanupIncomplete:incomplete, galleryUnavailable:!listed };
    }
  };
}
