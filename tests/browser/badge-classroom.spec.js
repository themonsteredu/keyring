const {test,expect}=require('@playwright/test');

test('the classroom entrance offers teachers, students and the independent lesson distinct entries',async({page})=>{
  await page.goto('/badge/');
  await expect(page.getByRole('link',{name:'교사용 수업 열기'})).toHaveAttribute('href','/badge/classroom/?role=teacher');
  await page.locator('#join-code').fill('a31bf90');
  await expect(page.locator('#join-code')).toHaveValue('A31BF90');
  await page.getByRole('link',{name:'혼자 탐구하기'}).click();
  await expect(page.getByRole('heading',{level:1})).toContainText('키링 속 날씨');
});

test('the deployed class service connects independent teacher and student devices through to the exported badge',async({browser})=>{
  test.skip(process.env.KEYRING_LIVE_CLASS!=='1','Requires the live dedicated classroom service');
  test.setTimeout(190000);
  const baseURL=process.env.KEYRING_CLASS_SITE||'http://127.0.0.1:8765';
  const config={baseURL,ignoreHTTPSErrors:true};
  if (process.env.HTTPS_PROXY) {
    const proxy=new URL(process.env.HTTPS_PROXY);
    config.proxy={server:proxy.origin,username:decodeURIComponent(proxy.username),password:decodeURIComponent(proxy.password),bypass:'localhost,127.0.0.1'};
  }
  const contexts=[];
  async function device(width,height) {
    const context=await browser.newContext({...config,viewport:{width,height}});
    contexts.push(context);return context.newPage();
  }
  const teacher=await device(1280,820),field=await device(390,844),library=await device(810,920);
  const ready={timeout:26000};
  async function startStudent(page,code) {
    await page.goto('/badge/');
    await page.locator('#join-code').fill(code);
    await page.getByRole('button',{name:'학생 입장'}).click();
    await expect(page.locator('#room')).toBeVisible(ready);
  }
  async function record(page,temp,rh) {
    await page.locator('#reading-time').fill('10:00');
    await page.locator('#reading-temp').fill(temp);
    await page.locator('#reading-rh').fill(rh);
    await page.getByRole('button',{name:'관측 기록 작성'}).click();
    await expect(page.locator('#action-status')).toContainText('작성했어요');
  }
  async function review(page) {
    await page.locator('input[name=case0][value=normal]').check();
    await page.locator('input[name=case1][value=review]').check();
    await page.locator('#fit-model').click();
    await expect(page.locator('.model-output')).toContainText('6건');
    await page.locator('input[value=publish]').check();
    await page.locator('#review-reason').fill('이웃 지점과 비교해 10분 변화폭이 1도 이내였어요.');
    await page.getByRole('button',{name:'검토 결과 제출'}).click();
    await expect(page.locator('.success')).toContainText('자료 공개',ready);
  }
  async function openNext(step) {
    await teacher.locator('#next-stage').click();
    await expect(teacher.locator('[aria-current=step]')).toHaveText(step,ready);
  }
  try {
    await teacher.goto('/badge/');
    await teacher.getByRole('link',{name:'교사용 수업 열기'}).click();
    await expect(teacher.locator('#room')).toBeVisible(ready);
    const code=await teacher.locator('#room-code').textContent();
    expect(code).toMatch(/^[0-9A-F]{7}$/);
    await startStudent(field,code);await startStudent(library,code);
    await expect(teacher.locator('#room-count')).toContainText('2모둠 참여',ready);
    await record(field,'18','64');await record(library,'17.6','68');
    await field.reload();
    await expect(field.locator('#reading-temp')).toHaveValue('18',ready);
    await teacher.reload();await expect(teacher.locator('#room-code')).toHaveText(code,ready);
    await openNext('전송·수집');
    for (const page of [field,library]) {
      await page.getByRole('button',{name:'학급 지도에 전송'}).click();
      await expect(page.locator('.success')).toContainText('전송 완료',ready);
    }
    await expect(teacher.locator('#room-count')).toContainText('2건 수집',ready);
    await expect(teacher.locator('.pin.on-map')).toHaveCount(2,ready);
    await teacher.locator('#map-tab').click();
    await teacher.locator('.pin[data-station=library]').click();
    await expect(teacher.locator('.map-panel table')).toContainText('68%');
    await openNext('AI 품질 검사');
    await review(field);await review(library);
    await expect(teacher.locator('.ledger')).toContainText('1도 이내',ready);
    await openNext('자료 요청');
    await library.locator('#source-team').selectOption('1');
    await library.getByRole('button',{name:'자료 요청하기'}).click();
    await expect(library.locator('.receipt')).toContainText('1모둠 · 운동장',ready);
    await expect(library.locator('.receipt')).toContainText('64%');
    await expect(teacher.locator('.ledger tr').filter({hasText:'2모둠'})).toContainText('1모둠 자료',ready);
    await library.reload();await expect(library.locator('.receipt')).toBeVisible(ready);
    await openNext('키링 꾸미기');
    await library.locator('#decorate').click();
    await expect(library.locator('#caption')).toContainText('18°C · 습도 64%',ready);
    const downloading=library.waitForEvent('download');
    await library.locator('#weather-download').click();
    expect((await downloading).suggestedFilename()).toBe('MOAKIT.AVI');
    await library.locator('#activity-back').click();
    await expect(library.locator('#identity')).toContainText('2모둠',ready);
    for (const page of [teacher,field,library]) expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  } finally {
    if(await teacher.locator('#close-class').isVisible()) {
      teacher.once('dialog',d=>d.accept());
      await teacher.locator('#close-class').click();
      await expect(teacher.locator('#connection-title')).toContainText('종료',ready);
    }
    for (const context of contexts) await context.close();
  }
});
