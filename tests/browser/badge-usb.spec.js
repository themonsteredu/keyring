const { test, expect } = require('@playwright/test');

test('USB save writes the four-second expression to the chosen file without Bluetooth', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: undefined });
    window.showSaveFilePicker = async (options) => {
      if (!navigator.userActivation.isActive) throw new Error('Missing user gesture');
      window.chosenName = options.suggestedName;
      const root = await navigator.storage.getDirectory();
      const bag = await root.getDirectoryHandle('BAG', { create: true });
      const handle = await bag.getFileHandle(options.suggestedName, { create: true });
      window.chosenFile = handle;
      return handle;
    };
  });
  await page.goto('/badge/');
  await page.getByRole('button', { name: '움직이는 표정' }).click();
  await expect(page.locator('#send')).toBeDisabled();
  await page.getByRole('button', { name: 'USB 드라이브에 저장' }).click();
  await expect(page.locator('#status')).toContainText('저장 완료');
  const data = await page.evaluate(async () => {
    const file = await window.chosenFile.getFile();
    const bytes = new Uint8Array(await file.arrayBuffer());
    const view = new DataView(bytes.buffer);
    const text = new TextDecoder('latin1').decode(bytes);
    const header = text.indexOf('avih') + 8;
    return {
      name: file.name, bytes: file.size, riff: text.slice(0, 4), type: text.slice(8, 12),
      frames: view.getUint32(header + 16, true), width: view.getUint32(header + 32, true),
      height: view.getUint32(header + 36, true), frameMicros: view.getUint32(header, true)
    };
  });
  expect(data.name).toMatch(/^M[\dA-F]{7}\.AVI$/);
  expect(data.bytes).toBeGreaterThan(10_000);
  expect(data).toMatchObject({ riff: 'RIFF', type: 'AVI ', frames: 32, width: 368, height: 368, frameMicros: 125000 });
});

test('closing the save dialog and a failed disk write both leave the editor usable', async ({ page }) => {
  await page.addInitScript(() => {
    let attempt = 0;
    window.showSaveFilePicker = async () => {
      if (!attempt++) throw new DOMException('Cancelled', 'AbortError');
      return {
        name: 'TEST.AVI',
        createWritable: async () => ({
          write: async () => {},
          close: async () => { throw new DOMException('Disk unavailable', 'NotReadableError'); },
          abort: async () => { window.abortedWrite = true; }
        })
      };
    };
  });
  await page.goto('/badge/');
  const save = page.getByRole('button', { name: 'USB 드라이브에 저장' });
  await save.click();
  await expect(page.locator('#status')).toContainText('취소');
  await save.click();
  await expect(page.locator('#status')).toContainText('파일 저장을 마치지 못했어요');
  expect(await page.evaluate(() => window.abortedWrite)).toBe(true);
  await expect(save).toBeEnabled();
});

test('devices without a native save picker keep their Bluetooth action', async ({ page }) => {
  await page.addInitScript(() => {
    window.showSaveFilePicker = undefined;
    Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: { requestDevice() {} } });
  });
  await page.goto('/badge/');
  await expect(page.locator('#usb-save')).toBeHidden();
  await expect(page.locator('#send')).toBeEnabled();
});

test('Windows offers the AutoPlay settings page on request while USB saving remains available', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgentData', { configurable: true, value: { platform: 'Windows' } });
    window.showSaveFilePicker = async () => { throw new DOMException('Cancelled', 'AbortError'); };
  });
  await page.goto('/badge/');
  await expect(page.locator('#usb-save')).toBeEnabled();
  await page.locator('#usb-autoplay summary').click();
  await expect(page.getByRole('link', { name: 'Windows 자동 실행 설정 열기' })).toHaveAttribute('href', 'ms-settings:autoplay');
  await expect(page.locator('#usb-autoplay')).toContainText('다른 이동식 USB에도 적용');
});

test('USB AutoPlay guidance stays hidden on a tablet', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgentData', { configurable: true, value: { platform: 'Android' } });
  });
  await page.goto('/badge/');
  await expect(page.locator('#usb-autoplay')).toBeHidden();
});
