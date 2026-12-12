const { test, expect } = require('@playwright/test');

test('USB save writes the four-second expression to the chosen file without Bluetooth', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: undefined });
    window.showDirectoryPicker = async (options) => {
      if (!navigator.userActivation.isActive) throw new Error('Missing user gesture');
      if (options.mode !== 'readwrite') throw new Error('Missing directory write access');
      const root = await navigator.storage.getDirectory();
      window.chosenBag = await root.getDirectoryHandle('BAG', { create: true });
      return root;
    };
  });
  await page.goto('/badge/studio/');
  await page.getByRole('button', { name: '움직이는 표정' }).click();
  await expect(page.locator('#send')).toBeDisabled();
  await page.getByRole('button', { name: 'USB 드라이브에 저장' }).click();
  await expect(page.locator('#status')).toContainText('저장 완료');
  const data = await page.evaluate(async () => {
    const file = await (await window.chosenBag.getFileHandle('MOAKIT.AVI')).getFile();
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
  expect(data.name).toBe('MOAKIT.AVI');
  expect(data.bytes).toBeGreaterThan(10_000);
  expect(data).toMatchObject({ riff: 'RIFF', type: 'AVI ', frames: 32, width: 368, height: 368, frameMicros: 125000 });
});

test('closing the save dialog and a failed disk write both leave the editor usable', async ({ page }) => {
  await page.addInitScript(() => {
    let attempt = 0;
    window.showDirectoryPicker = undefined;
    window.showSaveFilePicker = async () => {
      if (!attempt++) throw new DOMException('Cancelled', 'AbortError');
      return {
        name: 'MOAKIT.AVI',
        createWritable: async () => ({
          write: async () => {},
          close: async () => { throw new DOMException('Disk unavailable', 'NotReadableError'); },
          abort: async () => { window.abortedWrite = true; }
        })
      };
    };
  });
  await page.goto('/badge/studio/');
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
    window.showDirectoryPicker = undefined;
    window.showSaveFilePicker = undefined;
    Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: { requestDevice() {} } });
  });
  await page.goto('/badge/studio/');
  await expect(page.locator('#usb-save')).toBeHidden();
  await expect(page.locator('#send')).toBeEnabled();
});

test('Windows offers the AutoPlay settings page on request while USB saving remains available', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgentData', { configurable: true, value: { platform: 'Windows' } });
    window.showSaveFilePicker = async () => { throw new DOMException('Cancelled', 'AbortError'); };
  });
  await page.goto('/badge/studio/');
  await expect(page.locator('#usb-save')).toBeEnabled();
  await page.locator('#usb-autoplay summary').click();
  await expect(page.getByRole('link', { name: 'Windows 자동 실행 설정 열기' })).toHaveAttribute('href', 'ms-settings:autoplay');
  await expect(page.locator('#usb-autoplay')).toContainText('다른 이동식 USB에도 적용');
});

test('USB AutoPlay guidance stays hidden on a tablet', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgentData', { configurable: true, value: { platform: 'Android' } });
  });
  await page.goto('/badge/studio/');
  await expect(page.locator('#usb-autoplay')).toBeHidden();
});

test('USB replaces the last work, migrates old studio videos and preserves unrelated files on disk', async ({page}) => {
  await page.addInitScript(() => {
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('BAG', { create:true });
  });
  await page.goto('/badge/studio/');
  await page.locator('#preset-tab').click();
  await page.locator('#usb-save').click();
  await expect(page.locator('#status')).toContainText('저장 완료');
  await page.evaluate(async () => {
    const bag = await window.showDirectoryPicker();
    const original = await (await bag.getFileHandle('MOAKIT.AVI')).getFile();
    window.firstVideo = new Uint8Array(await original.arrayBuffer());
    for (const [name,data] of [['MDECAF01.AVI',firstVideo], ['M1111111.AVI','personal media'], ['PHOTO.AVI','other']]) {
      const handle = await bag.getFileHandle(name, {create:true});
      const writer = await handle.createWritable(); await writer.write(data); await writer.close();
    }
  });
  await page.getByRole('button', {name:'분홍 사선눈'}).click();
  await page.locator('#usb-save').click();
  await expect(page.locator('#status')).toContainText('이전 작품 2개 삭제 확인');
  const files = await page.evaluate(async () => {
    const bag = await window.showDirectoryPicker(), names = [];
    for await (const name of bag.keys()) names.push(name);
    const latest = await (await bag.getFileHandle('MOAKIT2.AVI')).getFile();
    const bytes = new Uint8Array(await latest.arrayBuffer());
    return { names:names.sort(), changed:bytes.length!==firstVideo.length || bytes.some((v,i)=>v!==firstVideo[i]) };
  });
  expect(files).toEqual({names:['M1111111.AVI','MOAKIT2.AVI','PHOTO.AVI'],changed:true});
});

