import { brand } from './relay/visuals.mjs';
import { chooseBadge, uploadExpression } from './bluetooth.mjs';
import { drawSequenceFrame, encodeExpression, paint, phases, smallerWeatherMovie, weatherMovie } from './media.mjs';
import { glowFrames, glowFps } from './glow.mjs';
import { saveExpressionToDrive } from './usb.mjs';
import { createBadgeEditor } from './blocks.mjs';
import { createPlayer } from './player.mjs';
import { feelings } from './sequence.mjs';
import { createRecorder } from './recorder.mjs';
import { voiceLoadMessage } from './voice.mjs';
import { createWeatherPanel } from './city-weather.mjs';
import { artworkNames } from './artwork.mjs';
import { fingerprint } from './check/avi.mjs';

const el = (id) => document.getElementById(id);
const oldMoods = Object.fromEntries(Object.entries(feelings).map(([key, value]) => [key, value.label]));
const newMoods = { loop:'두 표정 이어 보기', square:'하늘색 네모눈', sharp:'분홍 사선눈' };
const q = new URLSearchParams(location.search);
const smallWeatherLink = q.get('ble') === 'small';
// Only remember a reduced transfer for the same badge in this open tab.
const smallWeatherBadges = new Set();
document.querySelector('.wordmark').replaceWith(brand());
const compact=q.get('via')==='relay';
if(compact)document.body.classList.add('from-relay');
const classCode = q.get('class');
const kmaId=q.get('kma'),soloCode=q.get('solo');
let classReceipt;
if(kmaId) {
  const code=classCode||soloCode||'';
  el('activity-back').href=classCode?'/badge/classroom/?'+new URLSearchParams({code:classCode}):'/badge/solo/?'+new URLSearchParams({station:kmaId});
  el('activity-back').textContent=classCode?'우리 모둠 활동으로':'내 관측 기록으로';
  if(/^[A-F0-9]{7}$/.test(code)) {
    try {const v=JSON.parse(sessionStorage.getItem('kma.receipt.'+code));if(v?.provider==='KMA-ASOS'&&v.record?.id===kmaId&&v.record.observedAt===q.get('at'))classReceipt=v;} catch {}
  }
  if(classReceipt?.teacherPreview){
    el('activity-back').href='/badge/classroom/?'+new URLSearchParams({role:'teacher',station:kmaId,at:q.get('at')});
    el('activity-back').textContent='교사 화면으로';
  }
} else if (/^[A-F0-9]{7}$/.test(classCode || '')) {
  el('activity-back').href = '/badge/classroom/?'+new URLSearchParams({code:classCode});
  el('activity-back').textContent = '우리 모둠 활동으로';
  try { classReceipt=JSON.parse(sessionStorage.getItem('keyring-class-v1.receipt.'+classCode)); } catch { /* Private browsing. */ }
}
let labProgram;
if(q.get('day')==='1'&&classReceipt){
  try {
    const item=JSON.parse(sessionStorage.getItem('kma.program.'+(classCode||soloCode)));
    if(item?.station===kmaId&&Array.isArray(item.program)&&item.program.length>0&&item.program.length<=48&&
      item.program.every(n=>n.type==='emotion'?Object.hasOwn(feelings,n.value):n.type==='wait'&&n.seconds>0&&n.seconds<=20)){
      labProgram=item.program;
    }
  } catch { /* The original observation is still available independently. */ }
}
const eye = el('eyes');
if (Array.from(eye.options).some((o)=>o.value===q.get('eye'))) eye.value=q.get('eye');
const getMoods = () => eye.value === 'glow' ? newMoods : oldMoods;
let mood = Object.hasOwn(getMoods(),q.get('mood')) ? q.get('mood') : Object.keys(getMoods())[0];
let mode = q.get('tab') === 'weather' ? 'weather' : q.has('eye') || q.has('mood') ? 'preset' : 'code';
let atlas = null, image = null, operation = null, loadId = 0, loading = false;
let origin = performance.now(), lastPhase = -1;
let editor, recorder, micBusy = false, idleEmotion = 'happy', keepLastFrame = false;
const player = createPlayer({
  render: (part, frame) => drawSequenceFrame(el('face'), part, frame),
  onPart(part) {
    editor?.highlight(part.id || null);
    el('caption').textContent = part.text || feelings[part.emotion].label;
  },
  onState(state) {
    const messages = { preparing:'목소리를 준비하고 있어요…', loadingVoice: voiceLoadMessage, playing:'블록 순서대로 실행하고 있어요.',
      looping:'연속 재생 중이에요. 멈추기를 누르면 끝나요.', captions:'이 브라우저에서는 자막으로 미리 보여요. 저장 영상에는 목소리도 들어가요.', done:'실행을 마쳤어요.' };
    codeStatus(messages[state]);
    if (state === 'done') { keepLastFrame = true; editor?.highlight(null); }
    el('stop-code').disabled = state === 'done';
  }
});
const loopSwitch = el('loop-code');
player.setLoop(loopSwitch.checked);
loopSwitch.addEventListener('change', () => player.setLoop(loopSwitch.checked));
const capable = Boolean(window.isSecureContext && navigator.bluetooth?.requestDevice);
const canSaveToDrive = window.isSecureContext &&
  (typeof window.showDirectoryPicker === 'function' || typeof window.showSaveFilePicker === 'function');
