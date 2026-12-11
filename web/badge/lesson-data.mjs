// All times and readings in this activity are fictitious local observations.
export const stations = [
  {id:'field', name:'운동장', before:17.8, temperature:18, beforeHumidity:65, humidity:64},
  {id:'library', name:'도서관', before:17.3, temperature:17.6, beforeHumidity:69, humidity:68},
  {id:'roof', name:'옥상', before:18, temperature:28, beforeHumidity:64, humidity:64}
];
export const traceStations = stations.slice(0, 2);

export function lessonWeather(id) {
  const station = traceStations.find(item => item.id === id);
  if (!station) return null;
  return {source:'lesson', city:'광주 '+station.name, temperature:station.temperature+'°C',
    humidity:station.humidity, stamp:'10:00', kind:'partly', label:'구름 조금', isDay:true};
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
