const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');

const forecast = 'https://api.open-meteo.com/v1/forecast?**';
const places = 'https://geocoding-api.open-meteo.com/v1/search?**';
function current(code = 61, temperature = 7.5, day = 1, timezone = 'Asia/Seoul', humidity = 82) {
  return {current:{temperature_2m:temperature, relative_humidity_2m:humidity, weather_code:code, is_day:day, time:Math.floor(Date.now()/1000/900)*900},
    current_units:{temperature_2m:'°C',relative_humidity_2m:'%'}, timezone};
}

test('a city weather face downloads as the same animated video written to the badge folder', async ({page}) => {
  await page.addInitScript(() => {
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('BAG',{create:true});
  });
  await page.route(forecast, route => route.fulfill({json:current()}));
  await page.goto('/badge/studio/');
  await page.getByRole('button',{name:'도시 날씨'}).click();
  await expect(page.locator('#caption')).toHaveText('광주광역시 · 비 · 7.5°C · 습도 82%');
  await expect(page.locator('#weather-report')).toContainText('현지 시각');
  await page.locator('#usb-save').click();
  await expect(page.locator('#status')).toContainText('저장 완료');
  const saved = await page.evaluate(async () => {
    const bag = await window.showDirectoryPicker();
    const file = await (await bag.getFileHandle('MOAKIT.AVI')).getFile();
    const buffer = await file.arrayBuffer();
    return Array.from(new Uint8Array(buffer));
  });
  const video = Buffer.from(saved), header = video.indexOf('avih') + 8;
  const {isStudioVideo} = await import('../../web/badge/artwork.mjs');
  expect(isStudioVideo(video.subarray(0,5746),video.length)).toBe(true);
  expect(video.subarray(0,5746).toString('latin1')).toContain('Open-Meteo');
  expect([0,16,32,36].map(i => video.readUInt32LE(header+i))).toEqual([125000,32,368,368]);
  const index = video.lastIndexOf('idx1') + 8, movi = video.indexOf('movi');
  function jpeg(frame) {
    const pos = movi + video.readUInt32LE(index + 16*frame + 8) + 8;
    return video.subarray(pos,pos + video.readUInt32LE(index + 16*frame + 12));
  }
  expect(jpeg(0).subarray(0,2)).toEqual(Buffer.from([255,216]));
  expect(jpeg(0).equals(jpeg(8))).toBe(false);
  const downloading = page.waitForEvent('download');
  await page.locator('#weather-download').click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('MOAKIT.AVI');
  expect((await fs.readFile(await download.path())).equals(video)).toBe(true);
});