el('usb-save').hidden = !canSaveToDrive;
const platform = navigator.userAgentData?.platform || navigator.platform || navigator.userAgent;
el('usb-wait').hidden = el('usb-autoplay').hidden = !/Windows|^Win(32|64)/i.test(platform);
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// The hash stays in the URL fragment. The read-only verifier never needs
// the original image or any classroom identifier.
async function offerCheck(bytes){
  const link=el('check-saved');
  link.href='/badge/check/';
  try{
    link.href='/badge/check/#'+await fingerprint(bytes);
  }catch{ /* A standalone file check is still possible. */ }
  link.hidden=false;
}
function status(message, error=false) {
  el('check-saved').hidden=true;
  el('status').textContent = message;
  el('status').dataset.error = String(error);
}
function codeStatus(message, error = false) {
  el('code-status').textContent = message;
  el('code-status').dataset.error = String(error);
}
function stopCode() {
  player.stop();
  keepLastFrame = false;
  editor?.highlight(null);
  el('stop-code').disabled = true;
}
function selection() {
  if (mode === 'code') return { program: editor.read(), voice: el('speech-style').value };
  if (mode === 'weather') {
    if (!weather.value || (!['lesson','kma'].includes(weather.value.source) && Date.now()/1000 - weather.value.time > 3600)) {
      weather.open();
      throw new Error('지금 날씨를 새로 받은 뒤 보내 주세요.');
    }
    return {weather:weather.value};
  }
  return { eye:eye.value, emotion:mood, frames:atlas?.data[eye.value+':'+mood],
    image:mode==='photo'?image:null, zoom:Number(el('zoom').value), x:Number(el('shift-x').value), y:Number(el('shift-y').value) };
}
function enable() {
  const ready = mode === 'weather' ? Boolean(weather.value) :
    mode==='code' ? Boolean(editor) : mode==='photo' ? Boolean(image) : eye.value==='glow' || Boolean(selection().frames);
  el('send').disabled = !capable || !ready || loading || micBusy || Boolean(operation);
  el('usb-save').disabled = !canSaveToDrive || !ready || loading || micBusy || Boolean(operation);
  el('run-code').disabled = !editor || micBusy || Boolean(operation);
  el('code-panel').inert = Boolean(operation);
  el('weather-download').disabled = mode !== 'weather' || !ready || Boolean(operation);
  el('file-download').disabled = !ready || loading || micBusy || Boolean(operation);
  el('file-download').hidden = mode === 'weather';
  el('usb-guide').textContent = (mode === 'weather' ? '‘날씨 영상 다운로드’로 ' : '') +
    '영상을 먼저 받아요. ZIP을 풀고 MOAKIT-USB에서 영상을 고른 뒤 ‘연결 대기’를 눌러요. 배지를 꽂으면 D:\\BAG에 한 번 저장해요.';
}
function display(force=false) {
  if (mode === 'code') {
    if (!player.active && !keepLastFrame) {
      const frame = Math.floor((performance.now() - origin) * glowFps / 1000) % glowFrames;
      if (force || frame !== lastPhase) drawSequenceFrame(el('face'), { emotion: idleEmotion }, frame);
      lastPhase = frame;
    }
    return;
  }
  if (mode === 'weather') {
    const phase = Math.floor((performance.now()-origin)*glowFps/1000)%glowFrames;
    if (force || phase !== lastPhase) {
      paint(el('face'), {weather:weather.value}, phase);
    }
    lastPhase = phase;
    return;
  }
  const design = selection();
  if (mode==='photo' && !image || mode==='preset' && eye.value!=='glow' && !design.frames) {
    const canvas=el('face'), c=canvas.getContext('2d'); c.fillStyle='#121716'; c.fillRect(0,0,canvas.width,canvas.height);
    return;
  }
  const elapsed = (performance.now() - origin) / 1000;
  const phase = mode==='photo' ? 0 : eye.value==='glow' ? Math.floor(elapsed*glowFps)%glowFrames : phases[Math.floor(elapsed*3)%phases.length];
  if (force || phase!==lastPhase) paint(el('face'),design,phase);
  lastPhase=phase;
}
function previewTitle() {
  if (mode === 'weather') {
    const current = weather.value;
    el('caption').textContent = current
      ? [current.source==='kma'&&compact?'':current.city, current.label, current.temperature, '습도 '+current.humidity+'%'].filter(Boolean).join(' · ')
      : '도시 날씨';
    return;
  }
  el('caption').textContent=mode==='code' ? feelings[idleEmotion].label : mode==='photo' ? '내 그림·사진' : getMoods()[mood];
}
function controlsChanged() {
  origin=performance.now(); lastPhase=-1;
  el('progress').hidden=true;
  if (mode === 'weather' && weather.value) {
    if (capable) {
      if (smallWeatherLink) smallerWeatherMovie(weather.value);
      else weatherMovie(weather.value, true);
    }
    weatherMovie(weather.value);
  }
  const connectHint = mode === 'weather' && capable ? (smallWeatherLink
    ? '작은 날씨 영상으로 바로 보내요. USB를 빼고 배지를 켜 주세요.'
    : '블루투스로 보낼 때는 USB 케이블을 빼고 배지를 켜 주세요.') : compact ? (canSaveToDrive?'USB 저장은 키링의 BAG 폴더를 선택해요.':'') : canSaveToDrive
    ? 'USB로 연결했다면 ‘USB 드라이브에 저장’을 누르고 키링의 BAG 폴더를 선택해 주세요.'
    : '키링에서 블루투스 연결 화면을 열고 보내 주세요.';
  if (mode === 'weather' && !weather.value) status('날씨를 받아 오면 키링에 보낼 수 있어요.');
  else status(mode==='photo' && !image?'먼저 사진이나 그림을 골라 주세요.':connectHint);
  previewTitle(); display(true); enable();
}
function moodButtons() {
  const container=el('moods');
  container.replaceChildren();
  for (const [key,label] of Object.entries(getMoods())) {
    const b=document.createElement('button'); b.type='button'; b.setAttribute('aria-pressed',String(key===mood));
    const thumb=document.createElement('canvas'); thumb.width=76;thumb.height=52;thumb.setAttribute('aria-hidden','true');
    const d={eye:eye.value,emotion:key,frames:atlas?.data[eye.value+':'+key]};
    if (d.eye==='glow'||d.frames) paint(thumb,d,key==='loop'?15:0);
    b.append(thumb,document.createTextNode(label));
    b.addEventListener('click',()=>{
      mood=key;
      for (const item of container.children) item.setAttribute('aria-pressed',String(item===b));
      controlsChanged();
    });
    container.append(b);
  }
}
eye.addEventListener('change',()=>{
  if (!Object.hasOwn(getMoods(),mood)) mood=Object.keys(getMoods())[0];
  moodButtons(); controlsChanged();
});
const weather = createWeatherPanel(() => { if (mode === 'weather' && !operation) controlsChanged(); }, q.get('city'), q.get('sample'), classReceipt, kmaId);
const tabs = ['code','preset','photo','weather'];
function selectTab(tab) {
  stopCode();
  if (mode !== tab) { recorder?.cancel(); el('mic-panel').open = false; }
  mode=tab;
  for (const name of tabs) {
    el(name+'-panel').hidden=name!==tab;
    el(name+'-tab').setAttribute('aria-pressed',String(name===tab));
  }
  if (mode === 'code') {
    if (!editor) {
      try {
        editor = createBadgeEditor(el('badge-workspace'), () => {
          stopCode();
          try { idleEmotion = editor.read().find((block) => block.type === 'emotion')?.value || 'happy'; }
          catch { idleEmotion = 'happy'; }
          codeStatus('블록을 바꿨어요. 실행을 눌러 들어 보세요.');
          if (mode === 'code') { previewTitle(); display(true); }
        },labProgram);
        if(labProgram){
          idleEmotion=labProgram[0].value;
          codeStatus('하루의 표정을 블록으로 옮겼어요. 실행해서 확인해요.');
        }
      } catch (error) { codeStatus(error.message, true); }
    }
    editor?.resize();
  }
  if (mode === 'weather') weather.open();
  controlsChanged();
}
for (const tab of tabs) el(tab+'-tab').addEventListener('click', () => selectTab(tab));
el('run-code').addEventListener('click', async () => {
  recorder?.stopListening();
  stopCode();
  try { await player.run(editor.read(), el('speech-style').value); }
  catch (error) { stopCode(); previewTitle(); display(true); codeStatus(error.message, true); }
});
el('stop-code').addEventListener('click', () => {
  stopCode(); previewTitle(); display(true); codeStatus('실행을 멈췄어요.');
});
el('speech-style').addEventListener('change', () => {
  stopCode(); previewTitle(); display(true);
  codeStatus(el('speech-style').selectedOptions[0].text + '로 대사를 읽어요. 실행을 눌러 들어 보세요.');
});
el('voice-on').addEventListener('change', () => player.mute(!el('voice-on').checked));
el('picture').addEventListener('change',async(event)=>{
  const file=event.target.files[0];
  if (!file) return;
  const thisLoad=++loadId;
  image=null;loading=true;el('crop').hidden=true;enable();display(true);
  try {
    if (file.size>25*1024*1024) throw new Error('25MB보다 작은 그림을 골라 주세요.');
    const url=await new Promise((resolve,reject)=>{
      const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('그림을 읽지 못했어요.'));reader.readAsDataURL(file);
    });
    const next=new Image();
    await new Promise((resolve,reject)=>{
      next.onload=resolve;next.onerror=()=>reject(new Error('이 그림을 열 수 없어요. JPG 또는 PNG로 다시 골라 주세요.'));next.src=url;
    });
    if (thisLoad!==loadId) return;
    image=next;el('zoom').value=1;el('shift-x').value=.5;el('shift-y').value=.5;
    el('crop').hidden=false;controlsChanged();
  } catch(err) { if(thisLoad===loadId) status(err.message,true); }
  finally { if(thisLoad===loadId) { loading=false;enable(); } }
});
for (const id of ['zoom','shift-x','shift-y']) el(id).addEventListener('input',()=>{ display(true); });
if (!capable) {
  const message=el('platform');message.hidden=false;
  if (apple) {
    const link=document.createElement('a');link.href='https://apps.apple.com/kr/app/bluefy-web-ble-browser/id1492822055';link.textContent='Bluefy';
    message.append('아이폰·아이패드는 ',link,'에서 이 수업 주소를 열면 배지를 연결할 수 있어요.');
  } else if(compact&&window.isSecureContext)message.textContent='블루투스 전송은 Chrome 또는 Edge에서 열어 주세요.';
  else message.textContent=window.isSecureContext?'블루투스 전송은 블루투스가 있는 기기의 Chrome 또는 Edge에서 열어 주세요.':'배지에 연결하려면 HTTPS 수업 주소를 열어 주세요.';
}

