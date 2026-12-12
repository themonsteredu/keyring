const {observe}=require('./helpers-observer');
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
    await expect(page.locator('.lesson-slide')).not.toContainText(/키링|분홍 눈|꾸미기/);
    if(i===0){
      await expect(page.locator('.job-list button')).toHaveCount(4);
      await page.locator('[data-role=mic]').click();await expect(page.locator('.job-detail')).toContainText('표현력');
    }
    if(i===3){
      await expect(page.locator('.obs-distance b').first()).toBeHidden();
      await page.click('#reveal');await expect(page.locator('.obs-distance b').first()).toHaveText('8.8 km');
    }
    if(i===6){await page.click('#reveal');await expect(page.locator('.reveal')).toContainText('원고 수정');}
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.keyboard.press('ArrowRight');
  }
  await expect(page.locator('.topic-7')).toBeVisible();expect(state.opened).toBe(1);
  await expect(page.locator('.obs-board .obs-row')).toHaveCount(8);
  await expect(page.locator('.obs-board')).not.toContainText('판단 보류');
  await page.getByRole('button',{name:'지점별'}).click();
  await expect(page.locator('.obs-board .obs-distance b').last()).toHaveText('14.0 km');
  await page.getByRole('button',{name:'풀이'}).click();
  await expect(page.locator('.obs-board')).toContainText('판단 보류');
  await page.getByRole('button',{name:'하루 기온'}).click();
  await expect(page.locator('.obs-board canvas')).toBeVisible();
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
    if(action==='read'){expect(data).toEqual({station:'156',meaning:'observed'});state.me.matched=true;}
    if(action==='receive')state.me.receipt={provider:'KMA-ASOS',record:archive.rows.find(r=>r.id==='156'),receivedAt:new Date().toISOString()};
    return route.fulfill({json:state});
  });
  await page.goto('/badge/solo/?station=156');
  await expect(page.locator('.job-list button')).toHaveCount(4);
  await page.click('#start-career');
  await observe(page,{testMistakes:true});
  await page.click('#to-daily');
  await page.locator('.obs-recall summary').click();await expect(page.locator('.handover-copy')).toContainText('분 단위');
  await page.locator('.obs-recall summary').click();
  const hour=page.locator('.hour-bar');
  await hour.fill('6');await page.click('#pick-low');await hour.fill('16');await page.click('#pick-high');
  await page.fill('#gap','9');await page.click('#compare');await expect(page.locator('#action-status')).toContainText('빼 보세요');
  await page.fill('#gap','10');await page.click('#compare');
  await page.selectOption('#scope','forecast');await page.click('#publish-script');
  await expect(page.locator('#action-status')).toContainText('예측 자료');
  await page.selectOption('#scope','observed');
  await page.fill('#script','광주 관측소에서 정오에 30.7도였습니다.');await page.click('#publish-script');
  await expect(page.locator('#action-status')).toContainText('시각');
  await page.reload();await expect(page.locator('#script')).toHaveValue(/정오/);
  await page.fill('#script','광주에서 가장 더웠던 때는 ');
  await page.getByRole('button',{name:'16시 넣기'}).click();await page.getByRole('button',{name:'30.7도 넣기'}).click();
  await page.click('#publish-script');
  await expect(page.locator('#final-script')).toContainText('16시30.7도');
  await page.click('#edit-story');await page.fill('#script','광주의 정시 기록은 16시 30.7도가 가장 높았습니다.');
  await page.click('#publish-script');await page.click('#practice');
  await expect(page.locator('.on-air')).toBeVisible();await page.click('#practice');
  await page.click('[data-role=board]');await expect(page.locator('.job-detail')).toContainText('수리력');
  await expect(page.locator('#room')).not.toContainText('키링');
  await page.click('#part-two');
  await expect(page.locator('#rule-hot')).toHaveValue('30.7');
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

test('observer practice is local, retains the handover on refresh, and prints just the log',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const sent=[];
  page.on('request',req=>{if(req.method()!=='GET')sent.push(req.url());});
  await page.goto('/badge/observer/');
  await observe(page,{testMistakes:true});
  await page.reload();
  await expect(page.locator('.handover-copy')).toContainText('정시 사이');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.emulateMedia({media:'print'});
  await expect(page.locator('.obs-log')).toBeVisible();await expect(page.locator('.obs-buttons')).toBeHidden();
  await page.emulateMedia({media:'screen'});
  page.on('dialog',d=>d.accept());await page.click('#repeat-case');
  await expect(page.locator('#time-diff')).toHaveValue('');
  expect(sent).toEqual([]);
});
