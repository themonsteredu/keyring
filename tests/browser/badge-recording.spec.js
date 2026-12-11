const { test, expect } = require('@playwright/test');

test('record, listen, insert and export the same microphone clip with its caption', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext();
      await context.resume();
      const tone = context.createOscillator(), gain = context.createGain(), output = context.createMediaStreamDestination();
      tone.frequency.value = 523;
      gain.gain.value = .32;
      tone.connect(gain); gain.connect(output); tone.start();
      window.testMicrophone = output.stream;
      return output.stream;
    };
    window.showDirectoryPicker = undefined;
    window.showSaveFilePicker = async ({ suggestedName }) => {
      const root = await navigator.storage.getDirectory();
      window.recordingFile = await root.getFileHandle(suggestedName, { create: true });
      return window.recordingFile;
    };
  });
  await page.goto('/badge/studio/');
  await page.locator('#mic-panel summary').click();
  await page.locator('#mic-start').click();
  await expect(page.locator('#mic-status')).toContainText('녹음 중');
  await expect(page.locator('#run-code')).toBeDisabled();
  await page.waitForTimeout(800); // record enough of the known 523 Hz test tone
  await page.locator('#mic-stop').click();
  await expect(page.locator('#mic-review')).toBeVisible();
  expect(await page.evaluate(() => window.testMicrophone.getTracks()[0].readyState)).toBe('ended');
  await page.locator('#mic-listen').click();
  await expect(page.locator('#mic-listen')).toHaveText('듣기 멈추기');
  await page.locator('#mic-caption').fill('우리 같이 놀자!');
  await page.locator('#mic-add').click();
  await expect(page.locator('#status')).toContainText('녹음 1 블록을 넣었어요');
  await page.locator('#run-code').click();
  await expect(page.locator('#caption')).toHaveText('우리 같이 놀자!', { timeout: 8000 });
  await page.locator('#usb-save').click();
  await expect(page.locator('#status')).toContainText('저장 완료');
  const tone = await page.evaluate(async () => {
    const file = await window.recordingFile.getFile();
    const raw = await file.arrayBuffer(), view = new DataView(raw), text = new TextDecoder('latin1').decode(raw);
    const movi = text.indexOf('movi'), index = text.lastIndexOf('idx1'), pcm = [];
    for (let entry = index + 8; entry + 16 <= raw.byteLength; entry += 16) {
      if (text.slice(entry, entry + 4) !== '01wb') continue;
      const offset = movi + view.getUint32(entry + 8, true) + 8;
      const size = view.getUint32(entry + 12, true);
      for (let i = 0; i < size; i += 2) pcm.push(view.getInt16(offset + i, true));
    }
    const tail = pcm.slice(-8000); // final half second contains the inserted recording
    const amplitude = (hz) => {
      let a = 0, b = 0;
      tail.forEach((n, i) => { a += n * Math.cos(2 * Math.PI * hz * i / 16000); b += n * Math.sin(2 * Math.PI * hz * i / 16000); });
      return Math.hypot(a, b) / tail.length;
    };
    return { recorded:amplitude(523), reference:amplitude(791) };
  });
  expect(tone.recorded).toBeGreaterThan(350);
  expect(tone.recorded).toBeGreaterThan(tone.reference * 15);
});

test('no microphone access at startup, denied and late permissions leave text blocks usable', async ({ page }) => {
  await page.addInitScript(() => {
    window.micRequests = 0;
    navigator.mediaDevices.getUserMedia = async () => {
      if (++window.micRequests === 1) throw new DOMException('Denied', 'NotAllowedError');
      return new Promise((resolve) => { window.releasePermission = () => resolve({
        getTracks: () => [{ stop: () => { window.micReleased = true; } }]
      }); });
    };
  });
  await page.goto('/badge/studio/');
  expect(await page.evaluate(() => window.micRequests)).toBe(0);
  await page.locator('#mic-panel summary').click();
  await page.locator('#mic-start').click();
  await expect(page.locator('#mic-status')).toContainText('마이크 사용을 허용');
  await expect(page.locator('#run-code')).toBeEnabled();
  await page.locator('#mic-start').click();
  await page.locator('#mic-stop').click();
  await page.evaluate(() => window.releasePermission());
  await expect.poll(() => page.evaluate(() => window.micReleased)).toBe(true);
  await page.locator('#run-code').click();
  await expect(page.locator('#caption')).toHaveText('오늘 기분이 좋아!');
});
