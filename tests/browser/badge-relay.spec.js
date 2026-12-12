const {test,expect}=require('@playwright/test');

async function simulate(page,{failReceipt=false}={}){
  const {archive}=await import('../../web/badge/kma/archive.mjs');
  const row=archive.rows[1];
  const state={code:'CAFE123',role:'solo',stage:0,opened:3,revision:1,closed:false,station:row.id,groups:[],
    report:{...archive,activity:'relay'},me:{num:1,identified:false,matched:false,receipt:null}};
  await page.route('**/functions/v1/keyring-kma-lesson',route=>{
    if(route.request().method()==='GET')return route.fulfill({json:archive});
    const {action,data}=route.request().postDataJSON();
    if(action==='solo')expect(data.activity).toBe('lab24');
    if(action==='identify')state.me.identified=true;
    if(action==='lookup'){
      if(data.station!==row.id)return route.fulfill({status:422,json:{error:'PLACE',message:'관측소 이름을 다시 확인해 보세요.'}});
      if(data.at!==row.observedAt)return route.fulfill({status:422,json:{error:'HOUR',message:'시각을 확인해 보세요.'}});
      state.me.matched=true;
    }
    if(action==='receive'){
      if(failReceipt){failReceipt=false;return route.abort();}
      state.me.receipt={provider:'KMA-ASOS',record:row,receivedAt:'2026-12-12T10:27:00+09:00'};
    }
    return route.fulfill({json:state});
  });
  return row;
}
async function match(page,row){
  await page.goto('/badge/solo/?station='+row.id);
  await expect(page.locator('.ticket-card')).toContainText(row.station+' 관측소');
  await expect(page.locator('.ticket-card')).toContainText('기상청 보관 기록');
  await page.click('#pass');
  await page.selectOption('#station-pick',row.id);
  await page.fill('#hour-pick',row.observedAt.slice(11,13));
  await page.click('#lookup');
  await expect(page.locator('.tray')).toBeVisible();
}
async function fits(page){
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
}

test('solo relay accepts a pointer drag and keyboard, restores placement on reload and retries a failed receipt',async({page})=>{
  const row=await simulate(page,{failReceipt:true});
  await match(page,row);
  await page.dragAndDrop('[data-value=temp]','[data-slot=temp]');
  await expect(page.locator('[data-slot=temp]')).toHaveText(row.temp+'°C');
  await page.reload();
  await expect(page.locator('[data-value=temp]')).toBeDisabled();
  await page.press('[data-value=rh]','Enter');await page.press('[data-slot=rh]','Space');
  await expect(page.locator('#action-status')).toContainText('인터넷');
  await page.getByRole('button',{name:'다시 받기'}).click();
  await expect(page.locator('.stamps')).toContainText('수신 2026.12.12 10:27');
  await page.click('#decorate');
  await expect(page.locator('#caption')).toContainText(row.temp+'°C · 습도 '+row.rh+'%');
  await expect(page.locator('#weather-help')).toBeHidden();
  await page.click('#activity-back');await expect(page.locator('#decorate')).toBeVisible();
  await fits(page);
});

test('phone and tablet can solve by touch without losing the card after an incorrect choice',async({browser,baseURL})=>{
 for(const [width,height] of [[320,660],[810,1080]]){
   const context=await browser.newContext({baseURL,viewport:{width,height},hasTouch:true});
   try{
     const page=await context.newPage(),row=await simulate(page);
     await page.goto('/badge/');await page.selectOption('#station',row.id);await fits(page);
     await page.tap('#solo-go');await expect(page.locator('#pass')).toBeVisible();await fits(page);
     await page.tap('#pass');
     await page.selectOption('#station-pick','156');
     await page.fill('#hour-pick','27');await page.tap('#lookup');
     await expect(page.locator('#action-status')).toContainText('23');
     await page.fill('#hour-pick',row.observedAt.slice(11,13));await page.tap('#lookup');
     await expect(page.locator('#action-status')).toContainText('관측소');
     await page.tap('.peek summary');await expect(page.locator('.peek .observed')).toContainText('18:00');
     await page.selectOption('#station-pick',row.id);await page.tap('#lookup');
     await expect(page.locator('.tray')).toBeVisible();await fits(page);
     await page.tap('[data-value=temp]');await page.tap('[data-slot=rh]');
     await expect(page.locator('#action-status')).toContainText('단위');
     await page.tap('[data-slot=temp]');await page.tap('[data-value=rh]');await page.tap('[data-slot=rh]');
     await expect(page.locator('#decorate')).toBeVisible();await fits(page);
     await page.tap('#decorate');await expect(page.locator('#caption')).toContainText(row.temp+'°C');await fits(page);
   }finally{await context.close();}
 }
});
