const {test,expect}=require('@playwright/test');
const fs=require('node:fs/promises');
test('entrance shows real archival provenance when the official feed cannot be reached, teacher, student and solo entries work',async({page})=>{
 await page.route('**/functions/v1/keyring-kma-lesson',route=>route.abort());
 await page.goto('/badge/');await expect(page.locator('.tag')).toHaveText('보관된 실제 관측표');
 await expect(page.locator('#teacher-go')).toHaveAttribute('href',/role=teacher&station=156&at=/);
 await page.locator('#station').selectOption('165');await expect(page.locator('#solo-go')).toHaveAttribute('href',/station=165&at=/);
 await expect(page.locator('#record-preview')).toContainText('목포 관측소');
 await page.locator('#join-code').fill('abcdf01');await expect(page.locator('#join-code')).toHaveValue('ABCDF01');
});
test('live KMA teacher, two separately signed-in groups and a solo learner receive and export a fixed official observation',async({browser})=>{
 test.skip(process.env.KEYRING_LIVE_CLASS!=='1','Opt in to create temporary real classes');
 test.setTimeout(240000);
 const baseURL=process.env.KEYRING_CLASS_SITE||'http://127.0.0.1:8765',config={baseURL,ignoreHTTPSErrors:true};
 if(process.env.HTTPS_PROXY){const p=new URL(process.env.HTTPS_PROXY);config.proxy={server:p.origin,username:decodeURIComponent(p.username),password:decodeURIComponent(p.password),bypass:'localhost,127.0.0.1'};}
 const contexts=[],ready={timeout:32000};
 async function device(width,height){const c=await browser.newContext({...config,viewport:{width,height}});contexts.push(c);return c.newPage();}
 const teacher=await device(1280,820),one=await device(390,844),two=await device(810,900),solo=await device(380,820);
 const identify=async p=>{await p.locator('[data-answer=station]').click();await expect(p.locator('.success')).toContainText('측정',ready);};
 const check=async(p,id)=>{await p.locator('[data-station="'+id+'"]').click();await p.locator('#time-meaning').selectOption('observed');await p.locator('#confirm-row').click();await expect(p.locator('.success')).toContainText('%',ready);};
 const next=async(p,label)=>{await p.locator('#next-stage').click();await expect(p.locator('[aria-current=step]').first()).toHaveText(label,ready);};
 async function join(p,code){await p.goto('/badge/');await p.locator('#join-code').fill(code);await p.getByRole('button',{name:'학생 입장'}).click();await expect(p.locator('#room')).toBeVisible(ready);}
 try{
  await teacher.goto('/badge/');await expect(teacher.locator('#station option')).not.toHaveCount(1,ready);
  await teacher.locator('#station').selectOption('168');await teacher.locator('#teacher-go').click();await expect(teacher.locator('#room')).toBeVisible(ready);
  const code=await teacher.locator('#room-code').innerText();expect(code).toMatch(/^[A-F0-9]{7}$/);
  const numbers=await teacher.locator('.values strong').allInnerTexts();expect(numbers).toHaveLength(2);
  const stamp=await teacher.locator('.obs-time').innerText(),url=await teacher.locator('.observation-card a').getAttribute('href');
  await Promise.all([join(one,code),join(two,code)]);await expect(teacher.locator('#groups')).toContainText('2모둠 참여',ready);
  await expect(one.locator('.observation-card a')).toHaveAttribute('href',url);await expect(one.locator('.obs-time')).toHaveText(stamp);
  await Promise.all([identify(one),identify(two)]);await teacher.reload();await expect(teacher.locator('#room-code')).toHaveText(code,ready);
  await next(teacher,'관측표 읽기');await Promise.all([check(one,'168'),check(two,'168')]);
  await next(teacher,'웹앱으로 받기');await Promise.all([one,two].map(async p=>{await p.locator('#receive').click();await expect(p.locator('.receipt')).toContainText('웹앱에 도착',ready);}));
  await two.reload();await expect(two.locator('.receipt .obs-time')).toHaveText(stamp,ready);await expect(teacher.locator('#groups')).toContainText('기록 받기 2',ready);
  await next(teacher,'키링 꾸미기');await two.locator('#decorate').click();
  await expect(two.locator('#weather-report')).toContainText('여수 관측소',ready);
  await expect(two.locator('#caption')).toContainText(numbers[0]+' · 습도 '+numbers[1]);await expect(two.locator('#weather-kma-credit a')).toHaveAttribute('href',url);
  const wait=two.waitForEvent('download');await two.locator('#weather-download').click();const file=await wait;expect(file.suggestedFilename()).toBe('MOAKIT.AVI');
  const data=await fs.readFile(await file.path());expect(data.subarray(0,8000).toString('latin1')).toContain('ASOS station 168');
  await two.locator('#activity-back').click();await expect(two.locator('#decorate')).toBeVisible(ready);
  await solo.goto('/badge/solo/?station=156');await expect(solo.locator('#identity')).toContainText('혼자 탐구하기',ready);await identify(solo);
  await next(solo,'관측표 읽기');await check(solo,'156');await next(solo,'웹앱으로 받기');await solo.locator('#receive').click();await expect(solo.locator('.receipt')).toContainText('광주',ready);
  for(const p of [teacher,one,two,solo])expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{
   if(await teacher.locator('#close-class').isVisible()){teacher.once('dialog',d=>d.accept());await teacher.locator('#close-class').click();await expect(teacher.locator('#connection-title')).toContainText('종료',ready);}
   for(const c of contexts)await c.close();
 }
});
