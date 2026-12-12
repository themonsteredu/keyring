import { WMO_CODES, weatherKind, WEATHER_LABELS } from '../weather.mjs';
import { prepareWeatherDisplay } from './weather-face.mjs';
import { badgeReading, sourceUrl } from './kma/record.mjs';
import { lessonWeather, weatherFromReceipt } from './lesson-data.mjs';

export const featuredCities = [
  ['광주광역시',35.1595,126.8526], ['보성',34.7715,127.0801], ['나주',35.0157,126.7108],
  ['목포',34.8118,126.3922], ['순천',34.9506,127.4872], ['여수',34.7604,127.6622],
  ['서울',37.5665,126.978], ['부산',35.1796,129.0756], ['제주',33.4996,126.5312],
  ['도쿄',35.6895,139.6917], ['런던',51.5085,-0.1257], ['뉴욕',40.7143,-74.006],
].map(([name, latitude, longitude]) => ({name, latitude, longitude}));

async function requestJSON(url, params, signal) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal.aborted) cancel();
  else signal.addEventListener('abort', cancel, {once:true});
  const timer = setTimeout(cancel, 18000);
  try {
    const response = await fetch(url + '?' + new URLSearchParams(params), {signal:controller.signal, cache:'no-store'});
    if (response.status === 429) throw new Error('요청이 몰렸어요. 잠시 후 다시 시도해 주세요.');
    if (!response.ok) throw new Error('날씨 서비스가 응답하지 않아요. 잠시 후 다시 시도해 주세요.');
    return await response.json();
  } catch (error) {
    if (signal.aborted) throw error;
    if (controller.signal.aborted) throw new Error('응답이 늦어요. 인터넷 연결을 확인하고 다시 시도해 주세요.');
    if (error instanceof TypeError) throw new Error('인터넷 연결을 확인하고 다시 시도해 주세요.');
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}

export async function searchCities(query, signal) {
  const data = await requestJSON('https://geocoding-api.open-meteo.com/v1/search',
    {name:query, count:8, language:'ko', format:'json'}, signal);
  return (data.results || []).filter(place => typeof place.name === 'string' &&
    Number.isFinite(place.latitude) && Number.isFinite(place.longitude)).map(place => ({
    name:place.name, latitude:place.latitude, longitude:place.longitude,
    detail:[...new Set([place.admin1, place.country].filter(value => value && value !== place.name))].join(' · ')
  }));
}

function faceFor(code, isDay) {
  if (code < 2) return {kind:isDay ? 'sun' : 'moon', label:code === 0 ? '맑음' : '대체로 맑음'};
  if (code === 2) return {kind:'partly', label:'구름 조금'};
  if (code === 45 || code === 48) return {kind:'fog', label:'안개'};
  if (code >= 95) return {kind:'storm', label:'천둥번개'};
  const kind = weatherKind(code);
  return {kind, label:code >= 51 && code <= 57 ? '이슬비' : WEATHER_LABELS[kind]};
}

export async function getCityWeather(city, signal) {
  const data = await requestJSON('https://api.open-meteo.com/v1/forecast', {
    latitude:city.latitude, longitude:city.longitude, current:'temperature_2m,relative_humidity_2m,weather_code,is_day',
    temperature_unit:'celsius', timeformat:'unixtime', timezone:'auto', forecast_days:1
  }, signal);
  const point = data.current;
  if (!point || data.current_units?.temperature_2m !== '°C' || !Number.isFinite(point.temperature_2m) ||
      (!WMO_CODES.has(point.weather_code) && point.weather_code !== 97) || ![0,1].includes(point.is_day) ||
      !Number.isInteger(point.time) || !data.timezone) throw new Error('현재 날씨 자료가 비어 있어요. 다시 받아 주세요.');
  const humidity = point.relative_humidity_2m;
  if (data.current_units.relative_humidity_2m !== '%' || !Number.isInteger(humidity) || humidity < 0 || humidity > 100)
    throw new Error('현재 습도 자료를 확인하지 못했어요. 날씨를 다시 받아 주세요.');
  const age = Date.now() / 1000 - point.time;
  if (age < -300 || age > 3600) throw new Error('현재 시각의 날씨 자료를 확인하지 못했어요. 잠시 후 새로 받아 주세요.');
  const stamp = new Intl.DateTimeFormat('ko-KR', {timeZone:data.timezone, month:'numeric', day:'numeric',
    hour:'2-digit', minute:'2-digit', hourCycle:'h23'}).format(new Date(point.time * 1000));
  return {city:city.name, temperature:(Math.round(point.temperature_2m * 10) / 10 || 0) + '°C', humidity,
    time:point.time, stamp, isDay:Boolean(point.is_day), ...faceFor(point.weather_code, point.is_day)};
}

