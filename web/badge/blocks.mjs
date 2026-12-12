import { feelings, speechExample, spokenText, textLimit } from './sequence.mjs';

import { greeting } from './phrases.mjs';

const category = (name, colour, types) => ({
  kind: 'category', name, colour,
  contents: types.map((type) => ({ kind: 'block', type: 'badge_' + type }))
});

export function createBadgeEditor(element, onEdit, initial=speechExample) {
  const B = globalThis.Blockly;
  if (!B) throw new Error('블록을 불러오지 못했어요. 페이지를 다시 열어 주세요.');
  const recordings = new Map();
  function recordingOptions() {
    const options = Array.from(recordings, ([id, clip]) => [clip.label, id]);
    options.push([recordings.size ? '녹음 고르기' : '먼저 녹음하기', 'pending']);
    return options;
  }
  const chain = { previousStatement: null, nextStatement: null };
  if (!B.Blocks.badge_start) B.defineBlocksWithJsonArray([
    { type: 'badge_start', message0: '키링 시작할 때', nextStatement: null, colour: '#bd8522', hat: 'cap' },
    { type: 'badge_emotion', message0: '표정을 %1 으로 바꾸기', args0: [{ type: 'field_dropdown', name: 'MOOD',
      options: Object.entries(feelings).map(([value, mood]) => [mood.label, value]) }], colour: '#525eb4', ...chain },
    { type: 'badge_sayMood', message0: '표정에 어울리는 말 하기', colour: '#914e99',
      tooltip: '바로 앞에서 고른 표정에 맞는 대사를 읽어요.', ...chain },
    { type: 'badge_say', message0: '%1 말하기', args0: [{ type: 'field_input', name: 'TEXT', text: greeting }],
      colour: '#914e99', tooltip: '글자 칸을 눌러 내가 읽고 싶은 문장을 써요. 한 블록에 ' + textLimit + '자까지 담을 수 있어요.', ...chain },
    { type: 'badge_wait', message0: '%1 초 기다리기', args0: [{ type: 'field_number', name: 'SECONDS', value: 1, min: .1, max: 30, precision: .1 }],
      colour: '#a86c25', ...chain },
    { type: 'badge_repeat', message0: '%1 번 반복하기', args0: [{ type: 'field_number', name: 'COUNT', value: 2, min: 1, max: 20, precision: 1 }],
      message1: '%1', args1: [{ type: 'input_statement', name: 'DO' }], colour: '#a86c25', ...chain }
  ]);
  B.Blocks.badge_recording = {
    init() {
      this.appendDummyInput().appendField('내 목소리').appendField(new B.FieldDropdown(recordingOptions), 'CLIP').appendField('재생하기');
      this.setPreviousStatement(true); this.setNextStatement(true); this.setColour('#914e99');
      this.setTooltip('편집기 아래의 내 목소리 녹음에서 녹음하고, 재생할 목소리를 골라요.');
    }
  };
  const narrow = matchMedia('(max-width: 680px)').matches;
  const ws = B.inject(element, {
    toolbox: { kind: 'categoryToolbox', contents: [
      category('표정', '#525eb4', ['emotion']),
      category('말하기', '#914e99', ['sayMood', 'say', 'recording']),
      category('시간·반복', '#a86c25', ['wait', 'repeat'])
    ] },
    renderer: 'zelos', media: '/vendor/blockly/media/', sounds: false,
    horizontalLayout: narrow, toolboxPosition: 'start', trashcan: true, maxBlocks: 65,
    zoom: { controls: true, wheel: false, startScale: narrow ? .77 : .9, minScale: .5, maxScale: 1.3, scaleSpeed: 1.12 },
    move: { scrollbars: true, drag: true, wheel: true },
    grid: { spacing: 24, length: 2, colour: '#d7e1dc', snap: false }
  });

  function reset() {
    B.Events.disable();
    try {
      ws.clear();
      const start = ws.newBlock('badge_start');
      start.setDeletable(false);
      start.initSvg(); start.render(); start.moveBy(20, 16);
      let next = start.nextConnection;
      for (const node of initial) {
        const block = ws.newBlock('badge_' + node.type);
        if (node.type === 'emotion') block.setFieldValue(node.value, 'MOOD');
        if (node.type === 'say') block.setFieldValue(node.text, 'TEXT');
        if (node.type === 'wait') block.setFieldValue(String(node.seconds), 'SECONDS');
        block.initSvg(); next.connect(block.previousConnection); block.render();
        next = block.nextConnection;
      }
      start.render();
    } finally { B.Events.enable(); }
    ws.clearUndo();
    if(initial===speechExample)ws.scrollCenter();
    else ws.scroll(0,0);
  }
  function read() {
    const tops = ws.getTopBlocks(false);
    if (tops.length !== 1 || tops[0].type !== 'badge_start') throw new Error('떨어진 블록을 시작 블록 아래에 연결해 주세요.');
    function readChain(first) {
      const result = [];
      for (let block = first; block; block = block.getNextBlock()) {
        const type = block.type.slice('badge_'.length);
        const node = { type, id: block.id };
        if (type === 'emotion') node.value = block.getFieldValue('MOOD');
        if (type === 'say') node.text = spokenText(block.getFieldValue('TEXT'));
        if (type === 'recording') {
          const clip = recordings.get(block.getFieldValue('CLIP'));
          if (!clip) throw new Error('‘내 목소리 녹음’을 열고 녹음한 뒤 블록에 넣어 주세요.');
          node.audio = clip.audio; node.text = clip.caption;
        }
        if (type === 'wait') node.seconds = Number(block.getFieldValue('SECONDS'));
        if (type === 'repeat') {
          node.count = Number(block.getFieldValue('COUNT'));
          node.blocks = readChain(block.getInputTargetBlock('DO'));
        }
        result.push(node);
      }
      return result;
    }
    const blocks = readChain(tops[0].getNextBlock());
    if (!blocks.length) throw new Error('시작 블록 아래에 실행할 블록을 연결해 주세요.');
    return blocks;
  }
  reset();
  ws.addChangeListener((event) => {
    if (!event.isUiEvent && event.type !== B.Events.FINISHED_LOADING) onEdit();
  });
  const resize = () => B.svgResize(ws);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(element);
  else window.addEventListener('resize', resize);
  function addRecording({ audio, caption }) {
    const pending = ws.getBlocksByType('badge_recording', true).filter((block) => block.getFieldValue('CLIP') === 'pending');
    let block = pending.find((candidate) => candidate.getRootBlock().type === 'badge_start') ||
      pending.find((candidate) => candidate.getRootBlock() === candidate);
    if (!block && ws.remainingCapacity() < 1) throw new Error('블록 칸이 가득 찼어요. 블록 하나를 지우고 다시 넣어 주세요.');
    const number = recordings.size + 1, id = 'clip-' + number;
    const label = '녹음 ' + number;
    const text = caption ? spokenText(caption) : '';
    const short = Array.from(text).slice(0, 8).join('');
    recordings.set(id, { label: short ? label + ' · ' + short : label, caption:text, audio });
    if (!block) { block = ws.newBlock('badge_recording'); block.initSvg(); }
    const field = block.getField('CLIP');
    field.getOptions(false); field.setValue(id);
    if (!block.getPreviousBlock()) {
      let last = ws.getBlocksByType('badge_start', false)[0];
      while (last.getNextBlock()) last = last.getNextBlock();
      last.nextConnection.connect(block.previousConnection);
    }
    block.render(); ws.centerOnBlock(block.id, true);
    return label;
  }
  return { read, reset, resize, addRecording, highlight: (id) => ws.highlightBlock(id) };
}
