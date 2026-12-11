const {test,expect}=require('@playwright/test');
test('equal humidity at two verified stations still needs a provenance correction; guesses and drafts survive',async({page})=>{
 const {archive}=await import('../../web/badge/kma/archive.mjs');
 const a=archive.rows.find(x=>x.id==='174'),b=archive.rows.find(x=>x.id==='108');expect(a.rh).toBe(b.rh);
 const s={code:'FA00011',inquiry:true,role:'solo',stage:0,opened:3,revision:1,closed:false,report:archive,station:a.id,groups:[],me:{num:1,identified:false,matched:false,receipt:null,notes:[]}};
 const actions=[];
 await page.route('**/functions/v1/keyring-kma-lesson',route=>{
  const {action,data}=route.request().postDataJSON();
  actions.push(action);
  if(action==='plan'){s.me.plan=data;s.me.identified=true;}
  if(action==='compare'){s.me.finding=data;s.me.matched=true;}
  if(action==='audit'){s.me.proof=data;}
  if(action==='receive'){s.me.receipt={provider:'KMA-ASOS',record:a,receivedAt:new Date().toISOString()};}
  s.revision++;return route.fulfill({json:s});
 });
 await page.setViewportSize({width:320,height:780});await page.goto('/badge/solo/?station=174');
 await page.locator('#submit-plan').click();await expect(page.locator('#next-stage')).toHaveCount(0);expect(actions).not.toContain('plan');
 await page.locator('#plan-peer').selectOption(b.id);await page.locator('#plan-metric').selectOption('rh');
 await page.locator('#plan-prediction').selectOption('target');await page.locator('#plan-reason').fill('두 지역의 날씨가 다를 것 같다고 예상한다.');
 await page.locator('#submit-plan').click();await page.locator('#next-stage').click();
 await page.locator('#finding-direction').selectOption('equal');await page.locator('#finding-gap').fill('0');
 await page.locator('#finding-conclusion').fill('이 시각에는 습도가 같다. 매일 같은지는 판단할 수 없다.');
 await page.reload();await expect(page.locator('#finding-gap')).toHaveValue('0');
 await page.locator('#submit-finding').click();await expect(page.locator('.pair-plot .dot-marker')).toHaveCount(2);await expect(page.locator('.success')).toContainText('0%p');
 await page.locator('#next-stage').click();await expect(page.locator('.packet-training')).toContainText('교육용');await expect(page.locator('#receive')).toHaveCount(0);
 await page.locator('#audit-field').selectOption('rh');await page.locator('#audit-from').selectOption(b.id);await page.locator('#audit-value').fill(String(a.rh));
 await page.locator('#submit-audit').click();expect(actions).not.toContain('audit');
 await page.locator('#audit-evidence').fill('값은 둘 다 72%지만 전달본에 찍힌 108은 목표였던 174와 다르다.');
 await page.locator('#submit-audit').click();await expect(page.locator('.success')).toContainText('108번 72% → 기상청 원본 174번 72%');
 await page.locator('#receive').click();await expect(page.locator('.receipt')).toContainText('웹앱에 도착');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.locator('#next-stage').click();await page.locator('#decorate').click();await expect(page.locator('#caption')).toContainText('습도 72%');
});
