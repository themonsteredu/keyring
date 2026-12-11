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
test('live inquiry keeps free predictions, checks real comparisons and provenance, projects reasoning and exports the official record',async({browser})=>{
 test.skip(process.env.KEYRING_LIVE_CLASS!=='1','Opt in to create a temporary real class');
 test.setTimeout(330000);
 const baseURL=process.env.KEYRING_CLASS_SITE||'http://127.0.0.1:8765',config={baseURL,ignoreHTTPSErrors:true};
 if(process.env.HTTPS_PROXY){const p=new URL(process.env.HTTPS_PROXY);config.proxy={server:p.origin,username:decodeURIComponent(p.username),password:decodeURIComponent(p.password),bypass:'localhost,127.0.0.1'};}
 const contexts=[],ready={timeout:32000};
 async function device(width,height){const c=await browser.newContext({...config,viewport:{width,height}});contexts.push(c);return c.newPage();}
 const teacher=await device(1280,820),one=await device(390,844),two=await device(810,900),solo=await device(380,820);
 const next=async(p,label)=>{await p.locator('#next-stage').click();await expect(p.locator('nav [aria-current=step]')).toHaveText(label,ready);};
 async function join(p,code){await p.goto('/badge/');await p.locator('#join-code').fill(code);await p.getByRole('button',{name:'학생 입장'}).click();await expect(p.locator('#room')).toBeVisible(ready);}
 async function plan(p,peer,metric){
  await p.locator('#plan-peer').selectOption(peer.id);await p.locator('#plan-metric').selectOption(metric);
  await p.locator('#plan-prediction').selectOption('unsure');await p.locator('#plan-reason').fill('같은 시각이라도 바다와의 거리나 지형까지 알아야 예상할 수 있을 것 같다.');
  await p.locator('#submit-plan').click();await expect(p.locator('.success')).toContainText('저장한 예상',ready);
 }
 async function compare(p,a,b,m,wrong=false){
  const d=Math.round(a[m]*10)-Math.round(b[m]*10),gap=Math.abs(d)/10;
  await p.locator('#finding-direction').selectOption(d>0?'target':d<0?'peer':'equal');
  await p.locator('#finding-conclusion').fill('이 시각의 두 지점만 비교했다. 다른 날에도 같은지는 아직 알 수 없다.');
  if(wrong){await p.locator('#finding-gap').fill(String(gap+2));await p.locator('#submit-finding').click();await expect(p.locator('.inv-result')).toContainText('빼 보세요',ready);}
  await p.locator('#finding-gap').fill(String(gap));await p.locator('#submit-finding').click();await expect(p.locator('.success')).toContainText('차이',ready);
 }
 async function audit(p,a,b,n){
   const field=(n+Number(a.id))%2?'rh':'temp';
   await expect(p.locator('#receive')).toHaveCount(0);await p.locator('#audit-field').selectOption(field);await p.locator('#audit-from').selectOption(b.id);
   await p.locator('#audit-evidence').fill('보낸 지점 번호 '+b.id+'와 기준 지점 '+a.id+'를 원본 표에서 대조했다.');
   if(n===1){await p.locator('#audit-value').fill(String(a[field]+1));await p.locator('#submit-audit').click();await expect(p.locator('.inv-result')).toContainText('수치를 다시',ready);}
   await p.locator('#audit-value').fill(String(a[field]));await p.locator('#submit-audit').click();await expect(p.locator('.success')).toContainText('검증한 수정본',ready);
   await p.locator('#receive').click();await expect(p.locator('.receipt')).toContainText('웹앱에 도착',ready);await expect(p.locator('.receipt .values')).toContainText(a.rh+'%');
 }
 try {
  await teacher.goto('/badge/');await expect(teacher.locator('#station option')).not.toHaveCount(1,ready);await teacher.locator('#station').selectOption('156');
  const creation=teacher.waitForResponse(r=>r.url().endsWith('/keyring-kma-lesson')&&r.request().method()==='POST'&&r.request().postDataJSON().action==='create');
  await teacher.locator('#teacher-go').click();const room=await (await creation).json();expect(room.inquiry).toBe(true);
  await expect(teacher.locator('#room')).toBeVisible(ready);
  const a=room.report.rows.find(r=>r.id===room.station),others=room.report.rows.filter(r=>r.id!==a.id),b=others[0],c=others[1]??b;
  await join(one,room.code);await join(two,room.code);await expect(teacher.locator('#inq-meter')).toContainText('2모둠 참여',ready);
  await one.locator('#submit-plan').click();await expect(one.locator('.success')).toHaveCount(0);
  await Promise.all([plan(one,b,'rh'),plan(two,c,'temp')]);await teacher.reload();await expect(teacher.locator('#room-code')).toHaveText(room.code,ready);
  await next(teacher,'관측 비교');
  await one.locator('#finding-conclusion').fill('작성 중인 생각');await one.reload();await expect(one.locator('#finding-conclusion')).toHaveValue('작성 중인 생각',ready);
  await Promise.all([compare(one,a,b,'rh',true),compare(two,a,c,'temp')]);
  await teacher.locator('#project-team').selectOption('1');await expect(teacher.locator('#project-work')).toContainText('다른 날에도',ready);
  await teacher.locator('#teacher-question').fill('다른 날에도 그렇다고 말하려면 어떤 기록이 필요할까?');await teacher.locator('#send-question').click();
  await expect(one.locator('#teacher-questions')).toContainText('어떤 기록이 필요',ready);await expect(two.locator('#teacher-questions')).toBeHidden();
  await one.locator('#teacher-questions textarea').fill('같은 두 지점의 관측 시각을 맞춰 여러 날을 비교해야 해요.');await one.locator('#teacher-questions button').click();
  await expect(teacher.locator('#project-history')).toContainText('여러 날',ready);
  await next(teacher,'전달 오류 검증');await Promise.all([audit(one,a,b,1),audit(two,a,c,2)]);
  await two.reload();await expect(two.locator('.receipt')).toContainText('웹앱에 도착',ready);await expect(teacher.locator('#inq-meter')).toContainText('원본 받기 2',ready);
  await next(teacher,'키링 꾸미기');await two.locator('#decorate').click();
  await expect(two.locator('#caption')).toContainText(a.temp+'°C · 습도 '+a.rh+'%',ready);await expect(two.locator('#weather-kma-credit a')).toHaveAttribute('href',/weather.go.kr/);
  const wait=two.waitForEvent('download');await two.locator('#weather-download').click();const file=await wait;expect(file.suggestedFilename()).toBe('MOAKIT.AVI');
  const data=await fs.readFile(await file.path());expect(data.subarray(0,8000).toString('latin1')).toContain('ASOS station '+a.id);
  await solo.goto('/badge/solo/?station=156');await expect(solo.locator('#plan-peer')).toBeVisible(ready);await plan(solo,b,'rh');await next(solo,'관측 비교');await expect(solo.locator('.source-panel')).toContainText(b.station);
  for(const p of [teacher,one,two,solo])expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{
   if(await teacher.locator('#close-class').isVisible()){teacher.once('dialog',d=>d.accept());await teacher.locator('#close-class').click();await expect(teacher.locator('#connection-title')).toContainText('종료',ready);}
   for(const c of contexts)await c.close();
 }
});
