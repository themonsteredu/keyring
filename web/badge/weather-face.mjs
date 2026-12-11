import { glowFrames } from './glow.mjs';

const turn = Math.PI * 2;
const family = 'S-Core Dream Weather';
let fontReady;

async function loadWeatherFont() {
  const url = new URL('./fonts/SCDream6.otf',import.meta.url);
  const face = new FontFace(family,'url("'+url.href+'")',{weight:'700'});
  document.fonts.add(await face.load());
}

export function ensureWeatherFont() {
  fontReady ??= loadWeatherFont().catch(() => {
    fontReady = null;
    throw new Error('날씨 숫자 글꼴을 받지 못했어요. 날씨 새로 받기를 눌러 주세요.');
  });
  return fontReady;
}

function sparkle(ctx, x, y, size) {
  ctx.beginPath();
  ctx.moveTo(x, y-size);
  ctx.quadraticCurveTo(x+.2*size, y-.2*size, x+size, y);
  ctx.quadraticCurveTo(x+.2*size, y+.2*size, x, y+size);
  ctx.quadraticCurveTo(x-.2*size, y+.2*size, x-size, y);
  ctx.quadraticCurveTo(x-.2*size, y-.2*size, x, y-size);
  ctx.fill();
}

function skyLight(ctx, day, x, y, scale, wave) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  ctx.rotate(.09*wave);
  if (day) {
    ctx.strokeStyle = '#ffcd6d';
    ctx.lineWidth = 2.35;
    ctx.beginPath();
    for (let i=0; i<8; i++) {
      const a = turn*i/8;
      ctx.moveTo(12.7*Math.cos(a),12.7*Math.sin(a));
      ctx.lineTo(15.1*Math.cos(a),15.1*Math.sin(a));
    }
    ctx.stroke();
    const gold = ctx.createLinearGradient(-2,-9,3,9);
    gold.addColorStop(0,'#fff29e'); gold.addColorStop(1,'#ffb548');
    ctx.fillStyle = gold;
    ctx.beginPath(); ctx.arc(0,0,9.8,0,turn); ctx.fill();
    ctx.strokeStyle = '#fff8c7'; ctx.lineWidth = 1.25;
    ctx.beginPath(); ctx.arc(-.6,-.25,6.9,3.57,4.53); ctx.stroke();
  } else {
    ctx.fillStyle = '#ffe2a2';
    ctx.beginPath(); ctx.moveTo(3,-12);
    ctx.bezierCurveTo(-6,-14,-15,-5,-12,4);
    ctx.bezierCurveTo(-9,14,5,17,12,5);
    ctx.bezierCurveTo(1,10,-7,-3,3,-12); ctx.fill();
  }
  ctx.restore();
}

