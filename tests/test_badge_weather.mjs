import assert from 'node:assert/strict';
import test from 'node:test';
import { getCityWeather, featuredCities } from '../web/badge/city-weather.mjs';
import {fitClassModel,weatherFromReceipt} from '../web/badge/lesson-data.mjs';

test('class training uses both student labels and the badge preserves the received snapshot', () => {
  const partial=[];partial[1]='review';
  assert.equal(fitClassModel(partial),null);
  const example={before:18,temperature:20.8};
  assert.notEqual(fitClassModel(['normal','normal']).needsReview(example),
    fitClassModel(['review','review']).needsReview(example));
  const receipt={observed:'10:00',sensor:{id:'library',temperature:17.7,humidity:69}};
  assert.equal(weatherFromReceipt(receipt,'library').temperature,'17.7°C');
  assert.equal(weatherFromReceipt(receipt,'library').humidity,69);
  assert.equal(weatherFromReceipt(receipt,'roof'),null);
});

test('current conditions select day, night and each weather expression', async t => {
  const point = {time:Math.floor(Date.now()/1000), temperature_2m:-1.4, relative_humidity_2m:56, weather_code:0, is_day:1};
  t.mock.method(globalThis, 'fetch', async url => {
    const params = new URL(url).searchParams;
    assert.equal(params.get('latitude'), String(featuredCities[0].latitude));
    assert.equal(params.get('current'), 'temperature_2m,relative_humidity_2m,weather_code,is_day');
    return Response.json({current:point, current_units:{temperature_2m:'°C',relative_humidity_2m:'%'}, timezone:'Asia/Seoul'});
  });
  for (const [code, day, kind] of [[0,1,'sun'],[0,0,'moon'],[1,0,'moon'],[2,0,'partly'],[3,1,'cloud'],
    [48,1,'fog'],[53,1,'rain'],[65,0,'rain'],[81,1,'rain'],[86,0,'snow'],[95,1,'storm'],[97,0,'storm'],[99,1,'storm']]) {
    Object.assign(point,{weather_code:code,is_day:day});
    const weather = await getCityWeather(featuredCities[0], new AbortController().signal);
    assert.equal(weather.kind,kind);
    assert.equal(weather.isDay,Boolean(day));
    assert.equal(weather.temperature,'-1.4°C');
    assert.equal(weather.humidity,56);
  }
  point.time -= 4*3600;
  await assert.rejects(getCityWeather(featuredCities[0],new AbortController().signal), /현재 시각/);
  point.time += 4*3600;
  point.temperature_2m = null;
  await assert.rejects(getCityWeather(featuredCities[0],new AbortController().signal), /현재 날씨/);
});

test('humidity accepts both endpoints, rejects missing or invalid readings and units', async t => {
  const point = {time:Math.floor(Date.now()/1000), temperature_2m:0, weather_code:3, is_day:1};
  const units = {temperature_2m:'°C',relative_humidity_2m:'%'};
  t.mock.method(globalThis,'fetch',async () => Response.json({current:point,current_units:units,timezone:'Asia/Seoul'}));
  const read = () => getCityWeather(featuredCities[0],new AbortController().signal);
  for (const value of [0,100]) {
    point.relative_humidity_2m = value;
    assert.equal((await read()).humidity,value);
  }
  for (const value of [undefined,null,-1,101,62.5,'62']) {
    point.relative_humidity_2m = value;
    await assert.rejects(read(),/습도/);
  }
  point.relative_humidity_2m = 62;
  units.relative_humidity_2m = 'fraction';
  await assert.rejects(read(),/습도/);
});
