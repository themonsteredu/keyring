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
test('weather relay from official data works with two teams, one solo device and a teacher',async({browser})=>{
 test.skip(process.env.KEYRING_LIVE_CLASS!=='1','Opt in to create a temporary real class');
 test.setTimeout(330000);
 const baseURL=process.env.KEYRING_CLASS_SITE||'http://127.0.0.1:8765',config={baseURL,ignoreHTTPSErrors:true};
 if(process.env.HTTPS_PROXY){const p=new URL(process.env.HTTPS_PROXY);config.proxy={server:p.origin,username:decodeURIComponent(p.username),password:decodeURIComponent(p.password),bypass:'localhost,127.0.0.1'};}
 const contexts=[],ready={timeout:32000};
 async function device(width,height){const c=await browser.newContext({...config,viewport:{width,height}});contexts.push(c);return c.newPage();}
 const teacher=await device(1280,820),one=await device(390,844),two=await device(810,900),solo=await device(380,820);
 const next=async(p,label)=>{await p.locator('#next-stage').click();await expect(p.locator('nav [aria-current=step]')).toHaveText(label,ready);};
 async function join(p,code){await p.goto('/badge/');await p.locator('#join-code').fill(code);await p.getByRole('button',{name:'학생 입장'}).click();await expect(p.locator('#room')).toBeVisible(ready);}
 function getRoom(p,kind){
   return p.waitForResponse(r=>r.url().endsWith('/keyring-kma-lesson')&&r.request().method()==='POST'&&
     r.request().postDataJSON().action===kind,ready).then(r=>r.json());
 }
 async function search(p,r,wrong){
   await expect(p.locator('.ticket-card .observed')).toContainText(r.observedAt.slice(11,16),ready);
   await expect(p.locator('textarea')).toHaveCount(0);
   await p.locator('#pass').click();
   await expect(p.locator('#station-pick')).toBeVisible(ready);
   await p.selectOption('#station-pick',r.id);
   if(wrong){
     await p.fill('#hour-pick',String((Number(r.observedAt.slice(11,13))+1)%24));
     await p.click('#lookup');await expect(p.locator('#action-status')).toContainText('시각',ready);
     await p.reload();await expect(p.locator('#station-pick')).toHaveValue(r.id,ready);
   }
   await p.fill('#hour-pick',r.observedAt.slice(11,13));await p.click('#lookup');
 }
 async function put(p,r){
   await expect(p.locator('.tray')).toBeVisible(ready);
   await p.locator('[data-value="temp"]').click();await p.locator('[data-slot="rh"]').click();
   await expect(p.locator('#action-status')).toContainText('단위');
   await p.locator('[data-slot="temp"]').click();await expect(p.locator('[data-slot="temp"]')).toContainText(r.temp+'°C');
   await p.locator('[data-value="rh"]').click();await p.locator('[data-slot="rh"]').click();
   await expect(p.locator('.success')).toContainText('전달 완료',ready);
 }
 try{
   const creation=getRoom(teacher,'create');
   await teacher.goto('/badge/classroom/?role=teacher&station=156');
   const room=await creation;expect(room.report.activity).toBe('relay');
   const a=room.report.rows.find(r=>r.id===room.station);
   await expect(teacher.locator('#room-code')).toHaveText(room.code,ready);
   await Promise.all([join(one,room.code),join(two,room.code)]);
   await expect(one.locator('.task.wait')).toBeVisible(ready);
   await next(teacher,'2관측');await Promise.all([search(one,a,true),search(two,a,false)]);
   await expect(one.locator('.found')).toBeVisible(ready);
   await teacher.reload();await expect(teacher.locator('#room-code')).toHaveText(room.code,ready);
   await next(teacher,'3전달');await Promise.all([put(one,a),put(two,a)]);
   await expect(teacher.locator('#groups summary')).toContainText('전달 완료 2',ready);
   await next(teacher,'4정리');await two.reload();
   await expect(two.locator('.success')).toBeVisible(ready);await expect(two.locator('#decorate')).toHaveCount(0);
   await next(teacher,'5꾸미기');await expect(two.locator('#decorate')).toBeVisible(ready);await two.locator('#decorate').click();
   await expect(two.locator('#caption')).toContainText(a.temp+'°C · 습도 '+a.rh+'%',ready);
   await expect(two.locator('#weather-kma-credit a')).toHaveAttribute('href',/weather.go.kr/);
   const wait=two.waitForEvent('download');await two.locator('#weather-download').click();const file=await wait;
   expect(file.suggestedFilename()).toBe('MOAKIT.AVI');
   const data=await fs.readFile(await file.path());expect(data.subarray(0,8000).toString('latin1')).toContain('ASOS station '+a.id);
   await teacher.locator('#demo').click();
   await expect(teacher.locator('#caption')).toContainText(a.temp+'°C · 습도 '+a.rh+'%',ready);
   await teacher.locator('#activity-back').click();
   await expect(teacher.locator('#room-code')).toHaveText(room.code,ready);
   await expect(teacher.locator('#demo')).toBeVisible(ready);
   const creationSolo=getRoom(solo,'solo');
   await solo.goto('/badge/solo/?station=156');
   const single=await creationSolo,b=single.report.rows.find(r=>r.id===single.station);
   await search(solo,b,false);await put(solo,b);await expect(solo.locator('#decorate')).toBeVisible(ready);
   for(const p of [teacher,one,two,solo])expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{
   if(await teacher.locator('#close-class').isVisible()){
     teacher.once('dialog',d=>d.accept());await teacher.locator('#close-class').click();
     await expect(teacher.locator('#connection-title')).toContainText('종료',ready);
   }
   for(const c of contexts)await c.close();
 }
});
