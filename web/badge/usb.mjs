import { artworkNames, isLegacyArtworkName, isStudioVideo } from './artwork.mjs';
import { encodeExpression } from './media.mjs';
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

async function replaceInBag(bag, bytes, signal, onStage) {
  const { occupied, previous } = await studioFiles(bag);
  const name = artworkNames.find(candidate => previous.some(entry => entry.name === candidate)) ||
    artworkNames.find(candidate => !occupied.has(candidate));
  if (!name) throw new Error('BAG 폴더에 키링용 이름을 쓰는 다른 파일이 있어요. 파일 이름을 확인해 주세요.');
  signal.throwIfAborted();
  const reusable = previous.find(entry => entry.name === name);
  const handle = reusable ? reusable.handle : await bag.getFileHandle(name, { create:true });
  try {
    await writeVideo(handle, bytes, signal);
  } catch (error) {
    if (!occupied.has(name)) {
      try { if ((await handle.getFile()).size === 0) await bag.removeEntry(name); } catch {}
    }
    throw error;
  }
  // Reopen the committed file before retiring any of the earlier gallery items.
  const saved = await handle.getFile();
  const copy = new Uint8Array(await saved.arrayBuffer());
  if (copy.length !== bytes.length || !copy.every((byte, i) => byte === bytes[i])) {
    throw new Error('USB에 저장된 영상을 다시 읽어 확인하지 못했어요. 연결을 확인해 주세요.');
  }
  let removed = 0, cleanupIncomplete = false;
  for (const old of previous.filter(entry => entry.handle.name !== handle.name)) {
    try {
      signal.throwIfAborted();
      onStage('이전 작품을 정리하는 중');
      const latest = await old.handle.getFile();
      if (latest.size !== old.file.size || latest.lastModified !== old.file.lastModified) {
        cleanupIncomplete = true;
        continue;
      }
      await bag.removeEntry(old.handle.name);
      removed++;
    } catch (error) {
      if (error.name !== 'NotFoundError') cleanupIncomplete = true;
    }
  }
  return { name, removed, cleanupIncomplete };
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
  onStage('표정을 키링용 영상으로 만드는 중');
  const bytes = await encodeExpression(design, { width:368, height:368 }, signal, () => onStage(voiceLoadMessage));
  signal.throwIfAborted();
  onStage('선택한 위치에 저장하는 중');
  if (bag) {
    const replace = () => replaceInBag(bag, bytes, signal, onStage);
    const result = await (navigator.locks ? navigator.locks.request('e01-usb-write', {signal}, replace) : replace());
    return { ...result, bytes };
  }
  await writeVideo(file, bytes, signal);
  return { name:file.name, filePickerOnly:true, bytes };
}
