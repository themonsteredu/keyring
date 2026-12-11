import { glowFrames } from './glow.mjs';

const turn = 2 * Math.PI;
const family = 'S-Core Dream Weather';
const cellSize = 256;
const tiles = {sun:0, moon:1, cloud:2, drop:3, star:4, bolt:5};
const skies = {
  sun: ['#f4bc9c','#ffdfb8'], moon: ['#9c91c3','#d2c7e4'],
  partly: ['#add8d6','#e1eddd'], cloud: ['#b7c9dc','#dbe4e9'],
  fog: ['#b2c9be','#dfe5d6'], rain: ['#a1c0d6','#d3e3e8'],
  snow: ['#97c8cd','#cee9e4'], storm: ['#aba1c3','#d3cee0']
};
let atlas, ready;

async function loadFont() {
  try {
    const url = new URL('./fonts/SCDream6.otf',import.meta.url);
    return await new FontFace(family,'url("'+url.href+'")',{weight:'700'}).load();
  } catch {
    throw new Error('날씨 숫자 글꼴을 받지 못했어요. 날씨 새로 받기를 눌러 주세요.');
  }
}

async function loadCharms() {
  const image = new Image();
  image.src = new URL('./art/weather-felt.webp',import.meta.url).href;
  try {
    await image.decode();
    if (image.naturalWidth === 3*cellSize && image.naturalHeight === 2*cellSize) return image;
  } catch { /* The panel lets the student retry after a failed download. */ }
  throw new Error('날씨 그림을 받지 못했어요. 날씨 새로 받기를 눌러 주세요.');
}

export function prepareWeatherDisplay() {
  ready ??= Promise.all([loadFont(),loadCharms()]).then(([font,image]) => {
    document.fonts.add(font);
    atlas = image;
  }).catch(error => {
    ready = null;
    throw error;
  });
  return ready;
}

function charm(ctx, name, x, y, size, angle=0) {
  const index = tiles[name];
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  ctx.drawImage(atlas,index%3*cellSize,Math.floor(index/3)*cellSize,cellSize,cellSize,
    -size/2,-size/2,size,size);
  ctx.restore();
}

function backdrop(ctx, colors) {
  const sky = ctx.createLinearGradient(16,5,77,59);
  sky.addColorStop(0,colors[0]);
  sky.addColorStop(1,colors[1]);
  ctx.fillStyle = sky;
  ctx.fillRect(0,0,100,100);

  ctx.beginPath();
  ctx.moveTo(0,49);
  ctx.bezierCurveTo(7,44,14,46,19,51);
  ctx.bezierCurveTo(24,44,32,46,37,51);
  ctx.bezierCurveTo(43,47,49,48,55,52);
  ctx.bezierCurveTo(61,45,69,46,75,50);
  ctx.bezierCurveTo(82,43,89,44,94,48);
  ctx.quadraticCurveTo(98,46,100,46);
  ctx.lineTo(100,100); ctx.lineTo(0,100); ctx.closePath();
  ctx.fillStyle = '#fff7e9';
  ctx.fill();
  ctx.save();
  ctx.lineWidth = .48;
  ctx.strokeStyle = 'rgba(112,77,76,.28)';
  ctx.setLineDash([1.35,1.55]);
  ctx.beginPath(); ctx.arc(50,50,46.9,0,turn); ctx.stroke();
  ctx.restore();
}

function snowflake(ctx,x,y,size,angle) {
  ctx.save();
  ctx.translate(x,y); ctx.rotate(angle);
  ctx.beginPath();
  for (let i=0; i<6; i++) {
    ctx.moveTo(0,0); ctx.lineTo(0,-size);
    ctx.moveTo(0,-size*.53); ctx.lineTo(size*.25,-size*.77);
    ctx.rotate(turn/6);
  }
  ctx.lineWidth = 1.2; ctx.strokeStyle = '#749faa'; ctx.stroke();
  ctx.lineWidth = .66; ctx.strokeStyle = '#fffdf2'; ctx.stroke();
  ctx.restore();
}

function precipitation(ctx,snow,phase) {
  for (let i=0; i<3; i++) {
    const step = (phase*2+i/3)%1;
    const x = 37+13*i+(snow ? 1.5*Math.sin(turn*step+i) : -2*step);
    const y = 35+12.5*step;
    ctx.save();
    ctx.globalAlpha = Math.min(1,Math.sin(Math.PI*step)*2);
    if (snow) snowflake(ctx,x,y,2.25,step*.85+i);
    else charm(ctx,'drop',x,y,7.8,-.18);
    ctx.restore();
  }
}

function mist(ctx,wave) {
  ctx.lineCap = 'round';
  for (let i=0; i<2; i++) {
    const dx = i ? -wave*1.9 : wave*1.9;
    const x = 33+i*7+dx, y = 39+i*4.6;
    ctx.beginPath(); ctx.moveTo(x,y);
    ctx.bezierCurveTo(x+8,y+1,x+15,y-1.5,x+26-i*5,y);
    ctx.lineWidth = 2.5; ctx.strokeStyle = '#adbec0'; ctx.stroke();
    ctx.lineWidth = 1.55; ctx.strokeStyle = '#fffae9'; ctx.stroke();
  }
}