export function createWeatherPanel(onChange, initialCityName, sampleId, receipt, kmaId) {
  const el = id => document.getElementById(id);
  const select = el('weather-city'), query = el('city-query'), results = el('city-results');
  const notices = el('weather-report'), searchStatus = el('city-search-status');
  const help = el('weather-help'), liveHelp = help.textContent;
  const kma = kmaId ? badgeReading(receipt?.record) : null;
  const missing = Boolean(kmaId && !kma);
  const sample = kmaId ? kma : weatherFromReceipt(receipt,sampleId) || lessonWeather(sampleId);
  const kmaCredit=el('weather-kma-credit');
  const cities = new Map();
  let snapshot = null, weatherRequest = null, searchRequest = null;

  function addCity(city) {
    const key = city.latitude + ',' + city.longitude;
    if (!cities.has(key)) {
      cities.set(key, city);
      select.add(new Option([city.name, city.detail].filter(Boolean).join(' · '), key));
    }
    return key;
  }
  for (const city of featuredCities) {
    const key = addCity(city);
    if (city.name === initialCityName) select.value = key;
  }
  if (sample) {
    select.add(new Option(kma?sample.city+' · 수업 기록':'내 관측 기록 · '+sample.city+' '+sample.stamp, 'lesson'), 0);
    select.value = 'lesson';
  }

  if(missing){select.add(new Option('수업에서 관측 기록을 다시 받아 주세요','missing'),0);select.value='missing';}
  async function refresh() {
    weatherRequest?.abort();
    const request = new AbortController();
    weatherRequest = request;
    if(select.value==='missing'){
      snapshot=null;notices.dataset.error='true';notices.textContent='이 탭에 받은 관측 기록이 없어요. 수업으로 돌아가 자료를 받은 뒤 꾸미기를 열어 주세요.';
      el('weather-credit').hidden=true;kmaCredit.hidden=true;el('weather-update').disabled=true;help.textContent='화면 위의 수업 링크를 이용하세요.';onChange();return;
    }
    const inLesson = Boolean(sample && select.value === 'lesson');
    const city = cities.get(select.value);
    snapshot = null;
    notices.dataset.error = 'false';
    notices.textContent = inLesson ? '수업 관측 기록을 열고 있어요…' : city.name + ' 날씨를 받고 있어요…';
    el('weather-update').textContent = inLesson ? '수업 기록 다시 열기' : '날씨 새로 받기';
    el('weather-credit').hidden = inLesson;
    kmaCredit.hidden=!(inLesson && kma);
    if(inLesson && kma) kmaCredit.querySelector('a').href=sourceUrl(receipt.record.observedAt);
    help.hidden=Boolean(inLesson && kma);
    el('weather-update').hidden=Boolean(inLesson && kma);
    help.textContent = help.hidden ? '' : inLesson ? '첫 활동에서 확인한 모의 자료예요. 다른 도시를 선택하면 현재 날씨를 받아요.' : liveHelp;
    el('weather-update').disabled = true;
    onChange();
    try {
      const [next] = await Promise.all([inLesson ? sample : getCityWeather(city, request.signal), prepareWeatherDisplay()]);
      if (weatherRequest !== request) return;
      snapshot = next;
      notices.textContent = inLesson && kma ? (receipt.mode==='archive'?'보관된 실제 기상청 기록':'기상청 관측 기록')+' · '+next.stamp : inLesson ? '수업용 모의 자료 · 오전 '+next.stamp+' 관측' : '현지 시각 ' + next.stamp + ' 기준';
    } catch (error) {
      if (weatherRequest !== request) return;
      el('weather-update').hidden=false;
      notices.dataset.error = 'true';
      notices.textContent = error.message;
    } finally {
      if (weatherRequest === request) {
        weatherRequest = null;
        el('weather-update').disabled = false;
        onChange();
      }
    }
  }
  select.addEventListener('change', refresh);
  el('weather-update').addEventListener('click', refresh);

  function clearSearch() {
    searchRequest?.abort();
    searchRequest = null;
    results.replaceChildren();
    searchStatus.textContent = '';
    el('find-city').disabled = query.value.trim().length < 2;
  }
  async function search() {
    clearSearch();
    const name = query.value.trim();
    if (name.length < 2) return;
    const request = new AbortController();
    searchRequest = request;
    el('find-city').disabled = true;
    searchStatus.textContent = '도시를 찾고 있어요…';
    try {
      const matches = await searchCities(name, request.signal);
      if (searchRequest !== request) return;
      searchStatus.textContent = matches.length ? '찾는 도시를 선택하세요.' : '검색 결과가 없어요. 영문 이름으로도 찾아보세요.';
      for (const match of matches) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = [match.name, match.detail].filter(Boolean).join(' · ');
        button.addEventListener('click', () => {
          select.value = addCity(match);
          el('city-search').open = false;
          query.value = '';
          clearSearch();
          select.focus();
          refresh();
        });
        results.append(button);
      }
    } catch (error) {
      if (searchRequest === request) searchStatus.textContent = error.message;
    } finally {
      if (searchRequest === request) {
        searchRequest = null;
        el('find-city').disabled = false;
      }
    }
  }
  query.addEventListener('input', clearSearch);
  query.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); search(); }
  });
  el('find-city').addEventListener('click', search);
  return {
    get value() { return snapshot; },
    open() {
      if (!weatherRequest && (!snapshot || (!['lesson','kma'].includes(snapshot.source) && Date.now() / 1000 - snapshot.time >= 900))) refresh();
    }
  };
}
