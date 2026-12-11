import {lessonWeather, stations, traceStations, trainingDays, trainChangeModel} from './lesson-data.mjs';
import {drawWeatherFace, prepareWeatherDisplay} from './weather-face.mjs';

const entry = new URL(location.href);
if (['eye','mood','tab'].some(key => entry.searchParams.has(key))) {
  // Previously shared city and expression links still open their requested editor.
  entry.pathname = '/badge/studio/';
  location.replace(entry.href);
} else {
  startLesson();
}

function startLesson() {
  const get = id => document.getElementById(id);
  const panels = ['observe-step','collect-step','quality-step','display-step'].map(get);
  const steps = [...document.querySelectorAll('.lesson-path button')];
  const actions = ['관측 기록 보내기','AI 품질 검사로','표시 시각 확인하기','이 기록으로 키링 꾸미기'];
  const saved = history.state?.weatherLesson;
  const state = saved && lessonWeather(saved.station) ? saved :
    {station:'field', step:0, passed:0, days:[0,1,2], trained:false};
  const station = () => traceStations.find(item => item.id === state.station);
  let model = state.trained ? trainChangeModel(state.days) : null;
  let artworkReady = false;
  const save = () => history.replaceState({...history.state, weatherLesson:state}, '');
  const create = (tag, text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  };
  const degrees = value => value + '°C';
  function feedback(text, error = false) {
    get('lesson-feedback').textContent = text;
    get('lesson-feedback').dataset.error = String(error);
  }
  function answer(correct, explanation) {
    state.passed = correct ? Math.max(state.passed, state.step + 1) : state.step;
    update();
    if (!correct) feedback(explanation, true);
  }
  function go(step) {
    state.step = step;
    update();
    panels[step].querySelector('h2').focus();
  }
  function showRecord() {
    const sample = lessonWeather(state.station);
    get('record-place').textContent = sample.city;
    get('record-temperature').textContent = sample.temperature;
    get('record-humidity').textContent = sample.humidity+'%';
    get('lesson-face').setAttribute('aria-label', sample.city+' 관측 기록의 키링 미리보기');
    drawWeatherFace(get('lesson-face'), artworkReady ? sample : null, 3);
  }
  for (const item of traceStations) {
    const label = create('label', '');
    label.className = 'station-option';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'station';
    input.value = item.id;
    input.checked = item.id === state.station;
    label.append(create('strong', item.name), input, create('small', degrees(item.temperature)+' · 습도 '+item.humidity+'%'));
    input.addEventListener('change', () => {
      state.station = item.id;
      state.passed = 0;
      state.trained = false;
      model = null;
      buildPackets();
      showRecord();
      update();
    });
    get('station-options').append(label);
  }

  function buildPackets() {
    const chosen = station();
    const other = traceStations.find(item => item !== chosen);
    const records = [
      {site:chosen, time:'09:50', temperature:chosen.before, humidity:chosen.beforeHumidity},
      {site:other, time:'10:00', temperature:other.temperature, humidity:other.humidity},
      {site:chosen, time:'10:00', temperature:chosen.temperature, humidity:chosen.humidity}
    ];
    get('packet-rows').replaceChildren();
    for (const record of records) {
      const row = create('tr', '');
      const cell = create('td','');
      const button = create('button',record.site.name);
      button.type = 'button';
      button.setAttribute('aria-label',record.site.name+' '+record.time+' 기록 선택');
      const matches = record.site === chosen && record.time === '10:00';
      row.dataset.match = String(matches);
      button.addEventListener('click', () => answer(matches, record.site === chosen ?
        '지점은 일치해요. 관측 기록에 적힌 오전 10시를 찾아보세요.' :
        '관측 시각은 일치해요. 내가 고른 '+chosen.name+'의 기록을 찾아보세요.'));
      cell.append(button);
      row.append(cell,create('td',record.time),create('td',degrees(record.temperature)),create('td',record.humidity+'%'));
      get('packet-rows').append(row);
    }
  }

  trainingDays.forEach((day, index) => {
    const label = create('label','');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = state.days.includes(index);
    label.append(input, document.createTextNode((index+1)+'일차'));
    get('day-options').append(label);
    input.addEventListener('change', () => {
      state.days = input.checked ? [...state.days,index] : state.days.filter(item => item !== index);
      model = null;
      state.trained = false;
      state.passed = Math.min(state.passed, 2);
      update();
    });
    const row = create('tr','');
    row.append(create('td',(index+1)+'일차'), create('td',day.normal.map(degrees).join(' · ')),
      create('td',day.review.map(degrees).join(' · ')));
    get('training-rows').append(row);
  });
  const results = stations.map(item => {
    const row = create('tr','');
    const result = create('td','');
    row.append(create('td',item.name), create('td',degrees(item.before)), create('td',degrees(item.temperature)), result);
    get('quality-rows').append(row);
    return result;
  });
  get('train-model').addEventListener('click', () => {
    model = trainChangeModel(state.days);
    state.trained = Boolean(model);
    update();
  });
  function bindAnswers(group, correctAnswer, hint) {
    for (const button of get(group).querySelectorAll('button')) {
      button.addEventListener('click', () => answer(button.dataset.answer === correctAnswer, hint));
    }
  }
  bindAnswers('quality-decision','verify','AI 판정은 점검할 단서예요. 값을 고치기 전에 이웃 관측소와 센서 상태를 확인해 보세요.');
  bindAnswers('time-choices','observed','값을 받거나 표시한 시각은 관측 뒤예요. 센서가 측정한 시각을 다시 찾아보세요.');

  function update() {
    save();
    const step = state.step;
    panels.forEach((panel, index) => { panel.hidden = index !== step; });
    steps.forEach((button, index) => {
      button.disabled = index > state.passed;
      if (index === step) button.setAttribute('aria-current','step');
      else button.removeAttribute('aria-current');
      button.dataset.complete = String(index < state.passed && index !== step);
    });
    get('lesson-back').hidden = step === 0;
    get('lesson-next').textContent = actions[step];
    get('lesson-next').disabled = step > 0 && state.passed <= step;
    for (const row of get('packet-rows').rows) {
      const chosen = state.passed >= 2 && row.dataset.match === 'true';
      row.dataset.chosen = String(chosen);
      row.querySelector('button').setAttribute('aria-pressed',String(chosen));
    }
    get('train-model').disabled = !state.days.length;
    get('train-model').textContent = model ? '학습 기록 '+model.size+'건 · 다시 검사하기' : 'AI 학습하고 검사하기';
    results.forEach((cell, index) => {
      const review = model?.needsReview(stations[index]);
      cell.textContent = model ? (review ? '재확인' : '평소 범위') : '검사 전';
      cell.dataset.review = String(Boolean(review));
    });
    get('quality-decision').hidden = !model;
    for (const [group, passed, correct] of [['quality-decision',3,'verify'],['time-choices',4,'observed']]) {
      for (const button of get(group).querySelectorAll('button')) {
        button.setAttribute('aria-pressed', String(state.passed >= passed && button.dataset.answer === correct));
      }
    }
    const done = state.passed > step;
    if (step === 1 && done) feedback(station().name+'의 10시 기록을 찾았어요. 서버는 관측 장소와 시각을 값과 함께 보관해요.');
    else if (step === 2 && done) feedback('다른 두 지점은 0.2~0.3°C 변했고 옥상만 10°C 올랐어요. 옥상 값은 재확인 대상으로 남겨 두어요.');
    else if (step === 2 && model) feedback(model.size+'건으로 학습한 결과예요. 세 관측소의 실제 변화폭도 비교해 보세요.');
    else if (step === 2 && !state.days.length) feedback('학습에 쓸 날을 하나 이상 선택하세요.');
    else if (step === 3 && done) feedback('오전 10시에 측정한 값이에요. 이 기록을 가지고 키링을 꾸밀 수 있어요.');
    else feedback('');
  }
  steps.forEach((button, index) => button.addEventListener('click', () => go(index)));
  get('lesson-back').addEventListener('click', () => go(state.step-1));
  get('lesson-next').addEventListener('click', () => {
    if (state.step === 3) {
      location.assign('/badge/studio/?'+new URLSearchParams({tab:'weather',sample:state.station}));
      return;
    }
    state.passed = Math.max(state.passed, state.step+1);
    go(state.step+1);
  });
  buildPackets();
  showRecord();
  update();
  prepareWeatherDisplay().then(() => { artworkReady = true; showRecord(); })
    .catch(() => { document.querySelector('.record-visual').hidden = true; });
}