function scene(ctx,weather,phase) {
  const wave = Math.sin(phase*turn);
  const sway = Math.cos(phase*turn);
  const kind = weather.kind;
  if (kind === 'sun') {
    charm(ctx,'star',25.5,26+.8*sway,7.4,-.2+.14*wave);
    charm(ctx,'sun',48,28.9+1.15*wave,44,.095*wave-.065);
    charm(ctx,'cloud',70+1.5*sway,40+.5*wave,21.5,-.08);
  } else if (kind === 'moon') {
    charm(ctx,'moon',47,28.2+wave,42,-.1+.07*wave);
    charm(ctx,'star',60.5,24+sway,15,.14*wave+.15);
    charm(ctx,'star',29,34+.6*wave,6.5,-.23-.11*sway);
  } else if (kind === 'partly') {
    charm(ctx,weather.isDay ? 'sun' : 'moon',59+sway,23+.7*wave,33,-.08+.075*wave);
    charm(ctx,'cloud',45+2.1*wave,36+.5*sway,43,.025*sway);
  } else if (kind === 'cloud') {
    ctx.save(); ctx.globalAlpha = .74;
    charm(ctx,'cloud',61-1.5*wave,22+.7*sway,33,.1);
    ctx.restore();
    charm(ctx,'cloud',45+2*wave,33+sway,49,-.045+.025*wave);
  } else {
    if (kind === 'rain' || kind === 'snow') precipitation(ctx,kind === 'snow',phase);
    charm(ctx,'cloud',50+1.3*wave,24+.8*sway,47,-.035+.025*wave);
    if (kind === 'storm') {
      charm(ctx,'bolt',52+wave,39+.9*sway,20,-.14+.08*wave);
      charm(ctx,'drop',37-.8*wave,40+sway,6.3,-.19);
    }
    if (kind === 'fog') mist(ctx,wave);
  }
}

function drawReading(ctx,value,unit,centerY,size,unitSize,maxWidth) {
  const humidity = unit === '%';
  const valueFont = '700 '+size+'px "'+family+'"';
  const unitFont = '700 '+unitSize+'px "'+family+'"';
  const prefix = humidity ? 9.6 : 0;
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = valueFont;
  const width = ctx.measureText(value).width;
  const digits = ctx.measureText('0');
  ctx.font = unitFont;
  const total = prefix+width+1+ctx.measureText(unit).width;
  const scale = Math.min(1,maxWidth/total);
  ctx.translate(50,centerY);
  ctx.scale(scale,scale);
  const x = -total/2;
  const baseline = (digits.actualBoundingBoxAscent-digits.actualBoundingBoxDescent)/2;

  if (humidity) {
    ctx.fillStyle = '#d9ebe2';
    ctx.beginPath(); ctx.roundRect(x-3.2,-9,total+6.4,18,9); ctx.fill();
    charm(ctx,'drop',x+4,0,10,-.13);
  }
  ctx.fillStyle = humidity ? '#315e60' : '#543b39';
  ctx.font = valueFont;
  ctx.fillText(value,x+prefix,baseline);
  ctx.font = unitFont;
  ctx.fillText(unit,x+prefix+width+1,baseline);
  ctx.restore();
}

function pending(ctx,phase) {
  const x = 50+Math.sin(phase*turn);
  if (atlas) {
    charm(ctx,'cloud',x,41,35);
    return;
  }
  ctx.save();
  ctx.translate(x,41);
  ctx.fillStyle = '#fffaed'; ctx.strokeStyle = '#c7b8b1'; ctx.lineWidth = .75;
  ctx.beginPath(); ctx.moveTo(-9,5);
  ctx.bezierCurveTo(-16,5,-16,-4,-10,-4);
  ctx.bezierCurveTo(-8,-12,2,-12,5,-5.5);
  ctx.bezierCurveTo(14,-9,17,5.5,9,5.5); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

export function drawWeatherFace(canvas,weather,frame=0) {
  const ctx = canvas.getContext('2d',{alpha:false});
  ctx.save();
  ctx.setTransform(canvas.width/100,0,0,canvas.height/100,0,0);
  ctx.lineCap = 'round';
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const phase = (frame%glowFrames)/glowFrames;
  const sky = weather?.kind === 'partly' && !weather.isDay ? 'moon' : weather?.kind;
  backdrop(ctx,skies[sky] || skies.cloud);
  if (weather && atlas) {
    scene(ctx,weather,phase);
    drawReading(ctx,weather.temperature.slice(0,-2),'°C',63,24.8,13.3,74);
    drawReading(ctx,String(weather.humidity),'%',82.1,17,10,56);
  } else {
    pending(ctx,phase);
  }
  ctx.restore();
}
