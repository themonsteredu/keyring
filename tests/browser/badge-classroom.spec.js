const {observe}=require('./helpers-observer');
const {test,expect}=require('@playwright/test');
const fs=require('node:fs/promises');
test('entrance shows real archival provenance when the official feed cannot be reached, teacher, student and solo entries work',async({page})=>{
 await page.route('**/functions/v1/keyring-kma-lesson',route=>route.abort());
 await page.goto('/badge/');await expect(page.locator('.tag')).toHaveText('보관된 실제 관측표');
 await expect(page.locator('main')).not.toContainText('키링');
 await expect(page.locator('#main-question')).toContainText('날씨를 전하는 사람들');
 await expect(page.locator('#teacher-go')).toHaveAttribute('href',/role=teacher&station=156&at=/);
 await page.locator('#station').selectOption('165');await expect(page.locator('#solo-go')).toHaveAttribute('href',/station=165&at=/);
 await expect(page.locator('#record-preview')).toContainText('목포 관측소');
 await page.locator('#join-code').fill('abcdf01');await expect(page.locator('#join-code')).toHaveValue('ABCDF01');
});
test('the newsroom header links directly to the standalone studio without a class code or observation feed',async({page})=>{
 await page.route('**/functions/v1/keyring-kma-lesson',route=>route.abort());
 for(const [width,height] of [[320,568],[1280,720]]){
   await page.setViewportSize({width,height});
   await page.goto('/badge/');
   const shortcut=page.getByRole('link',{name:'키링 스튜디오 바로가기'});
   await expect(shortcut).toBeInViewport({ratio:1});
   await expect(shortcut).toHaveAttribute('href','/badge/studio/');
   await expect(page.locator('#join-code')).toHaveValue('');
   await shortcut.click();
   await expect(page).toHaveURL(/\/badge\/studio\/$/);
   await expect(page.locator('#badge-workspace .blocklySvg')).toBeVisible();
   await page.click('#preset-tab');
   await expect(page.locator('#preset-tab')).toHaveAttribute('aria-pressed','true');
 }
});
test('career exploration and two school news reports precede editable expressions for two teams and solo',async({browser})=>{
 test.skip(process.env.KEYRING_LIVE_CLASS!=='1','Opt in to create a temporary real class');
 test.setTimeout(390000);
 const pin=process.env.KEYRING_TEACHER_PIN;expect(pin?.length).toBe(4);
 const baseURL=process.env.KEYRING_CLASS_SITE||'http://127.0.0.1:8765',config={baseURL,ignoreHTTPSErrors:true};
 if(process.env.HTTPS_PROXY){const p=new URL(process.env.HTTPS_PROXY);config.proxy={server:p.origin,username:decodeURIComponent(p.username),password:decodeURIComponent(p.password),bypass:'localhost,127.0.0.1'};}
 const contexts=[],ready={timeout:48000};
 async function device(width,height){const c=await browser.newContext({...config,viewport:{width,height}});contexts.push(c);return c.newPage();}
 const teacher=await device(1280,820),one=await device(390,844),two=await device(810,900),solo=await device(380,820);
 async function join(p,code){await p.goto('/badge/');await p.locator('#join-code').fill(code);await p.getByRole('button',{name:'학생 입장'}).click();await expect(p.locator('#room')).toBeVisible(ready);}
 function getRoom(p,kind){
   return p.waitForResponse(r=>r.url().endsWith('/keyring-kma-lesson')&&r.request().method()==='POST'&&
     r.request().postDataJSON().action===kind,ready).then(r=>r.json());
 }
 async function access(value){
   await expect(teacher.locator('#teacher-pin')).toBeVisible(ready);
   await teacher.fill('#teacher-pin',value);await teacher.click('#open-teacher');
 }
 async function forward(i){
   await teacher.click('#next-stage');await expect(teacher.locator('.topic-'+i)).toBeVisible(ready);
 }
 async function slide(p,sel,n){
   await p.locator(sel).evaluate((el,n)=>{el.value=n;el.dispatchEvent(new Event('input'));},n);
 }
 async function solve(p,wrong=false){
   await observe(p,{testMistakes:wrong});
   await p.click('#to-daily');
   await expect(p.locator('#compare')).toBeVisible(ready);
   if(wrong){
     await p.click('#pick-high');await p.click('#pick-low');await p.click('#compare');
     await expect(p.locator('#action-status')).toContainText('낮은',ready);
   }
   await slide(p,'.hour-bar',6);await p.click('#pick-low');
   await slide(p,'.hour-bar',16);await p.click('#pick-high');await p.fill('#gap','10');await p.click('#compare');
   await expect(p.locator('#script')).toBeVisible(ready);
   await p.selectOption('#scope','observed');
   if(wrong){
     await p.fill('#script','오전 아홉 시가 가장 더웠습니다.');await p.click('#publish-script');
     await expect(p.locator('#action-status')).toContainText('단위');
     await p.reload();await expect(p.locator('#script')).toHaveValue('오전 아홉 시가 가장 더웠습니다.',ready);
   }
   await p.fill('#script','광주에서는 16시에 30.7도로 가장 더웠습니다. 아침 6시보다 10도 높았습니다.');
   await p.click('#publish-script');
   await expect(p.locator('#practice')).toBeVisible(ready);await p.click('#practice');await p.click('#practice');
   await expect(p.locator('body')).not.toContainText('키링');
 }
 async function play(p){
   await expect(p.locator('#play-day')).toBeVisible(ready);
   await p.selectOption('#priority','wet');await p.click('#play-day');await expect(p.locator('.outcome')).toContainText('표정 변화',ready);
   await p.click('#use-rules');
 }
 try{
   await teacher.goto('/badge/classroom/?role=teacher&station=156&mode=lab');
   await access('0000');await expect(teacher.locator('#pin-message')).toContainText('비밀번호',ready);
   const creation=getRoom(teacher,'create');await access(pin);
   const room=await creation;expect(room.report.activity).toBe('lab24');
   const a=room.report.rows.find(r=>r.id===room.station);
   await expect(teacher.locator('#room-code')).toHaveText(room.code,ready);
   expect(await teacher.evaluate(p=>[location.href,document.body.innerText,...Object.values(sessionStorage)].some(x=>x.includes('"'+p+'"')),pin)).toBe(false);
   await expect(teacher.locator('.deck-steps button')).toHaveCount(7);
   await Promise.all([join(one,room.code),join(two,room.code)]);
   await expect(one.locator('.task.wait')).toBeVisible(ready);
   await expect(one.locator('.coach')).toHaveCount(0);
   for(let i=1;i<=6;i++){
     await forward(i);
     if(i===2||i===5){
       const video=teacher.locator('video');
       await video.evaluate(v=>v.play());
       await expect.poll(()=>video.evaluate(v=>v.currentTime),ready).toBeGreaterThan(.5);
       expect(await video.evaluate(v=>v.duration)).toBeGreaterThan(55);
       await video.evaluate(v=>{v.currentTime=21;});
       await expect.poll(()=>video.evaluate(v=>v.readyState),ready).toBeGreaterThan(1);
       await video.evaluate(v=>v.pause());
     }
     if(i===3||i===6)await teacher.click('#reveal');
     if(i===4){await teacher.click('#simulate-link');await expect(teacher.locator('.forecast-evidence')).toContainText('위성');
       await teacher.click('#simulate-link');await expect(teacher.locator('.forecast-evidence')).toContainText('바람');}
   }
   await expect(two.locator('.task.wait')).toBeVisible();await forward(7);
   await Promise.all([solve(one,true),solve(two)]);
   await expect(one.locator('.pause')).toBeVisible(ready);
   await expect(teacher.locator('#groups summary')).toContainText('원고 완성 2',ready);await forward(8);
   await teacher.reload();await access(pin);
   await expect(teacher.locator('#room-code')).toHaveText(room.code,ready);await expect(teacher.locator('.topic-8')).toBeVisible(ready);
   await forward(9);await Promise.all([play(one),play(two)]);
   await expect(teacher.locator('#groups summary')).toContainText('실험 완료 2',ready);
   await expect(one.locator('#decorate')).toBeHidden();await forward(10);
   await expect(two.locator('#decorate')).toBeVisible(ready);
   await two.reload();await expect(two.locator('#decorate')).toBeVisible(ready);await two.click('#decorate');
   await expect(two.locator('#code-status')).toContainText('하루의 표정',ready);
   await two.click('#run-code');await expect(two.locator('#stop-code')).toBeEnabled(ready);
   await two.click('#stop-code');await two.click('#weather-tab');
   await expect(two.locator('#caption')).toContainText(a.temp+'°C · 습도 '+a.rh+'%',ready);
   await expect(two.locator('#weather-kma-credit a')).toHaveAttribute('href',/weather.go.kr/);
   const wait=two.waitForEvent('download');await two.locator('#weather-download').click();const file=await wait;
   expect(file.suggestedFilename()).toBe('MOAKIT.AVI');
   const data=await fs.readFile(await file.path());expect(data.subarray(0,8000).toString('latin1')).toContain('ASOS station '+a.id);
   await teacher.locator('#demo').click();
   await expect(teacher.locator('#caption')).toContainText(a.temp+'°C · 습도 '+a.rh+'%',ready);
   await teacher.locator('#activity-back').click();await access(pin);
   await expect(teacher.locator('#room-code')).toHaveText(room.code,ready);
   await forward(11);
   await solo.goto('/badge/solo/?station=156&mode=lab');await expect(solo.locator('#start-career')).toBeVisible(ready);await solo.click('#start-career');await solve(solo);await solo.click('#part-two');await play(solo);
   await expect(solo.locator('#decorate')).toBeVisible(ready);
   for(const p of [teacher,one,two,solo])expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{
   if(await teacher.locator('#close-class').isVisible()){
     teacher.once('dialog',d=>d.accept());await teacher.locator('#close-class').click();
     await expect(teacher.locator('#connection-title')).toContainText('종료',ready);
   }
   for(const c of contexts)await c.close();
 }
});
