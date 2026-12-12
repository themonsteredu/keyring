import { artworkNames, isLegacyArtworkName, isStudioVideo } from './artwork.mjs';
import { encodeExpression, weatherMovie } from './media.mjs';
import { voiceLoadMessage } from './voice.mjs';

async function pickBag() {
  const directory = await window.showDirectoryPicker({ id: 'e01-usb-media', mode: 'readwrite' });
  if (directory.name.toUpperCase() === 'BAG') return directory;
  try { return await directory.getDirectoryHandle('BAG'); }
  catch (error) {
    if (error.name !== 'NotFoundError') throw error;
    throw new Error('키링 USB 드라이브 안의 BAG 폴더를 선택해 주세요.');
  }
}

async function studioFiles(bag) {
  const occupied = new Set(), previous = [];
  for await (const entry of bag.values()) {
    const name = entry.name.toUpperCase();
    if (!artworkNames.includes(name) && !isLegacyArtworkName(name)) continue;
    occupied.add(name);
    if (entry.kind !== 'file') continue;
    const file = await entry.getFile();
    const head = new Uint8Array(await file.slice(0, 5746).arrayBuffer());
    if (isStudioVideo(head, file.size)) previous.push({ name, handle:entry, file });
  }
  return { occupied, previous };
}

async function writeVideo(handle, bytes, signal) {
  const writer = await handle.createWritable();
  try {
    signal.throwIfAborted();
    await writer.write(bytes);
    signal.throwIfAborted();
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => {});
    throw error;
  }
}

async function replaceInBag(bag, bytes, signal, onStage, pending) {
  const { occupied, previous } = await studioFiles(bag);
  // Preserve the last playable work until the entire replacement has been read back.
  const name = pending.name || artworkNames.find(candidate => !occupied.has(candidate));
  if (!name) throw new Error('BAG 폴더에 키링용 이름을 쓰는 다른 파일이 있어요. 파일 이름을 확인해 주세요.');
  signal.throwIfAborted();
  const reusable = previous.find(entry => entry.name === name);
  if (pending.name && !reusable && occupied.has(name)) {
    throw new Error('다시 연결된 폴더에 같은 이름의 다른 파일이 있어요. 기존 파일은 그대로 두었어요.');
  }
  const handle = reusable ? reusable.handle : await bag.getFileHandle(name, {create:!pending.name});
  const writing = !pending.name;
  try {
    // A disconnect after close may leave a complete file. Re-read that name
    // instead of creating a second artwork or reporting a false success.
    if (writing) {
      await writeVideo(handle, bytes, signal);
      pending.name = name;
    }
  } catch (error) {
    if (!occupied.has(name)) {
      try { if ((await handle.getFile()).size === 0) await bag.removeEntry(name); } catch {}
    }
    throw error;
  }
  // Reopen the committed file before retiring any of the earlier gallery items.
  onStage('저장한 파일을 확인하는 중');
  const saved = await handle.getFile();
  const copy = new Uint8Array(await saved.arrayBuffer());
  signal.throwIfAborted();
  if (copy.length !== bytes.length || !copy.every((byte, i) => byte === bytes[i])) {
    // Only discard a truncated prefix of the file we just created. After a
    // reconnection the name could refer to another student's file.
    if (writing && copy.length < bytes.length && (copy.length === 0 || copy.length >= 80) &&
        copy.every((byte, i) => byte === bytes[i])) {
      try {
        const latest = await handle.getFile();
        if (latest.size === saved.size && latest.lastModified === saved.lastModified) await bag.removeEntry(name);
      } catch { /* Keep the original verification error. */ }
    }
    throw new Error('USB에 저장된 영상을 다시 읽어 확인하지 못했어요. 연결을 확인해 주세요.');
  }
  const deleted = [];
  let cleanupIncomplete = false;
  for (const old of previous.filter(entry => entry.handle.name !== handle.name)) {
    try {
      signal.throwIfAborted();
      onStage('이전 작품을 정리하는 중');
      const latest = await old.handle.getFile();
      if (latest.size !== old.file.size || latest.lastModified !== old.file.lastModified ||
          !isStudioVideo(new Uint8Array(await latest.slice(0, 5746).arrayBuffer()), latest.size)) {
        cleanupIncomplete = true;
        continue;
      }
      await bag.removeEntry(old.handle.name);
      deleted.push(old.name);
    } catch {
      // NotFoundError can also mean the whole USB drive disappeared.
      cleanupIncomplete = true;
    }
  }
  let removed = 0;
  if (deleted.length) {
    try {
      const remaining = new Set();
      for await (const entry of bag.values()) if (entry.kind === 'file') remaining.add(entry.name.toUpperCase());
      if (remaining.has(name)) removed = deleted.filter(old => !remaining.has(old)).length;
    } catch { /* An unavailable drive cannot confirm removal. */ }
    if (removed !== deleted.length) cleanupIncomplete = true;
  }
  return { name, removed, cleanupIncomplete };
}

