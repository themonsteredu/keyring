// Both frames use the same eye outline. The animation changes the top edge,
// colour and eyelid height continuously, including on the loop boundary.
export const glowFps = 8;
export const glowFrames = 32;
const ease = (n) => { const v = Math.max(0,Math.min(1,n)); return v*v*(3-2*v); };
const mix = (a,b,k) => a.map((n,i) => Math.round(n+(b[i]-n)*k));
const rgb = (v) => 'rgb(' + v.join(',') + ')';

export function drawGlow(canvas, mode, index, palette) {
  const ctx = canvas.getContext('2d', { alpha:false });
  const w = canvas.width, h = canvas.height;
  ctx.save();
  ctx.setTransform(1,0,0,1,0,0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0,0,w,h);
  ctx.scale(w/100,h/100);
  const t = (index % glowFrames) / glowFrames;
  const transition = ease((t-.36)/.13) * (1-ease((t-.81)/.13));
  const pink = mode === 'loop' ? transition : ['sharp','angry','love'].includes(mode) ? 1 : 0;
  const blink = Math.max(0, 1 - Math.abs(t-.25)/.057);
  const gaze = 2.05 * Math.sin(t*Math.PI*2);
  const opacity = 0.68 + 0.32*Math.sin(t*Math.PI*4+.8);
  const accents = { excited:'#5ff0c3', sleepy:'#a493fc', sad:'#779fff' };
  const glow = palette?.glow || accents[mode] || rgb(mix([39,204,244],[235,44,164],pink));
  const core = palette?.core || rgb(mix([229,252,254],[255,231,248],pink));
  const topOuter = mode==='sad' ? -5 : -14.5 - pink*1.4;
  const topInner = -14.5 + pink*11.0;
  const radius = 5.7 - pink*3.0;
  const half = 12.15 + pink*.55, bottom=14.8;
  const drawEye = (x, mirror) => {
    ctx.save();
    ctx.translate(x+gaze,52+Math.sin(t*Math.PI*2)*.65);
    const openness = mode==='sleepy' ? .38 : mode==='excited' ? 1.17 : 1;
    ctx.scale(mirror,(1-.89*blink)*openness);
    ctx.beginPath();
    if (mode==='love') {
      ctx.moveTo(0,13);
      ctx.bezierCurveTo(-2,10,-16,2,-14,-8);
      ctx.bezierCurveTo(-12,-16,-4,-16,0,-9);
      ctx.bezierCurveTo(5,-16,13,-16,14,-8);
      ctx.bezierCurveTo(16,0,5,10,0,13);
    } else {
      ctx.moveTo(-half,topOuter+radius);
      ctx.quadraticCurveTo(-half,topOuter,-half+radius,topOuter+pink*.7);
      ctx.lineTo(half-radius*.48,topInner);
      ctx.quadraticCurveTo(half,topInner+.2,half,topInner+radius*.7);
      ctx.lineTo(half,bottom-5.4);
      ctx.quadraticCurveTo(half,bottom,half-5.4,bottom);
      ctx.lineTo(-half+5.4,bottom);
      ctx.quadraticCurveTo(-half,bottom,-half,bottom-5.4);
    }
    ctx.closePath();
    ctx.fillStyle=core;
    ctx.shadowColor=glow;
    ctx.shadowBlur=w*.047;
    ctx.fill();
    ctx.shadowBlur=w*.016;
    ctx.fill();
    ctx.restore();
  };
  drawEye(32.8,1);
  drawEye(67.2,-1);
  if (pink>.05) {
    ctx.translate(76+gaze*.65,29.2);
    ctx.globalAlpha=pink*opacity;
    const s=1.7+.6*opacity;
    ctx.lineWidth=.95;
    ctx.strokeStyle=core;
    ctx.shadowColor=glow;
    ctx.shadowBlur=w*.022;
    ctx.beginPath();
    ctx.moveTo(0,-s);
    ctx.quadraticCurveTo(s*.17,-s*.22,s,0);
    ctx.quadraticCurveTo(s*.22,s*.16,0,s);
    ctx.quadraticCurveTo(-s*.17,s*.22,-s,0);
    ctx.quadraticCurveTo(-s*.22,-s*.17,0,-s);
    ctx.stroke();
  }
  ctx.restore();
}
