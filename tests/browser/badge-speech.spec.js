const { test, expect } = require('@playwright/test');

test('students can change a feeling and type their own second line in the talking badge', async ({ page }) => {
  test.setTimeout(75000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/badge/studio/');
  await expect(page.getByRole('button', { name: '블록 코딩', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('대사 목소리')).toHaveValue('clear');
  await page.getByLabel('연속 재생').uncheck();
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
  await expect(page.locator('#caption')).toHaveText('하암, 졸려.', { timeout: 55000 });
  await expect(page.locator('#caption')).toHaveText('내일 또 만나!', { timeout: 8000 });
  await expect(page.locator('#code-status')).toHaveText('실행을 마쳤어요.');
  await page.locator('#run-code').click();
  await page.locator('#stop-code').click();
  await expect(page.locator('#stop-code')).toBeDisabled();
  await expect(page.locator('#code-status')).toContainText('멈췄어요');
});

test('USB export embeds actual speech even when the classroom preview is muted', async ({ page }) => {
  const modelRequests = [];
  page.on('request', request => { if (request.url().includes('/clear-voice-v1/')) modelRequests.push(request.url()); });
  await page.addInitScript(() => {
    window.showDirectoryPicker = undefined;
    window.showSaveFilePicker = async ({ suggestedName }) => {
      if (!navigator.userActivation.isActive) throw new Error('Expected a user gesture');
      const directory = await navigator.storage.getDirectory();
      window.testFile = await directory.getFileHandle(suggestedName, { create: true });
      return window.testFile;
    };
  });
  await page.goto('/badge/studio/');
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
  expect(file.name).toBe('MOAKIT.AVI');
  expect(file.streams).toBe(2);
  expect(file.audioPackets).toBe(file.frames);
  expect(modelRequests).toEqual([]);
  expect(file.peak).toBeGreaterThan(1600);
});

test('round preview and speech blocks fit on a phone and stop on switching tools', async ({ page }) => {
  await page.goto('/badge/studio/');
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

test('voice choice reaches preview and output, and recordings keep their own PCM', async ({ page }) => {
  await page.goto('/badge/studio/');
  const result = await page.evaluate(async () => {
    const { synthesize } = await import('/badge/voice.mjs');
    const { makeSequence } = await import('/badge/sequence.mjs');
    const greeting = '만나서 반가워!';
    const own = Int16Array.of(340, -512, 17);
    const blocks = [{ type: 'say', text: greeting }, { type: 'recording', audio: own }];
    const clear = await makeSequence(blocks);
    const robot = await makeSequence(blocks, { voice: 'robot' });
    const wave = await (await fetch('/badge/voices/hello.wav')).arrayBuffer();
    const reference = new Int16Array(wave, 44);
    return {
      matchesClip: clear.segments[0].audio.length === reference.length &&
        clear.segments[0].audio.every((sample, index) => sample === reference[index]),
      otherVoice: robot.segments[0].audio !== await synthesize(greeting),
      own: [clear, robot].every(timeline => timeline.segments[1].audio === own)
    };
  });
  expect(result).toEqual({ matchesClip: true, otherVoice: true, own: true });
  await page.getByLabel('대사 목소리').selectOption('robot');
  await expect(page.locator('#code-status')).toContainText('로봇 목소리');
  await page.locator('#run-code').click();
  await expect(page.locator('#caption')).toHaveText('오늘 기분이 좋아!');
});

test('two consecutive lines sound in later rounds and sound again after stop and replay', async ({ page }) => {
  test.setTimeout(60000);
  await page.addInitScript(() => {
    window.audibleRuns = [];
    const original = AudioContext.prototype.createBufferSource;
    AudioContext.prototype.createBufferSource = function () {
      const source = original.call(this);
      const analyser = this.createAnalyser();
      source.connect(analyser);
      const heard = new Set();
      window.audibleRuns.push(heard);
      const samples = new Float32Array(analyser.fftSize);
      const start = source.start.bind(source);
      source.start = (when, ...args) => {
        const clockStart = when ?? this.currentTime;
        const timer = setInterval(() => {
          analyser.getFloatTimeDomainData(samples);
          if (samples.some(value => Math.abs(value) > .025)) {
            const round = Math.floor((this.currentTime - clockStart) / source.buffer.duration);
            heard.add(round + '/' + document.querySelector('#caption').textContent);
          }
        }, 45);
        source.addEventListener('ended', () => { clearInterval(timer); analyser.disconnect(); }, { once: true });
        start(when, ...args);
      };
      return source;
    };
  });
  await page.goto('/badge/studio/');
  await expect(page.getByLabel('연속 재생')).toBeChecked();
  await page.evaluate(() => {
    const ws = Blockly.getMainWorkspace();
    ws.getBlocksByType('badge_wait', false)[0].dispose(true);
    ws.getBlocksByType('badge_emotion', false).find(b => b.getFieldValue('MOOD') === 'love').dispose(true);
  });
  await page.locator('#run-code').click();
  const bothHeard = (run, round) => page.evaluate(([index, cycle]) => {
    const heard = window.audibleRuns[index];
    return ['오늘 기분이 좋아!', '만나서 반가워!'].every(line => heard?.has(cycle + '/' + line));
  }, [run, round]);
  await expect.poll(() => bothHeard(0, 0), { timeout:12000 }).toBe(true);
  await expect.poll(() => bothHeard(0, 1), { timeout:12000 }).toBe(true);
  await page.getByLabel('연속 재생').uncheck();
  await expect(page.locator('#code-status')).toHaveText('실행을 마쳤어요.', { timeout: 8000 });
  await page.locator('#run-code').click();
  await expect.poll(() => bothHeard(1, 0), { timeout:12000 }).toBe(true);
  await page.locator('#stop-code').click();
  await expect(page.locator('#code-status')).toContainText('멈췄어요');
  await page.locator('#run-code').click();
  await expect.poll(() => bothHeard(2, 0), { timeout:12000 }).toBe(true);
});