test('USB keeps the previous talking program on corrupt writes and checks removal after saving', async ({page}) => {
  await page.addInitScript(() => {
    window.showDirectoryPicker = async () => {
      const bag = window.bag = await (await navigator.storage.getDirectory()).getDirectoryHandle('BAG', {create:true});
      return {
        name:'BAG', values:() => bag.values(),
        removeEntry:name => window.ignoreDelete ? Promise.resolve() : bag.removeEntry(name),
        async getFileHandle(name, options) {
          const handle = await bag.getFileHandle(name, options);
          if (!window.corrupt) return handle;
          return { name, getFile:() => handle.getFile(), async createWritable() {
            const writer = await handle.createWritable();
            return { write:bytes => writer.write(bytes.subarray(0, 100)), close:() => writer.close(), abort:() => writer.abort() };
          }};
        }
      };
    };
  });
  await page.goto('/badge/studio/');
  const save = page.locator('#usb-save'), result = page.locator('#status');
  await save.click();
  await expect(result).toContainText('저장 완료');
  await page.evaluate(async () => {
    const {fingerprint} = await import('/badge/check/avi.mjs');
    window.readHash = async name => fingerprint(new Uint8Array(await (await (await bag.getFileHandle(name)).getFile()).arrayBuffer()));
    window.before = await readHash('MOAKIT.AVI');
    Blockly.getMainWorkspace().getBlocksByType('badge_emotion', false)[0].setFieldValue('sleepy', 'MOOD');
    window.corrupt = true;
  });
  await save.click();
  await expect(result).toContainText('다시 읽어 확인하지 못했어요');
  expect(await page.evaluate(async () => await readHash('MOAKIT.AVI') === before)).toBe(true);
  await page.evaluate(async () => {
    for await (const name of bag.keys()) if (name !== 'MOAKIT.AVI') throw new Error('Truncated video left in BAG');
    window.corrupt = false;
    window.ignoreDelete = true;
  });
  await save.click();
  await expect(result).toContainText('남아 있을 수 있어요');
  await expect(result).not.toContainText('삭제 확인');
  await page.evaluate(() => { window.ignoreDelete = false; });
  await save.click();
  await expect(result).toContainText('이전 작품 2개 삭제 확인');
  await expect(page.locator('#check-saved')).toBeVisible();
  expect(await page.evaluate(async () => {
    const names = [];
    for await (const name of bag.keys()) names.push(name);
    const hash = await readHash(names[0]);
    return { count:names.length, changed:hash !== before, correct:document.querySelector('#check-saved').hash === '#' + hash };
  })).toEqual({count:1, changed:true, correct:true});
});

test('a lost readback reopens the original file without a second write',async({page})=>{
  await page.addInitScript(()=>{
    window.closes=0;
    window.showDirectoryPicker=async()=>{
      const bag=await (await navigator.storage.getDirectory()).getDirectoryHandle('BAG',{create:true});
      return {name:'BAG', values:()=>bag.values(), async getFileHandle(name,opt) {
        const h=await bag.getFileHandle(name,opt);
        return {name:h.name,async createWritable(){
          const w=await h.createWritable();
          return {write:b=>w.write(b),abort:()=>w.abort(),async close(){await w.close(); window.closes++;}};
        },async getFile(){throw new DOMException('Offline after close','NotFoundError');}};
      }};
    };
  });
  await page.goto('/badge/studio/');
  await page.click('#preset-tab');
  await page.click('#usb-save');
  await expect(page.locator('#status')).toContainText('저장 완료');
  expect(await page.evaluate(()=>window.closes)).toBe(1);
});

test('Windows helper and local AVI are downloadable before connecting a drive',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(navigator,'userAgentData',{configurable:true,value:{platform:'Windows'}}));
  await page.goto('/badge/studio/');
  await page.click('#preset-tab');
  await page.click('#usb-wait summary');
  for (const [selector,filename] of [['#file-download','MOAKIT.AVI'],['#usb-wait a','MOAKIT-USB.zip']]) {
    const next=page.waitForEvent('download');
    await page.click(selector);
    const saved=await next;
    expect(saved.suggestedFilename()).toBe(filename);
    expect(await saved.failure()).toBeNull();
  }
});
