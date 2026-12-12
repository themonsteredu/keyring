const {test,expect}=require('@playwright/test');
const crypto=require('node:crypto');

async function saved(page) {
  await page.locator('#usb-save').click();
  await expect(page.locator('#check-saved')).toBeVisible();
  const contents=await page.evaluate(async()=>{
    const bag=await window.showDirectoryPicker(), names=[];
    for await (const name of bag.keys()) names.push(name);
    if (names.length!==1) throw new Error('Expected only the latest studio work');
    const file=await (await bag.getFileHandle(names[0])).getFile();
    const b=new Uint8Array(await file.arrayBuffer());let binary='';
    for(let i=0;i<b.length;i+=8192)binary+=String.fromCharCode(...b.subarray(i,i+8192));
    return {name:file.name, data:btoa(binary)};
  });
  const buffer=Buffer.from(contents.data,'base64');
  await expect(page.locator('#check-saved')).toHaveAttribute('href', '/badge/check/#'+crypto.createHash('sha256').update(buffer).digest('hex'));
  return {buffer,name:contents.name,mimeType:'video/x-msvideo'};
}

test('USB result checks actual bytes in a separate tab, no upload or second write',async({page})=>{
  await page.addInitScript(()=>{
    window.showDirectoryPicker=async()=>(await navigator.storage.getDirectory()).getDirectoryHandle('BAG',{create:true});
  });
  await page.goto('/badge/studio/?eye=glow&mood=loop');
  await expect(page.locator('#check-saved')).toBeHidden();
  const a=await saved(page);
  await page.getByRole('button',{name:'분홍 사선눈'}).click();
  const b=await saved(page);
  const opened=page.waitForEvent('popup');await page.click('#check-saved');
  const check=await opened;await check.waitForLoadState('networkidle');
  const sent=[];check.on('request',r=>sent.push(r.url()));
  await check.setInputFiles('#file',b);
  await expect(check.locator('#status')).toContainText('일치해요');
  await expect(check.locator('#info')).toContainText('4초  ·  32프레임');
  await check.click('#play');await expect(check.locator('#position')).not.toHaveValue('0');
  await check.fill('#position','31');await expect(check.locator('#play')).toHaveText('재생');
  await check.setInputFiles('#file',a);await expect(check.locator('#status')).toContainText('다른 파일');
  await check.setInputFiles('#file',{...b,buffer:b.buffer.subarray(0,b.buffer.length-12)});
  await expect(check.locator('#status')).toContainText('손상');
  await expect(check.locator('#player')).toBeHidden();
  await check.setInputFiles('#file',{...b,buffer:Buffer.alloc(0)});
  await expect(check.locator('#status')).toContainText('비어');
  await expect(check.locator('#preview')).toBeHidden();
  expect(sent).toEqual([]);
});
test('standalone checker identifies a dark movie, then reads audio and video without claiming a device match',async({page})=>{
  await page.setViewportSize({width:320,height:680});await page.goto('/badge/check/');
  const make=async color=>{
    const raw=await page.evaluate(async color=>{
      const {buildMjpgAvi}=await import('/badge/vendor/avi-builder.mjs');
      const canvas=document.createElement('canvas');canvas.width=canvas.height=100;
      const c=canvas.getContext('2d');c.fillStyle=color;c.fillRect(0,0,100,100);
      const jpeg=new Uint8Array(await (await new Promise(r=>canvas.toBlob(r,'image/jpeg'))).arrayBuffer());
      const bytes=buildMjpgAvi([jpeg,jpeg],{width:100,height:100,fps:8,audio:new Int16Array(4000),sampleRate:16000});
      return btoa(String.fromCharCode(...bytes));
    },color);
    return {name:'MOAKIT.AVI',mimeType:'video/x-msvideo',buffer:Buffer.from(raw,'base64')};
  };
  await page.setInputFiles('#file',await make('#000'));
  await expect(page.locator('#status')).toContainText('검게');
  await page.setInputFiles('#file',await make('#abc'));
  await expect(page.locator('#status')).toContainText('영상 전체');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