function keepScreenOn(signal) {
  if (!navigator.wakeLock?.request) return;
  let lock, requesting = false;
  async function acquire() {
    if (document.hidden || signal.aborted || requesting || (lock && !lock.released)) return;
    requesting = true;
    try {
      const next = await navigator.wakeLock.request('screen');
      if (signal.aborted || document.hidden) await next.release();
      else lock = next;
    } catch { /* Transfer also works when the OS declines a wake lock. */ }
    finally { requesting = false; }
  }
  document.addEventListener('visibilitychange', acquire, { signal });
  signal.addEventListener('abort', () => { lock?.release().catch(() => {}); }, { once: true });
  acquire();
}

function showStage(label, percent) {
  el('progress').hidden=percent===undefined;
  if (percent!==undefined) el('progress').value=percent;
  status(label+(percent===undefined?'…':' · '+percent+'%'));
}
async function downloadMovie(event) {
  if (operation || event.currentTarget.disabled) return;
  let design;
  try { design = selection(); } catch (error) { status(error.message, true); return; }
  const controller = new AbortController();
  operation = controller;
  el('controls').disabled = true;
  enable();
  try {
    status('저장할 영상을 준비하고 있어요.');
    if (mode === 'code') { stopCode(); recorder?.stopListening(); }
    const bytes = design.weather ? await weatherMovie(design.weather)
      : await encodeExpression(design, {width:368, height:368}, controller.signal, () => status(voiceLoadMessage));
    controller.signal.throwIfAborted();
    const url = URL.createObjectURL(new Blob([bytes], {type:'video/x-msvideo'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = artworkNames[0];
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    status((design.weather ? design.weather.city + ' 날씨' : '키링') + ' 영상 다운로드를 시작했어요. ' + link.download + ' 파일을 확인하세요.');
  } catch (error) { status(error.message, true); }
  finally { operation = null; el('controls').disabled = false; enable(); }
}
el('weather-download').addEventListener('click', downloadMovie);
el('file-download').addEventListener('click', downloadMovie);
el('send').addEventListener('click',async()=>{
  if (operation || el('send').disabled) return;
  let design;
  try { design = selection(); } catch (error) { status(error.message, true); return; }
  if (mode === 'code') { stopCode(); recorder?.stopListening(); }
  const controller=new AbortController();operation=controller;
  el('controls').disabled=true;el('cancel').hidden=true;enable();
  let device;
  try {
    showStage('목록에서 내 E01을 선택해 주세요');
    device=await chooseBadge();
    el('cancel').hidden=false;
    keepScreenOn(controller.signal);
    let sent;
    const smallFirst = design.weather && (smallWeatherLink || smallWeatherBadges.has(device.id));
    if (smallFirst) {
      showStage('작은 날씨 영상 준비 중');
      await smallerWeatherMovie(design.weather, undefined, controller.signal);
    }
    const prepare = async (size, signal) => {
      sent=smallFirst ? await smallerWeatherMovie(design.weather, size, signal) :
        design.weather ? await weatherMovie(design.weather,true,size) : await encodeExpression(design, {
        ...size, jpegQuality: design.image ? 0.78 : 0.58
      }, signal, () => status(voiceLoadMessage));
      return sent;
    };
    const smaller = design.weather && !smallFirst ? async (size, signal) => {
      if (device.id) smallWeatherBadges.add(device.id);
      sent = await smallerWeatherMovie(design.weather, size, signal);
      return sent;
    } : undefined;
    const { name, byteLength, elapsedMs, retried, reduced, removed, cleanupIncomplete, galleryUnavailable } =
      await uploadExpression(device, prepare, showStage, controller.signal, smaller);
    const summary = '전송 완료! 키링에서 ' + name + ' 확인 · ' +
      (reduced ? '작은 날씨 영상으로 재전송 ' : smallFirst ? '작은 날씨 영상 전송 ' : retried ? '재연결 후 파일 전송 ' : '파일 전송 ') +
      (elapsedMs / 1000).toFixed(1) + '초 · ' + Math.round(byteLength / 1000) + ' KB';
    const cleanup = removed ? ' · 이전 작품 ' + removed + '개 정리' : '';
    const help = cleanupIncomplete ? ' 이전 작품 정리를 마치지 못했어요. USB로 BAG 폴더에 저장해 주세요.' :
      galleryUnavailable ? ' 예전 작품이 남아 있으면 USB로 BAG 폴더에 한 번 저장해 주세요.' : '';
    status(summary + cleanup + help);
    await offerCheck(sent);
  } catch(err) {
    let message=err.message;
    if (design.weather && device?.id && message?.includes('E01-1')) smallWeatherBadges.add(device.id);
    if (err.name==='NotFoundError') message=el('cancel').hidden?'배지를 선택하지 않았어요. E01을 켜고 다시 눌러 주세요.':'이 기기에서 E01의 그림 전송 기능을 찾지 못했어요.';
    else if (err.name==='NetworkError'||err.name==='NotSupportedError') message='배지 연결을 확인해 주세요. 배지를 깨우고 다른 앱의 연결을 끈 뒤 다시 보내 주세요.';
    status(message||'전송을 마치지 못했어요. 다시 보내 주세요.',true);
  } finally {
    controller.abort();
    operation=null;el('controls').disabled=false;el('cancel').hidden=true;el('progress').hidden=true;enable();
  }
});
el('cancel').addEventListener('click',()=>operation?.abort(new DOMException('전송을 취소했어요.', 'AbortError')));
el('usb-save').addEventListener('click', async () => {
  if (operation || el('usb-save').disabled) return;
  let design;
  try { design = selection(); } catch (error) { status(error.message, true); return; }
  if (mode === 'code') { stopCode(); recorder?.stopListening(); }
  const controller = new AbortController();
  operation = controller;
  el('controls').disabled = true;
  el('progress').hidden = true;
  enable();
  try {
    status('키링 USB 드라이브의 BAG 폴더를 선택해 주세요.');
    el('cancel').hidden=false;
    keepScreenOn(controller.signal);
    const { name, removed, cleanupIncomplete, filePickerOnly, bytes } =
      await saveExpressionToDrive(design, controller.signal, showStage);
    let result = name + ' 저장 완료. ';
    if (removed) result += '이전 작품 ' + removed + '개를 정리했어요. ';
    if (cleanupIncomplete) result += '이전 작품이 일부 남아 있어요. 같은 BAG 폴더에 다시 저장해 주세요.';
    else if (filePickerOnly) result += '다음에도 같은 파일에 덮어써 주세요. 예전 파일 정리에는 BAG 폴더 선택이 필요해요.';
    else result += '키링 드라이브를 안전하게 꺼낸 뒤 재생해 보세요.';
    status(result);
    await offerCheck(bytes);
  } catch (err) {
    if (err.name === 'AbortError' || controller.signal.aborted) status('USB 저장을 취소했어요.');
    else if (err.name === 'NotAllowedError' || err.name === 'SecurityError') {
      status('선택한 위치에 쓸 수 없어요. 키링 드라이브의 BAG 폴더를 선택하고 저장을 허용해 주세요.', true);
    } else if (err instanceof DOMException) {
      status('파일 저장을 마치지 못했어요. USB 연결과 남은 공간을 확인해 주세요.', true);
    } else status(err.message || 'USB 저장을 마치지 못했어요.', true);
  } finally {
    controller.abort();
    el('cancel').hidden=true;
    operation = null;
    el('controls').disabled = false;
    enable();
  }
});
recorder = createRecorder({
  beforeCapture() {
    if (player.active) codeStatus('표정 실행을 멈췄어요.');
    stopCode(); previewTitle(); display(true);
  },
  onBusyChange(busy) { micBusy = busy; enable(); },
  onInsert(clip) {
    const label = editor.addRecording(clip);
    status(label + ' 블록을 넣었어요. 원하는 표정 아래로 옮긴 뒤 실행해 보세요.');
  }
});
window.addEventListener('pagehide',()=>{ stopCode(); recorder.cancel(); operation?.abort(new Error('배지 연결을 종료했어요.')); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && mode === 'weather' && !operation) weather.open();
  if (document.hidden) recorder.cancel();
  if (document.hidden && player.active) { stopCode(); previewTitle(); codeStatus('실행을 멈췄어요.'); }
});
moodButtons(); selectTab(mode);
setInterval(()=>{if(!document.hidden)display();},75);
fetch('/sprites.json').then((r)=>{if(!r.ok)throw new Error();return r.json();}).then((data)=>{
  atlas=data;moodButtons();display(true);enable();
}).catch(()=>{if(eye.value!=='glow'&&mode==='preset')status('기존 표정을 불러오지 못했어요. 빛나는 로봇 눈은 바로 사용할 수 있어요.',true);});