test('a city link opens its forecast and a search can then select a namesake in another timezone', async ({page}) => {
  const night = current(0,-2.5,0,'America/Toronto');
  const requestedLatitudes = [];
  await page.route(forecast, route => {
    const latitude = new URL(route.request().url()).searchParams.get('latitude');
    requestedLatitudes.push(latitude);
    return route.fulfill({json:latitude === '42.98' ? night : current()});
  });
  await page.route(places, route => route.fulfill({json:{results:[
    {name:'런던',latitude:51.5,longitude:-.12,admin1:'잉글랜드',country:'영국'},
    {name:'런던',latitude:42.98,longitude:-81.23,admin1:'온타리오',country:'캐나다'}
  ]}}));
  await page.goto('/badge/?tab=weather&city=' + encodeURIComponent('런던'));
  await expect(page.locator('#weather-city')).toHaveValue('51.5085,-0.1257');
  await expect(page.locator('#caption')).toHaveText('런던 · 비 · 7.5°C · 습도 82%');
  expect(requestedLatitudes).toEqual(['51.5085']);
  await page.locator('#city-search summary').click();
  await page.locator('#city-query').fill('런던');
  await page.locator('#find-city').click();
  await page.getByRole('button',{name:'런던 · 온타리오 · 캐나다'}).click();
  await expect(page.locator('#caption')).toHaveText('런던 · 맑음 · -2.5°C · 습도 82%');
  const stamp = new Intl.DateTimeFormat('ko-KR', {timeZone:'America/Toronto', month:'numeric', day:'numeric',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(night.current.time*1000));
  await expect(page.locator('#weather-report')).toContainText(stamp);
});

test('changing cities clears the old snapshot, ignores superseded responses and permits retry after a weather outage', async ({page}) => {
  let release;
  const slow = new Promise(resolve => { release = resolve; });
  let fail = true;
  await page.route(forecast, async route => {
    const lat = new URL(route.request().url()).searchParams.get('latitude');
    if (lat === '34.7715') await slow;
    if (lat === '37.5665' && fail) return route.fulfill({status:503,body:''});
    return route.fulfill({json:current(lat === '37.5665' ? 71 : 0)});
  });
  await page.goto('/badge/?tab=weather');
  await expect(page.locator('#weather-download')).toBeEnabled();
  await page.locator('#weather-city').selectOption({label:'보성'});
  await expect(page.locator('#weather-download')).toBeDisabled();
  await page.locator('#weather-city').selectOption({label:'서울'});
  release();
  await expect(page.locator('#weather-report')).toContainText('다시 시도');
  await expect(page.locator('#usb-save')).toBeDisabled();
  await expect(page.locator('#weather-download')).toBeDisabled();
  await expect(page.locator('#caption')).toHaveText('도시 날씨');
  fail = false;
  await page.locator('#weather-update').click();
  await expect(page.locator('#caption')).toHaveText('서울 · 눈 · 7.5°C · 습도 82%');
  await expect(page.locator('#weather-download')).toBeEnabled();
});

test('weather waits for the font and lays out separated readings on one baseline inside the circle', async ({page}) => {
  let failFont = true;
  await page.route('**/badge/fonts/SCDream6.otf', route => failFont ? route.abort() : route.continue());
  await page.route(forecast, route => route.fulfill({json:current(0,-38.7,1,'Asia/Seoul',100)}));
  await page.goto('/badge/?tab=weather');
  await expect(page.locator('#weather-report')).toContainText('글꼴');
  await expect(page.locator('#weather-download')).toBeDisabled();
  failFont = false;
  await page.locator('#weather-update').click();
  await expect(page.locator('#weather-download')).toBeEnabled();
  const info = await page.evaluate(async () => {
    const {drawWeatherFace} = await import('/badge/weather-face.mjs');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d',{alpha:false});
    let words = [], radius = 0, chipLeft;
    const chip = ctx.roundRect.bind(ctx);
    ctx.roundRect = (x,y,...rest) => {
      chipLeft = new DOMPoint(x,y).matrixTransform(ctx.getTransform()).x;
      return chip(x,y,...rest);
    };
    const draw = ctx.fillText.bind(ctx);
    ctx.fillText = (value,x,y) => {
      const m = ctx.measureText(value), matrix = ctx.getTransform();
      const left = new DOMPoint(x-m.actualBoundingBoxLeft,y).matrixTransform(matrix);
      const right = new DOMPoint(x+m.actualBoundingBoxRight,y).matrixTransform(matrix);
      words.push({value,font:ctx.font,left:left.x,right:right.x,baseline:left.y});
      for (const dx of [-m.actualBoundingBoxLeft,m.actualBoundingBoxRight]) {
        for (const dy of [-m.actualBoundingBoxAscent,m.actualBoundingBoxDescent]) {
          const p = new DOMPoint(x+dx,y+dy).matrixTransform(matrix);
          radius = Math.max(radius,Math.hypot(p.x-canvas.width/2,p.y-canvas.height/2));
        }
      }
      draw(value,x,y);
    };
    drawWeatherFace(canvas,null);
    const placeholderWords = words.length;
    const samples = [];
    for (const size of [128,368]) {
      canvas.width = canvas.height = size;
      for (const [degrees,humidity] of [['-38.7',100],['0',0],['36.8',95],['-4',7]]) {
        words = []; radius = 0; chipLeft = undefined;
        drawWeatherFace(canvas,{kind:'sun',isDay:true,temperature:degrees+'°C',humidity});
        samples.push({size, degrees, humidity, words, radius, chipLeft});
      }
    }
    return {placeholderWords, samples,
      loaded:[...document.fonts].some(face => face.family.includes('S-Core Dream Weather') && face.status === 'loaded')};
  });
  expect(info.loaded).toBe(true);
  expect(info.placeholderWords).toBe(0);
  for (const {size,degrees,humidity,words,radius,chipLeft} of info.samples) {
    expect(words.map(word => word.value)).toEqual([degrees,'°C',String(humidity),'%']);
    expect(words.every(word => word.font.includes('S-Core Dream Weather'))).toBe(true);
    const [temp,celsius,moisture,percent] = words;
    expect(words.every(word => Math.abs(word.baseline-temp.baseline)<.01)).toBe(true);
    expect(chipLeft-celsius.right).toBeGreaterThan(size*.06);
    expect(moisture.left).toBeGreaterThan(chipLeft);
    expect(celsius.left-temp.right).toBeGreaterThan(size*.006);
    expect(percent.left-moisture.right).toBeGreaterThan(size*.006);
    expect(radius).toBeLessThan(size*.48);
  }
});

test('weather charm artwork can be retried and every sky moves above stationary readings', async ({page}) => {
  let offline = true;
  await page.route('**/art/weather-felt.webp',route => offline ? route.abort() : route.continue());
  await page.route(forecast,route => route.fulfill({json:current()}));
  await page.goto('/badge/?tab=weather');
  await expect(page.locator('#weather-report')).toContainText('날씨 그림');
  await expect(page.locator('#weather-download')).toBeDisabled();
  offline = false;
  await page.locator('#weather-update').click();
  await expect(page.locator('#weather-download')).toBeEnabled();
  const scenes = await page.evaluate(async () => {
    const {drawWeatherFace} = await import('/badge/weather-face.mjs');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 200;
    const ctx = canvas.getContext('2d',{alpha:false});
    const kinds = ['sun','moon','partly','cloud','rain','snow','fog','storm'];
    return kinds.map(kind => {
      const weather = {kind,isDay:kind !== 'moon',temperature:'8°C',humidity:57};
      drawWeatherFace(canvas,weather,0);
      const first = ctx.getImageData(0,0,200,200).data;
      drawWeatherFace(canvas,weather,8);
      const next = ctx.getImageData(0,0,200,200).data;
      const below = 200*110*4;
      return {
        kind, moves:first.subarray(0,below).some((v,i) => v !== next[i]),
        readingsFixed:first.subarray(below).every((v,i) => v === next[below+i])
      };
    });
  });
  for (const scene of scenes) {
    expect(scene.moves,scene.kind).toBe(true);
    expect(scene.readingsFixed,scene.kind).toBe(true);
  }
});

test('radio weather movie is prepared once, loops at native size and retains the right city and data source',async({page})=>{
  await page.route(forecast,r=>r.fulfill({json:current()}));
  await page.goto('/badge/studio/?tab=weather');
  await expect(page.locator('#weather-download')).toBeEnabled();
  const data=await page.evaluate(async()=>{
    const {weatherMovie,smallerWeatherMovie,encodeExpression}=await import('/badge/media.mjs');
    const {inspectMovie}=await import('/badge/check/avi.mjs');
    const value={city:'광주',kind:'rain',isDay:true,temperature:'7.5°C',humidity:82};
    const size={width:368,height:368};
    const old=await encodeExpression({weather:value},{...size,jpegQuality:.58});
    const radio=await weatherMovie(value,true);
    const retry=await smallerWeatherMovie(value,size);
    const r=inspectMovie(retry);
    const recheck=await smallerWeatherMovie({...value,temperature:'12°C'},size);
    const phase=i=>retry.slice(...r.video[i]);
    const recovery={bytes:retry.length,frames:r.frames,width:r.width,seconds:r.seconds,
      changed:retry.some((v,i)=>v!==recheck[i]),moved:phase(0).some((v,i)=>v!==phase(1)[i])};
    const a=inspectMovie(radio),usb=inspectMovie(await weatherMovie(value));
    const other=await weatherMovie({...value,humidity:72},true);
    const small=inspectMovie(await weatherMovie(value,true,{width:240,height:240}));
    const pic=i=>radio.slice(...a.video[i]);
    return {recovery,old:old.length,bytes:radio.length,same:radio===await weatherMovie(value,true),size:a.width,
      seconds:a.seconds,frames:a.frames,full:usb.frames,small:small.width,
      moved:pic(0).some((v,i)=>v!==pic(2)[i]),changed:radio.some((v,i)=>v!==other[i]),credit:new TextDecoder().decode(radio.slice(0,5746)).includes('Open-Meteo')};
  });
  expect(data).toMatchObject({same:true,size:368,seconds:2,frames:8,full:32,small:240,moved:true,changed:true,credit:true});
  expect(data.bytes).toBeLessThan(data.old*.32);
  expect(data.recovery).toMatchObject({frames:4,width:368,seconds:2,changed:true,moved:true});
  expect(data.recovery.bytes).toBeLessThan(data.bytes*.6);
  if(process.env.NEWS_SHOTS)console.log('Weather radio bytes',data.old,data.bytes,data.recovery.bytes);
});

test('a transient BAG disconnect waits for the chosen folder, writes once and supports cancellation',async({page})=>{
  await page.addInitScript(()=>{
    window.available=false;window.writes=0;window.pickers=0;
    window.showDirectoryPicker=async()=>{
      window.pickers++;
      const bag=await (await navigator.storage.getDirectory()).getDirectoryHandle('BAG',{create:true});
      return {
        name:'BAG',
        values(){
          if(!window.available)throw new DOMException('Disconnected','NotFoundError');
          return bag.values();
        },
        getFileHandle(name,options){if(options?.create)window.writes++;return bag.getFileHandle(name,options);}
      };
    };
  });
  await page.route(forecast,r=>r.fulfill({json:current()}));
  await page.goto('/badge/studio/?tab=weather');
  await page.click('#usb-save');
  await expect(page.locator('#status')).toContainText('USB 연결 대기');
  await page.click('#cancel');
  await expect(page.locator('#status')).toContainText('취소');
  await page.click('#usb-save');
  await expect(page.locator('#status')).toContainText('USB 연결 대기');
  await page.evaluate(()=>{window.available=true;});
  await expect(page.locator('#status')).toContainText('저장 완료');
  expect(await page.evaluate(()=>[window.writes,window.pickers])).toEqual([1,2]);
  await expect(page.locator('#check-saved')).toBeVisible();
});

test('small weather link prepares a small movie first, reports lost setup without distance and leaves USB available',async({page})=>{
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    window.linkAttempts=0;
    const device=new EventTarget();
    device.id='link-test';
    device.gatt={
      connected:false,
      async connect(){window.linkAttempts++;this.connected=true;return this;},
      async getPrimaryService(){this.disconnect(); throw new DOMException('disconnected','NetworkError');},
      disconnect(){this.connected=false;device.dispatchEvent(new Event('gattserverdisconnected'));}
    };
    Object.defineProperty(navigator,'bluetooth',{configurable:true,value:{requestDevice:async()=>device}});
  });
  await page.route(forecast,r=>r.fulfill({json:current()}));
  await page.goto('/badge/studio/?tab=weather&ble=small');
  await expect(page.locator('#status')).toContainText('작은 날씨 영상으로 바로');
  await page.click('#send');
  await expect(page.locator('#status')).toContainText('잠시 후 같은 배지');
  await expect(page.locator('#status')).toContainText('다른 앱');
  await expect(page.locator('#status')).toContainText('배지 기능 확인 중');
  await expect(page.locator('#status')).not.toContainText('가까이');
  expect(await page.evaluate(()=>window.linkAttempts)).toBe(2);
  await expect(page.locator('#send')).toBeEnabled();
  await expect(page.locator('#weather-download')).toBeEnabled();
  const next=page.waitForEvent('download');
  await page.click('#weather-download');
  const video=await fs.readFile(await (await next).path());
  expect(video.readUInt32LE(48)).toBe(32);
  expect(errors).toEqual([]);
});