function waitForReturn(signal) {
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const stop = () => {clearTimeout(timer);reject(signal.reason);};
    const timer = setTimeout(()=>{signal.removeEventListener('abort', stop);resolve();},400);
    signal.addEventListener('abort',stop,{once:true});
  });
}

// This save can only use the handle picked for this click. Do not rescan
// arbitrary drives or retain access to a classroom computer's disk.
async function saveToSelectedBag(bag, bytes, signal, onStage) {
  const pending = {};
  let deadline;
  for (;;) {
    signal.throwIfAborted();
    try {
      const save = () => {
        if (deadline && Date.now()>=deadline) throw new Error('USB 연결 대기가 끝났어요. 같은 배지의 BAG 폴더를 다시 선택해 주세요.');
        return replaceInBag(bag,bytes,signal,onStage,pending);
      };
      return await (navigator.locks ? navigator.locks.request('e01-usb-write',{signal},save) : save());
    } catch (e) {
      signal.throwIfAborted();
      if (!['NotFoundError','NotReadableError','InvalidStateError','NetworkError','UnknownError'].includes(e.name)) throw e;
      deadline ??= Date.now()+30000;
      if (Date.now()>=deadline) throw new Error('USB 연결을 확인하지 못했어요. 같은 배지의 BAG 폴더를 다시 선택해 주세요.');
      onStage('USB 연결 대기 중 · 같은 배지를 다시 연결하세요 (' + Math.ceil((deadline-Date.now())/1000)+'초)');
      await waitForReturn(signal);
    }
  }
}

export async function saveExpressionToDrive(design, signal, onStage) {
  // Open the native picker inside the button gesture, before rendering any media.
  let bag, file;
  if (typeof window.showDirectoryPicker === 'function') {
    bag = await pickBag();
  } else {
    file = await window.showSaveFilePicker({
      id:'e01-usb-media', suggestedName:artworkNames[0],
      types:[{ description:'키링용 영상', accept:{ 'video/x-msvideo':['.avi'] } }],
      excludeAcceptAllOption:true
    });
    if (file.name.toUpperCase() !== artworkNames[0]) {
      throw new Error('이전 작품을 교체하려면 파일 이름을 ' + artworkNames[0] + '로 저장해 주세요.');
    }
  }
  signal.throwIfAborted();
  onStage(design.weather ? '키링용 날씨 영상 준비 중' : '표정을 키링용 영상으로 만드는 중');
  const bytes = design.weather ? await weatherMovie(design.weather)
    : await encodeExpression(design, { width:368, height:368 }, signal, () => onStage(voiceLoadMessage));
  signal.throwIfAborted();
  onStage('선택한 위치에 저장하는 중');
  if (bag) {
    const result = await saveToSelectedBag(bag, bytes, signal, onStage);
    return { ...result, bytes };
  }
  await writeVideo(file, bytes, signal);
  return { name:file.name, filePickerOnly:true, bytes };
}
