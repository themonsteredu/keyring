const {expect}=require('@playwright/test');
async function observe(page,{testMistakes=false}={}){
  await expect(page.locator('#check-hours')).toBeVisible({timeout:48000});
  await expect(page.locator('button.obs-row')).toHaveCount(8);
  await expect(page.locator('[data-hour="9"]')).toContainText('20.0 이상');
  const toggle=h=>page.click('[data-hour="'+h+'"]');
  if(testMistakes){
    await toggle(2);await page.click('#check-hours');
    await expect(page.locator('#action-status')).toContainText('이상인 행');
    await toggle(2);await toggle(3);await page.click('#check-hours');
    await expect(page.locator('#action-status')).toContainText('더 있어요');
    await toggle(3);
  }
  for(let h=3;h<=7;h++)await toggle(h);
  if(testMistakes){
    await page.fill('#time-diff','9.5');await page.click('#check-hours');
    await expect(page.locator('#action-status')).toContainText('02시와 04시');
  }
  await page.fill('#time-diff','9.3');await page.click('#check-hours');
  await expect(page.locator('.obs-place')).toHaveCount(2);
  if(testMistakes){
    await page.click('#back-scan');await expect(page.locator('#time-diff')).toHaveValue('9.3');
    await expect(page.locator('button.obs-row[aria-pressed=true]')).toHaveCount(5);
    await page.click('#check-hours');
    await page.fill('#place-diff','14.1');await page.click('#file-report');
    await expect(page.locator('#action-status')).toContainText('두 관측소');
  }
  await page.fill('#place-diff','13.9');
  if(testMistakes){
    await page.selectOption('#sensor-result','fault');await page.click('#file-report');
    await expect(page.locator('#action-status')).toContainText('09시');
    await page.selectOption('#sensor-result','normal');await page.click('#file-report');
    await expect(page.locator('#action-status')).toContainText('확인해야');
    await page.selectOption('#sensor-result','check');await page.click('#file-report');
    await expect(page.locator('#action-status')).toContainText('한 문장');
  }
  await page.selectOption('#sensor-result','check');
  const line='정시 사이에도 계속 99%였는지 분 단위 습도 자료를 확인합니다.';
  await page.fill('#handover',line);await page.click('#file-report');
  await expect(page.locator('.handover-copy p')).toHaveText(line);
  await expect(page.locator('.obs-result')).toContainText('13.9');
  if(testMistakes){
    await page.click('#edit-report');await expect(page.locator('#handover')).toHaveValue(line);
    await page.click('#file-report');
  }
}
module.exports={observe};
