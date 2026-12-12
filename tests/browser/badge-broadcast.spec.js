const {test,expect}=require('@playwright/test');
const endpoint='**/functions/v1/keyring-kma-lesson';
const ready={timeout:48000};
async function mock(devices){
  const {archive}=await import('../../web/badge/kma/archive.mjs');
  const game={round:1,board:[],queue:[],spot:0,revealed:false,hint:false};
  const room={code:'10ACE2F',station:'156',stage:0,opened:0,revision:1,report:{...archive,activity:'lab24',onAir:true},groups:[]};
  const forecasts={};
  for(const [i,page] of devices.entries())await page.route(endpoint,route=>{
    const {action,data}=route.request().postDataJSON();
    const role=devices.length===1?'solo':i?'student':'teacher',num=role==='solo'?1:i;
    if(['solo','create'].includes(action))expect(data.broadcast).toBe(true);
    if(role==='solo')room.opened=3;
    if(num&&!game.board.some(x=>x.num===num))game.board.push({num,score:0});
    if(action==='stage'){room.stage=data.stage;room.opened=Math.max(room.opened,data.stage);}
    if(action==='live'){
      expect(data.round).toBe(game.round);
      switch(data.cmd){
        case 'hint':game.hint=true;break;
        case 'submit':
          game.queue.push({num,score:0,guess:null,body:data.body,forecast:forecasts[num]?.temp});
          if(game.round===3)forecasts[num]=data.body;
          if(role==='solo'){game.spot=num;game.revealed=game.round<5;}break;
        case 'guess':game.queue.find(x=>x.num===data.num).guess=data.guess;if(role==='solo')game.revealed=true;break;
        case 'spot':game.spot=data.num;break;
        case 'reveal':game.revealed=true;break;
        case 'award':{
          const team=game.board.find(x=>x.num===data.num),entry=game.queue.find(x=>x.num===data.num);
          team.score+=data.score-entry.score;entry.score=data.score;break;
        }
        case 'next':Object.assign(game,{round:game.round+1,spot:0,queue:[],revealed:false,hint:false});break;
        default:throw Error('unexpected action');
      }
    }
    if(action!=='state')room.revision++;
    return route.fulfill({json:{...room,role,me:num?{num}:null,live:{...game,forecast:forecasts[num]||null,actual:game.round>=4?24.1:null}}});
  });
}
async function answer(p,n){
  if(n===1){await p.selectOption('#air-hour','2');await p.fill('#air-gap','9.3');}
  if(n===2){await p.selectOption('#air-city','156');await p.fill('#air-rise','2.6');await p.fill('#air-drop','9');}
  if(n===3){await p.selectOption('#air-sample','19');await p.fill('#air-temp','24.9');}
  if(n===4){await p.fill('#air-human','0.8');await p.fill('#air-model','0');await p.selectOption('#air-winner','ai');}
  if(n===5){
    await p.selectOption('#air-from','8');await p.selectOption('#air-to','9');
    await p.fill('#air-amount','2.7');
    await expect(p.locator('#news-line')).toContainText('2.7°C');
  }
  await p.click('#air-submit');
}
async function shot(p,name){
  if(process.env.NEWS_SHOTS)await p.screenshot({path:process.env.NEWS_SHOTS+'/'+name+'.png',fullPage:true});
  expect(await p.evaluate(()=>document.body.scrollWidth<=innerWidth+1)).toBeTruthy();
}
test('solo rehearsal shows the real values only after forecasting and reaches the coding lab',async({page})=>{
  await mock([page]);await page.goto('/badge/solo/');await page.click('#start-career');
  for(let i=1;i<=5;i++){
    await expect(page.locator('.air')).toHaveAttribute('data-round',String(i));
    if(i===3){await page.click('#more-air summary');await expect(page.locator('#obs-scroll tbody tr')).toHaveCount(23);await page.click('#more-air summary');}
    if(i===4)await expect(page.locator('.air-data')).toContainText('24.1°C');
    await shot(page,'solo'+i);
    await answer(page,i);
    if(i===5)await page.click('#guess-true');
    await expect(page.locator('#air-proof')).toBeVisible();
    if(i===5)await expect(page.locator('#air-proof')).toContainText('오보');
    if(i<5)await page.click('#air-next');
  }
  await page.click('#part-two');await expect(page.locator('#play-day')).toBeVisible();
});
test('teacher calls teams, reveals evidence and awards points across the live broadcast',async({browser,baseURL})=>{
  const live=process.env.KEYRING_LIVE_NEWS==='1',cfg={baseURL:process.env.KEYRING_CLASS_SITE||baseURL,ignoreHTTPSErrors:true};
  if(live&&process.env.HTTPS_PROXY){const p=new URL(process.env.HTTPS_PROXY);cfg.proxy={server:p.origin,username:decodeURIComponent(p.username),password:decodeURIComponent(p.password),bypass:'localhost,127.0.0.1'};}
  test.setTimeout(live?750000:105000);
  const t=await browser.newPage({...cfg,viewport:{width:1280,height:720}});
  const s=await browser.newPage({...cfg,viewport:{width:810,height:900}});
  const errors=[];for(const p of [t,s]){p.setDefaultTimeout(48000);p.on('pageerror',e=>errors.push(e.message));}
  if(!live)await mock([t,s]);
  t.on('dialog',d=>d.accept());
  try{
    await t.goto('/badge/classroom/?role=teacher&station=156');
    await t.fill('#teacher-pin',live?process.env.KEYRING_TEACHER_PIN:'9876');await t.click('#open-teacher');
    await expect(t.locator('#room-code')).toBeVisible(ready);
    await s.goto('/badge/classroom/?code='+await t.locator('#room-code').textContent());
    await expect(s.locator('.briefing')).toBeVisible(ready);
    await t.click('.deck-steps button:last-child');await expect(t.locator('#next-stage')).toContainText('생방송');
    await t.click('#next-stage');
    for(let i=1;i<=5;i++){
      const current='[data-round="'+i+'"]';
      await expect(t.locator(current)).toBeVisible(ready);await expect(s.locator(current)).toBeVisible(ready);
      if(i===1){
        await s.fill('#air-gap','9.3');await t.click('#air-hint');
        await expect(s.locator('#obs-scroll tbody tr')).toHaveCount(7,ready);
        await expect(s.locator('#air-gap')).toHaveValue('9.3');
      }
      if(i===4)await t.click('#air-hint');
      await shot(s,'student'+i);await answer(s,i);await expect(t.locator('[data-team="1"]')).toBeVisible(ready);
      if(i===3){
        await expect(t.locator('[data-team="1"]')).toBeDisabled();
        await expect(t.locator('.air-desk')).not.toContainText('24.9°C');
        await t.click('#air-reveal');
      }
      await t.click('[data-team="1"]');
      if(i===5){
        await expect(t.locator('.air-desk')).toContainText('2.7°C',ready);
        await t.click('#guess-true');await expect(t.locator('#air-proof')).toContainText('빗나감',ready);
      }
      await t.click('[data-score="2"]');await expect(t.locator('#air-scoreboard b')).toHaveText((i*2)+'점',ready);
      if(i!==3)await t.click('#air-reveal');
      if(i!==5)await expect(t.locator('#air-next')).toBeVisible(ready);
      else await expect(t.locator('.air-winner')).toContainText('10점',ready);
      await shot(t,'teacher'+i);
      if(i<5)await t.click('#air-next');
    }
    await t.click('#part-two');await expect(s.locator('#play-day')).toBeVisible(ready);
    expect(errors).toEqual([]);
  }finally{
    if(live&&await t.locator('#close-class').isVisible()){
      await t.click('#close-class');await expect(t.locator('.finished')).toBeVisible(ready);
    }
    await s.close();await t.close();
  }
});
