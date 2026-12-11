// All times and readings in this activity are fictitious local observations.
export const stations = [
  {id:'field', name:'운동장', before:17.8, temperature:18, beforeHumidity:65, humidity:64},
  {id:'library', name:'도서관', before:17.3, temperature:17.6, beforeHumidity:69, humidity:68},
  {id:'roof', name:'옥상', before:18, temperature:28, beforeHumidity:64, humidity:64}
];
export const traceStations = stations.slice(0, 2);
export const classStations = [
  ...stations,
  {id:'garden', name:'생태 정원', before:17.4, temperature:17.5, beforeHumidity:72, humidity:71},
  {id:'gate', name:'정문', before:18.1, temperature:18.5, beforeHumidity:62, humidity:61},
  {id:'pond', name:'연못', before:17.1, temperature:17.3, beforeHumidity:77, humidity:76}
];
export const referenceStation = {id:'reference', name:'기준 관측소', before:17.7, temperature:17.9, humidity:65};

export function lessonWeather(id) {
  const station = [...classStations,referenceStation].find(item => item.id === id);
  if (!station) return null;
  return {source:'lesson', city:'광주 '+station.name, temperature:station.temperature+'°C',
    humidity:station.humidity, stamp:'10:00', kind:'partly', label:'구름 조금', isDay:true};
}

export function weatherFromReceipt(receipt, sampleId) {
  const base=lessonWeather(sampleId), s=receipt?.sensor;
  if (!base || s?.id!==sampleId || !Number.isFinite(s.temperature) || !Number.isInteger(s.humidity) ||
      s.humidity<0 || s.humidity>100 || receipt.observed!=='10:00') return null;
  return {...base,temperature:s.temperature+'°C',humidity:s.humidity,stamp:receipt.observed};
}

// Labels stand for a prior human review. Each example is a ten-minute change in °C.
export const trainingDays = [
  {normal:[0.2, 0.5], review:[3.8, 6.1]},
  {normal:[0.1, 0.8], review:[4.6, 8.7]},
  {normal:[0.3, 1.1], review:[5.2, 9.4]}
];

// A one-dimensional, three-nearest-neighbours classifier fitted to the selected records.
export function trainChangeModel(days) {
  const samples = trainingDays.flatMap((day, index) => days.includes(index)
    ? [...day.normal.map(change => ({change, review:false})), ...day.review.map(change => ({change, review:true}))]
    : []);
  return fitChangeModel(samples);
}

export function fitChangeModel(samples) {
  if (samples.length < 3) return null;
  return {
    size:samples.length,
    needsReview(station) {
      const change = Math.abs(station.temperature-station.before);
      const nearest = [...samples].sort((a,b) => Math.abs(a.change-change)-Math.abs(b.change-change)).slice(0,3);
      return nearest.filter(sample => sample.review).length >= 2;
    }
  };
}

export const labelCases = [
  {change:0.8, note:'이웃 지점도 함께 따뜻해졌고 온도계 점검 결과는 정상이었어요.'},
  {change:5.2, note:'이웃 지점은 그대로였고 이 온도계의 햇빛 가림판이 열려 있었어요.'}
];
export const checkedChanges = [
  {change:0.2, review:false}, {change:0.5, review:false},
  {change:4.6, review:true}, {change:8.7, review:true}
];
export function fitClassModel(labels) {
  if (!Array.isArray(labels) || labels.length !== labelCases.length ||
      !labelCases.every((_,i) => labels[i] === 'normal' || labels[i] === 'review')) return null;
  return fitChangeModel([...checkedChanges,...labelCases.map((item,i) => ({change:item.change,review:labels[i] === 'review'}))]);
}
