const {test,expect}=require('@playwright/test');
const endpoint='**/functions/v1/keyring-kma-lesson';
test('teacher entry is gated, seven screens fit a laptop and student access opens only on command',async({page})=>{
  await page.setViewportSize({width:1280,height:720});
  const {archive}=await import('../../web/badge/kma/archive.mjs');
  const state={role:'teacher',code:'C0DF11A',station:'156',stage:0,opened:0,report:{...archive,activity:'lab24'},revision:1,groups:[]};
  let calls=0;
  await page.route(endpoint,route=>{
    calls++;
    const {action,data}=route.request().postDataJSON();
    if(['create','resume'].includes(action)&&data.pin!=='9876')return route.fulfill({status:403,json:{error:'PIN',message:'교사 비밀번호를 확인해 주세요.'}});
    if(action==='stage'){state.stage=data.stage;state.opened=Math.max(data.stage,state.opened);state.revision++;}
    return route.fulfill({json:state});
  });
  await page.goto('/badge/classroom/?role=teacher&pin=9876');
  await expect(page.locator('#teacher-pin')).toHaveAttribute('type','password');expect(calls).toBe(0);
  await page.fill('#teacher-pin','7777');await page.click('#open-teacher');
  await expect(page.locator('#pin-message')).toContainText('비밀번호');
  await expect(page.locator('#room')).toBeHidden();
  await page.fill('#teacher-pin','9876');await page.click('#open-teacher');
  await expect(page.locator('#room-code')).toHaveText(state.code);
  await expect(page.locator('.deck-steps button')).toHaveCount(7);
  for(let i=0;i<7;i++){
    await expect(page.locator('.topic-'+i)).toBeVisible();
    expect(state.opened).toBe(0);
    await page.locator('.coach summary').click();await expect(page.locator('.cue p')).toHaveCount(2);
    await page.locator('.coach summary').click();
    if(i===2||i===5)await expect(page.locator('video')).toHaveAttribute('src',/\.mp4/);
    if(i===6){await page.click('#reveal');await expect(page.locator('.eyes-result canvas')).toHaveCount(2);}
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.keyboard.press('ArrowRight');
  }
  await expect(page.locator('.topic-7')).toBeVisible();expect(state.opened).toBe(1);
  await page.reload();await expect(page.locator('#teacher-pin')).toHaveValue('');
  await page.fill('#teacher-pin','9876');await page.click('#open-teacher');
  await expect(page.locator('.topic-7')).toBeVisible();
});
test('phone day challenge maps selected conditions into editable blocks and preserves the data tab',async({page})=>{
  await page.setViewportSize({width:320,height:680});
  const {archive}=await import('../../web/badge/kma/archive.mjs');
  const state={role:'solo',code:'BEEC007',station:'156',stage:0,opened:3,report:{...archive,activity:'lab24'},revision:1,groups:[],me:{num:1}};
  await page.route(endpoint,route=>{
    const {action,data}=route.request().postDataJSON();
    if(action==='range')state.me.identified=data.low===6&&data.high===16;
    if(action==='limit')state.me.matched=data.hot===28;
    if(action==='receive')state.me.receipt={provider:'KMA-ASOS',record:archive.rows.find(r=>r.id==='156'),receivedAt:new Date().toISOString()};
    return route.fulfill({json:state});
  });
  await page.goto('/badge/solo/?station=156');
  const hour=page.locator('.hour-bar');
  await hour.fill('6');await page.click('#pick-low');await hour.fill('16');await page.click('#pick-high');
  await page.click('#compare');await page.locator('#hot').fill('28');await page.click('#set-limit');
  await expect(page.locator('#rule-hot')).toHaveValue('28');
  await expect(page.locator('.coach')).toHaveCount(0);
  await page.locator('.player input').fill('6');await expect(page.locator('.reason')).toContainText('기온');
  await page.selectOption('#priority','wet');await expect(page.locator('.reason')).toContainText('습도');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.clock.install();await page.click('#play-day');await page.clock.fastForward(21000);
  await expect(page.locator('.outcome')).toContainText('표정 변화');
  await page.click('#use-rules');await page.click('#decorate');await expect(page.locator('#code-status')).toContainText('하루의 표정');
  expect(await page.evaluate(()=>Blockly.getMainWorkspace().getBlocksByType('badge_wait',false).reduce((n,b)=>n+Math.round(b.getFieldValue('SECONDS')*8),0))).toBe(160);
  await page.click('#weather-tab');await expect(page.locator('#weather-report')).toContainText('기상청');
});