function cloud(ctx, x, y, gathering=false) {
  ctx.save();
  ctx.translate(x,y);
  const shade = ctx.createLinearGradient(0,-10,0,7);
  shade.addColorStop(0, gathering ? '#e7def8' : '#f8fbff');
  shade.addColorStop(1, gathering ? '#a59ecc' : '#b5d8ee');
  ctx.fillStyle = shade;
  ctx.beginPath(); ctx.moveTo(-13,6.4);
  ctx.bezierCurveTo(-22,6.4,-22,-5.6,-13.6,-6.2);
  ctx.bezierCurveTo(-10,-16.5,3,-15.2,6,-7.6);
  ctx.bezierCurveTo(10.7,-10.4,16.2,-7.1,16.6,-3.3);
  ctx.bezierCurveTo(23,-1.3,21.4,6.4,14.3,6.4);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drops(ctx, snow, phase) {
  ctx.strokeStyle = snow ? '#cbf6ef' : '#81d8ff';
  for (let i=0; i<4; i++) {
    const step = (phase + i*.31) % 1;
    ctx.save();
    ctx.translate(39+7.5*i+(snow ? Math.sin(step*turn) : -2*step), 32+9*step);
    ctx.globalAlpha = Math.sin(step*Math.PI);
    ctx.lineWidth = snow ? .95 : 1.6;
    ctx.beginPath();
    if (snow) {
      ctx.rotate(step*.8);
      for (let arm=0; arm<3; arm++) {
        const a = arm*Math.PI/3, dx=1.7*Math.cos(a), dy=1.7*Math.sin(a);
        ctx.moveTo(-dx,-dy); ctx.lineTo(dx,dy);
      }
    } else { ctx.moveTo(.6,-1.4); ctx.lineTo(-.6,1.4); }
    ctx.stroke();
    ctx.restore();
  }
}

function drawIcon(ctx, weather, phase) {
  const wave = Math.sin(phase*turn);
  const kind = weather.kind;
  if (kind === 'sun' || kind === 'moon') {
    skyLight(ctx,kind === 'sun',50,25+.7*wave,1,wave);
    ctx.fillStyle = kind === 'sun' ? '#ffe7a4' : '#e2d7ff';
    sparkle(ctx,70,22,1.8+.4*wave);
    sparkle(ctx,30,30,1.2-.3*wave);
    return;
  }
  if (kind === 'partly') skyLight(ctx,weather.isDay,58,19,.74,wave);
  const y = kind === 'cloud' ? 28 : 25;
  cloud(ctx, (kind === 'partly' ? 46 : 50)+1.4*wave, y+.55*wave, kind === 'storm');
  if (kind === 'rain' || kind === 'snow') drops(ctx,kind === 'snow',phase);
  if (kind === 'fog') {
    ctx.strokeStyle = '#adccdb'; ctx.lineWidth = 1.55; ctx.beginPath();
    ctx.moveTo(36+wave,35.2); ctx.lineTo(59+wave,35.2);
    ctx.moveTo(45-wave,39.1); ctx.lineTo(64-wave,39.1); ctx.stroke();
  }
  if (kind === 'storm') {
    ctx.save(); ctx.translate(50+wave,30);
    ctx.fillStyle = '#ffd169';
    ctx.beginPath(); ctx.moveTo(-1.2,0); ctx.lineTo(4,0); ctx.lineTo(1,4.2);
    ctx.lineTo(4.4,4.2); ctx.lineTo(-3.2,12); ctx.lineTo(-1.2,6.4);
    ctx.lineTo(-5,6.4); ctx.closePath(); ctx.fill(); ctx.restore();
  }
}

function dropIcon(ctx, x, centerY) {
  ctx.beginPath(); ctx.moveTo(x,centerY-4.4);
  ctx.bezierCurveTo(x-1,centerY-2.6,x-3.2,centerY-.5,x-3.2,centerY+1.3);
  ctx.bezierCurveTo(x-3.2,centerY+5.2,x+3.2,centerY+5.2,x+3.2,centerY+1.3);
  ctx.bezierCurveTo(x+3.2,centerY-.5,x+1,centerY-2.6,x,centerY-4.4);
  ctx.fill();
}

function drawReading(ctx, value, unit, centerY, size, unitSize, maxWidth) {
  const humidity = unit === '%';
  const valueFont = '700 '+size+'px "'+family+'"';
  const unitFont = '700 '+unitSize+'px "'+family+'"';
  const prefix = humidity ? 10 : 0;
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = valueFont;
  const width = ctx.measureText(value).width;
  const digits = ctx.measureText('0');
  ctx.font = unitFont;
  const total = prefix+width+1.1+ctx.measureText(unit).width;
  const scale = Math.min(1,maxWidth/total);
  ctx.translate(50,centerY);
  ctx.scale(scale,scale);
  const x = -total/2;
  const baseline = (digits.actualBoundingBoxAscent-digits.actualBoundingBoxDescent)/2;
  ctx.fillStyle = humidity ? '#98dff3' : '#fffaf0';
  if (humidity) dropIcon(ctx,x+3.2,0);
  ctx.font = valueFont;
  ctx.fillText(value,x+prefix,baseline);
  ctx.font = unitFont;
  ctx.fillText(unit,x+prefix+width+1.1,baseline);
  ctx.restore();
}

export function drawWeatherFace(canvas, weather, frame=0) {
  const ctx = canvas.getContext('2d',{alpha:false});
  ctx.save();
  ctx.setTransform(canvas.width/100,0,0,canvas.height/100,0,0);
  const background = ctx.createRadialGradient(50,26,2,50,43,68);
  background.addColorStop(0,'#253949'); background.addColorStop(1,'#0d1927');
  ctx.fillStyle = background;
  ctx.fillRect(0,0,100,100);
  ctx.lineCap = 'round';
  const phase = (frame % glowFrames)/glowFrames;
  if (weather) {
    drawIcon(ctx,weather,phase);
    drawReading(ctx,weather.temperature.slice(0,-2),'°C',55.5,25,13,78);
    drawReading(ctx,String(weather.humidity),'%',78.5,19,11,65);
  } else {
    ctx.globalAlpha = .65;
    cloud(ctx,50+Math.sin(phase*turn),51);
  }
  ctx.restore();
}
