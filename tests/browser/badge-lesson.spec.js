const {test,expect}=require('@playwright/test');
const fs=require('node:fs/promises');
const endpoint='**/functions/v1/keyring-kma-lesson';
async function mockSolo(page) {
 const {archive}=await import('../../web/badge/kma/archive.mjs');
 const r=archive.rows[1];const s={code:'BCAF123',role:'solo',stage:0,opened:3,revision:1,closed:false,report:archive,station:r.id,groups:[],me:{num:1,identified:false,matched:false,receipt:null}};
 await page.route(endpoint,route=>{
   if(route.request().method()==='GET')return route.fulfill({json:archive});
   const body=route.request().postDataJSON(),action=body.action;
   if(action==='identify')s.me.identified=true;
   if(action==='read')s.me.matched=true;
   if(action==='receive')s.me.receipt={provider:'KMA-ASOS',record:r,receivedAt:new Date().toISOString()};
   s.revision++;return route.fulfill({json:s});
 });
 return {r,s};
}
test('independent students trace one sourced record from archive-labelled original table to an attributed AVI',async({page})=>{
 const {r}=await mockSolo(page);let forecasts=0;
 await page.route('https://api.open-meteo.com/**',route=>{forecasts++;return route.fulfill({status:503,body:''});});
 await page.goto('/badge/solo/?station=165');
 await expect(page.locator('#identity')).toContainText('혼자 탐구하기 · 목포');
 await expect(page.locator('.observation-card')).toContainText('보관된 실제 관측표');
 await page.locator('[data-answer=school]').click();await expect(page.locator('#action-status')).toContainText('설치한 기록은 없어요');
 await page.locator('[data-answer=station]').click();await page.locator('#next-stage').click();
 await page.locator('[data-station="156"]').click();await expect(page.locator('#action-status')).toContainText('목포');
 await page.locator('[data-station="165"]').click();await page.locator('#time-meaning').selectOption('opened');await page.locator('#confirm-row').click();
 await expect(page.locator('#action-status')).toContainText('다시 확인');await page.locator('#time-meaning').selectOption('observed');await page.locator('#confirm-row').click();
 await page.reload();await expect(page.locator('#time-meaning')).toHaveValue('observed');
 await page.locator('#next-stage').click();await page.locator('#receive').click();await expect(page.locator('.receipt')).toContainText('웹앱에 도착');
 await page.locator('.ai-prompt summary').click();await page.getByRole('button',{name:'장소와 시각을 고쳐야 한다'}).click();await expect(page.locator('.ai-prompt')).toContainText('관측했다');
 await page.locator('#next-stage').click();await page.locator('#decorate').click();
 await expect(page.locator('#caption')).toContainText(r.temp+'°C · 습도 '+r.rh+'%');
 await expect(page.locator('#weather-report')).toContainText('보관된 실제 기상청 기록');
 const file=page.waitForEvent('download');await page.locator('#weather-download').click();const d=await file;
 const buf=await fs.readFile(await d.path());expect(buf.toString('ascii',0,4)).toBe('RIFF');
 expect(buf.subarray(0,8000).toString('latin1')).toContain('ASOS station 165');expect(buf.subarray(0,8000).toString('latin1')).toContain(r.observedAt);
 expect(forecasts).toBe(0);await page.locator('#weather-city').selectOption({label:'서울'});await expect(page.locator('#weather-download')).toBeDisabled();
 await page.locator('#weather-city').selectOption('lesson');await expect(page.locator('#weather-download')).toBeEnabled();
});
test('missing observation receipt never substitutes a forecast or fictitious classroom record; expression links still work',async({page})=>{
 await page.goto('/badge/studio/?tab=weather&kma=156&class=ABC1234');
 await expect(page.locator('#weather-report')).toContainText('받은 관측 기록이 없어요');await expect(page.locator('#weather-download')).toBeDisabled();
 await page.goto('/badge/?eye=glow&mood=sharp');await expect(page.locator('#caption')).toHaveText('분홍 사선눈');
});
