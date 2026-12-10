import { encodeExpression } from './media.mjs';
import { voiceLoadMessage } from './voice.mjs';

export async function saveExpressionToDrive(design, signal, onStage) {
  // Keep the filename within FAT's 8.3 convention.
  const suffix = crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0').slice(-7);
  // Open the native picker inside the button gesture, before rendering frames.
  const file = await window.showSaveFilePicker({
    id: 'e01-usb-media',
    suggestedName: 'M' + suffix.toUpperCase() + '.AVI',
    types: [{ description: '키링용 영상', accept: { 'video/x-msvideo': ['.avi'] } }],
    excludeAcceptAllOption: true
  });
  if (!/\.avi$/i.test(file.name)) throw new Error('파일 이름 끝에 .AVI를 붙여 주세요.');
  signal.throwIfAborted();
  onStage('표정을 키링용 영상으로 만드는 중');
  const bytes = await encodeExpression(design, { width: 368, height: 368 }, signal, () => onStage(voiceLoadMessage));
  signal.throwIfAborted();
  onStage('선택한 위치에 저장하는 중');
  const writer = await file.createWritable();
  try {
    signal.throwIfAborted();
    await writer.write(bytes);
    signal.throwIfAborted();
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => {});
    throw error;
  }
  return file.name;
}
