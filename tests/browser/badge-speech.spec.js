const { test, expect } = require('@playwright/test');

test('students can change a feeling and type their own second line in the talking badge', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/badge/');
  await expect(page.getByRole('button', { name: '블록 코딩', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const toolbox = page.locator('.blocklyToolboxCategory').filter({ hasText: '말하기' });
  await toolbox.click();
  await expect(page.locator('.blocklyFlyout .blocklyDraggable')).toHaveCount(3);
  await toolbox.click();
  await page.evaluate(() => {
    const ws = Blockly.getMainWorkspace();
    ws.getBlocksByType('badge_emotion', false)[0].setFieldValue('sleepy', 'MOOD');
    ws.getBlocksByType('badge_say', false)[0].setFieldValue('내일 또 만나!', 'TEXT');
  });
  await page.locator('#run-code').click();
  await expect(page.locator('#caption')).toHaveText('하암, 졸려.');
  await expect(page.locator('#caption')).toHaveText('내일 또 만나!', { timeout: 8000 });
  await expect(page.locator('#code-status')).toHaveText('실행을 마쳤어요.');
  await page.locator('#run-code').click();
  await page.locator('#stop-code').click();
  await expect(page.locator('#stop-code')).toBeDisabled();
  await expect(page.locator('#code-status')).toContainText('멈췄어요');
});

test('USB export embeds actual speech even when the classroom preview is muted', async ({ page }) => {
  await page.addInitScript(() => {
    window.showSaveFilePicker = async ({ suggestedName }) => {
      if (!navigator.userActivation.isActive) throw new Error('Expected a user gesture');
      const directory = await navigator.storage.getDirectory();
      window.testFile = await directory.getFileHandle(suggestedName, { create: true });
      return window.testFile;
    };
  });
  await page.goto('/badge/');
  await page.locator('#voice-on').uncheck();
  await page.getByRole('button', { name: 'USB 드라이브에 저장' }).click();
  await expect(page.locator('#status')).toContainText('저장 완료');
  const file = await page.evaluate(async () => {
    const file = await window.testFile.getFile();
    const raw = await file.arrayBuffer();
    const view = new DataView(raw), text = new TextDecoder('latin1').decode(raw);
    const avih = text.indexOf('avih') + 8, movi = text.indexOf('movi'), idx1 = text.lastIndexOf('idx1');
    let peak = 0, audioPackets = 0;
    for (let i = idx1 + 8; i + 16 <= raw.byteLength; i += 16) {
      if (text.slice(i, i + 4) !== '01wb') continue;
      audioPackets++;
      const data = movi + view.getUint32(i + 8, true) + 8;
      const size = view.getUint32(i + 12, true);
      for (let j = data; j < data + size; j += 2) peak = Math.max(peak, Math.abs(view.getInt16(j, true)));
    }
    return { name: file.name, streams: view.getUint32(avih + 24, true), frames: view.getUint32(avih + 16, true), audioPackets, peak };
  });
  expect(file.name).toMatch(/^M[\dA-F]{7}\.AVI$/);
  expect(file.streams).toBe(2);
  expect(file.audioPackets).toBe(file.frames);
  expect(file.peak).toBeGreaterThan(1600);
});

test('round preview and speech blocks fit on a phone and stop on switching tools', async ({ page }) => {
  await page.goto('/badge/');
  await expect(page.locator('#badge-workspace .blocklySvg').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('#run-code').click();
  await expect(page.locator('#caption')).toHaveText('오늘 기분이 좋아!');
  await page.locator('#preset-tab').click();
  await expect(page.locator('#caption')).toHaveText('두 표정 이어 보기');
  await page.locator('#code-tab').click();
  await expect(page.locator('#stop-code')).toBeDisabled();
  await expect(page.locator('#caption')).toHaveText('행복');
});
