import { drawGlow, glowFrames } from './glow.mjs';

const themes = {
  sun:    {eye:'happy',   glow:'#ffb438', core:'#fff1bb'},
  moon:   {eye:'sleepy',  glow:'#9b87ef', core:'#eee9ff'},
  partly: {eye:'happy',   glow:'#83cce7', core:'#e7faff'},
  cloud:  {eye:'square',  glow:'#93a6eb', core:'#e9edff'},
  fog:    {eye:'sleepy',  glow:'#98c1cb', core:'#e5f4f3'},
  rain:   {eye:'sad',     glow:'#54b6fc', core:'#dff4ff'},
  snow:   {eye:'excited', glow:'#80e1da', core:'#ecfffc'},
  storm:  {eye:'excited', glow:'#bb8af2', core:'#f5e8ff'}
};
const circle = Math.PI * 2;
const fonts = '"S-Core Dream","Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR",sans-serif';

function star(ctx, x, y, size) {
  ctx.beginPath();
  ctx.moveTo(x, y-size);
  ctx.quadraticCurveTo(x+.15*size, y-.2*size, x+size, y);
  ctx.quadraticCurveTo(x+.2*size, y+.2*size, x, y+size);
  ctx.quadraticCurveTo(x-.2*size, y+.2*size, x-size, y);
  ctx.quadraticCurveTo(x-.2*size, y-.2*size, x, y-size);
  ctx.fill();
}

function skyLight(ctx, day, x, y, t) {
  ctx.save();
  ctx.translate(x,y);
  ctx.fillStyle = day ? '#ffdf87' : '#f3ddff';
  ctx.strokeStyle = '#ffc56a';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  if (day) {
    ctx.arc(0,0,4.8,0,circle);
    ctx.fill();
    ctx.rotate(.16*Math.sin(circle*t));
    ctx.beginPath();
    for (let i=0; i<8; i++) {
      const a = circle*i/8;
      ctx.moveTo(6.6*Math.cos(a),6.6*Math.sin(a));
      ctx.lineTo(8.2*Math.cos(a),8.2*Math.sin(a));
    }
    ctx.stroke();
  } else {
    ctx.moveTo(2,-7);
    ctx.bezierCurveTo(-5,-8.3,-10.3,1.6,-4.3,6.4);
    ctx.bezierCurveTo(-.3,9.7,5.8,7.5,7.2,3.1);
    ctx.bezierCurveTo(.9,5.1,-3.5,-1.8,2,-7);
    ctx.fill();
  }
  ctx.restore();
}

function cloud(ctx, x, y, color) {
  ctx.save();
  ctx.translate(x,y);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-9,4.2);
  ctx.bezierCurveTo(-14.2,4,-14.6,-3.3,-9,-4.3);
  ctx.bezierCurveTo(-7.6,-10.4,1.6,-10.5,4.2,-4.7);
  ctx.bezierCurveTo(10.9,-6.6,15,3.5,7,4.2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function falling(ctx, snow, t) {
  for (let i=0; i<4; i++) {
    const step = (t + i*.27) % 1;
    const x = (i < 2 ? 16 : 79) + (i%2)*4 + (snow ? 1.25*Math.sin(step*circle) : -2*step);
    const y = 30 + 12*step;
    ctx.save();
    ctx.globalAlpha = Math.sin(Math.PI*step);
    ctx.translate(x,y);
    ctx.lineWidth = snow ? .8 : 1.15;
    ctx.strokeStyle = snow ? '#c6fff4' : '#88d3ff';
    ctx.beginPath();
    if (snow) {
      ctx.rotate(step*.7);
      for (let arm=0; arm<3; arm++) {
        const angle = arm*Math.PI/3, dx=2*Math.cos(angle), dy=2*Math.sin(angle);
        ctx.moveTo(-dx,-dy); ctx.lineTo(dx,dy);
      }
    } else { ctx.moveTo(.7,-1.6); ctx.lineTo(-.7,1.6); }
    ctx.stroke();
    ctx.restore();
  }
}

function ornaments(ctx, weather, t, theme) {
  const bob = Math.sin(t*circle);
  if (weather.kind === 'sun' || weather.kind === 'moon') {
    skyLight(ctx, weather.isDay, 50+bob*1.1, 24-bob*.7, t);
    ctx.fillStyle = theme.core;
    star(ctx,36,28,1.1+.35*bob); star(ctx,63,21,1.65-.4*bob);
    return;
  }
  if (weather.kind === 'partly') skyLight(ctx, weather.isDay, 55,21,t);
  cloud(ctx,49+2.2*bob,26,weather.kind === 'storm' ? '#c0a9eb' : '#d6e7f4');
  if (weather.kind === 'snow' || weather.kind === 'rain') falling(ctx, weather.kind === 'snow', t);
  if (weather.kind === 'fog') {
    ctx.strokeStyle = '#a7c4c9'; ctx.lineWidth = .95; ctx.beginPath();
    ctx.moveTo(38+bob,33); ctx.lineTo(57+bob,33);
    ctx.moveTo(48-bob,35.5); ctx.lineTo(62-bob,35.5); ctx.stroke();
  }
  if (weather.kind === 'storm') {
    ctx.save(); ctx.translate(51+2*bob,28); ctx.fillStyle = '#ffdf7b';
    ctx.beginPath(); ctx.moveTo(-1,0); ctx.lineTo(2.8,0); ctx.lineTo(.5,3.4);
    ctx.lineTo(2.8,3.4); ctx.lineTo(-2.4,8); ctx.lineTo(-.9,4.3); ctx.lineTo(-3.3,4.3); ctx.fill();
    ctx.restore();
  }
}

export function drawWeatherFace(canvas, weather, frame) {
  const theme = themes[weather.kind];
  drawGlow(canvas, theme.eye, frame, theme);
  const ctx = canvas.getContext('2d', {alpha:false});
  ctx.save();
  ctx.scale(canvas.width/100, canvas.height/100);
  ctx.lineCap = 'round';
  ornaments(ctx, weather, (frame%glowFrames)/glowFrames, theme);
  ctx.strokeStyle = theme.core; ctx.lineWidth = 1.05;
  ctx.beginPath(); ctx.moveTo(47.1,60.5);
  ctx.quadraticCurveTo(48.6,63.2,50,61.3);
  ctx.quadraticCurveTo(51.4,63.2,52.9,60.5); ctx.stroke();
  ctx.fillStyle = '#e9a7bb';
  for (const x of [18.2,81.8]) {
    ctx.beginPath(); ctx.ellipse(x,62.3,1.7,.8,-.16,0,circle); ctx.fill();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 6.3px ' + fonts;
  const suffix = '  ' + weather.temperature;
  let name = weather.city;
  const chars = Array.from(name);
  while (chars.length > 1 && ctx.measureText(name+suffix).width > 68) { chars.pop(); name = chars.join('')+'…'; }
  ctx.fillStyle = '#fff';
  ctx.fillText(name+suffix, 50,76,68);
  ctx.font = '500 4.1px ' + fonts;
  ctx.fillStyle = '#ced9df';
  ctx.fillText(weather.label+' · '+weather.stamp, 50,84,61);
  ctx.font = '500 3.2px ' + fonts;
  ctx.fillStyle = '#aab8bf';
  ctx.fillText('open-meteo.com', 50,90,44);
  ctx.restore();
}
