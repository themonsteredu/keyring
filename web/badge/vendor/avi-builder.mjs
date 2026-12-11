// MIT-licensed AuraCast MJPG writer. See AVI-LICENSE.txt.
const FOURCC = (s)=>{
    const a = new Uint8Array(4);
    for(let i = 0; i < 4; i++)a[i] = s.charCodeAt(i) & 0xff;
    return a;
};
const u32le = (v)=>{
    const a = new Uint8Array(4);
    a[0] = v & 0xff;
    a[1] = v >> 8 & 0xff;
    a[2] = v >> 16 & 0xff;
    a[3] = v >> 24 & 0xff;
    return a;
};
const u16le = (v)=>{
    const a = new Uint8Array(2);
    a[0] = v & 0xff;
    a[1] = v >> 8 & 0xff;
    return a;
};
function concat(...parts) {
    const total = parts.reduce((s, p)=>s + p.length, 0);
    const out = new Uint8Array(total);
    let off = 0;
    for (const p of parts){
        out.set(p, off);
        off += p.length;
    }
    return out;
}
export function sanitizeJpegForBadge(jpeg) {
    if (jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return jpeg;
    const out = [
        jpeg.subarray(0, 2)
    ];
    let i = 2;
    let stripped = false;
    while(i < jpeg.length - 1){
        while(i < jpeg.length && jpeg[i] === 0xff && jpeg[i + 1] === 0xff)i++;
        if (jpeg[i] !== 0xff) break;
        const marker = jpeg[i + 1];
        if (marker === 0xd8 || marker === 0xd9) {
            out.push(jpeg.subarray(i));
            break;
        }
        if (marker === 0xda) {
            out.push(jpeg.subarray(i));
            break;
        }
        if (i + 4 > jpeg.length) break;
        const segLen = jpeg[i + 2] << 8 | jpeg[i + 3];
        const segEnd = i + 2 + segLen;
        if (segEnd > jpeg.length) break;
        const isApp = marker >= 0xe1 && marker <= 0xef;
        if (isApp) {
            stripped = true;
            i = segEnd;
            continue;
        }
        out.push(jpeg.subarray(i, segEnd));
        i = segEnd;
    }
    if (!stripped) return jpeg;
    const total = out.reduce((s, p)=>s + p.length, 0);
    const merged = new Uint8Array(total);
    let off = 0;
    for (const p of out){
        merged.set(p, off);
        off += p.length;
    }
    return merged;
}
function padEven(data) {
    if (data.length & 1) return concat(data, new Uint8Array(1));
    return data;
}
function makeChunk(id, data) {
    return concat(FOURCC(id), u32le(data.length), padEven(data));
}
function makeList(type, ...children) {
    const inner = concat(FOURCC(type), ...children);
    return concat(FOURCC('LIST'), u32le(inner.length), inner);
}
function pcmStream(sampleRate, samples, suggestedSize) {
    const align = 2; // mono, signed 16-bit little-endian PCM
    const header = concat(FOURCC('auds'), u32le(0), u32le(0), u16le(0), u16le(0),
        u32le(0), u32le(align), u32le(sampleRate * align), u32le(0), u32le(samples),
        u32le(suggestedSize), u32le(0xffffffff), u32le(align), new Uint8Array(8));
    const format = concat(u16le(1), u16le(1), u32le(sampleRate), u32le(sampleRate * align), u16le(align), u16le(16));
    return makeList('strl', makeChunk('strh', header), makeChunk('strf', format));
}
export function buildMjpgAvi(rawFrames, options = {}) {
    const width = options.width ?? 368;
    const height = options.height ?? 368;
    const fps = Math.max(1, Math.min(120, Math.round(options.fps ?? (rawFrames.length <= 6 ? 1 : 12))));
    if (rawFrames.length === 0) throw new Error('buildMjpgAvi: no frames provided');
    const frames = rawFrames.map(sanitizeJpegForBadge);
    const usecPerFrame = Math.round(1_000_000 / fps);
    const maxFrameSize = frames.reduce((m, f)=>Math.max(m, f.length), 0);
    const totalFrames = frames.length;
    const audio = options.audio;
    const sampleRate = options.sampleRate;
    if (audio && (!(audio instanceof Int16Array) || !Number.isInteger(sampleRate) || sampleRate <= 0 ||
        audio.length !== Math.round(totalFrames * sampleRate / fps))) throw new Error('영상과 목소리의 길이를 맞추지 못했어요.');
    const bytesPerSecond = audio ? maxFrameSize * fps + sampleRate * 2 : 25000;
    const avihData = concat(u32le(usecPerFrame), u32le(bytesPerSecond), u32le(0), u32le(0x0910), u32le(totalFrames), u32le(0), u32le(audio ? 2 : 1), u32le(0x00100000), u32le(width), u32le(height), new Uint8Array(16));
    const avih = makeChunk('avih', avihData);
    const strhData = concat(FOURCC('vids'), FOURCC('MJPG'), u32le(0), u16le(0), u16le(0), u32le(0), u32le(1), u32le(fps), u32le(0), u32le(totalFrames), u32le(maxFrameSize), u32le(0xffffffff), u32le(0), u16le(0), u16le(0), u16le(width), u16le(height));
    const strh = makeChunk('strh', strhData);
    const imgSize = width * height * 3;
    const strfData = concat(u32le(40), u32le(width), u32le(height), u16le(1), u16le(24), FOURCC('MJPG'), u32le(imgSize), u32le(0), u32le(0), u32le(0), u32le(0));
    const strf = makeChunk('strf', strfData);
    const junkSuper = new Uint8Array(4120);
    junkSuper[0] = 0x04;
    const dc = FOURCC('00dc');
    junkSuper.set(dc, 8);
    const junkSuperChunk = makeChunk('JUNK', junkSuper);
    const strl = makeList('strl', strh, strf, junkSuperChunk);
    const vprpData = concat(u32le(0), u32le(0), u32le(fps), u32le(width), u32le(height), u32le(1 | 1 << 16), u32le(width), u32le(height), u32le(1), u32le(width), u32le(height), u32le(width), u32le(height), u32le(0), u32le(0), u32le(0), u32le(0));
    const vprp = makeChunk('vprp', vprpData);
    const junkPad = makeChunk('JUNK', new Uint8Array(260));
    const streams = [strl];
    if (audio) streams.push(pcmStream(sampleRate, audio.length, Math.ceil(sampleRate / fps) * 2));
    const hdrl = makeList('hdrl', avih, ...streams, vprp, junkPad);
    const isftStr = 'AviBuilder\0';
    const isftBytes = new Uint8Array(isftStr.length);
    for(let i = 0; i < isftStr.length; i++)isftBytes[i] = isftStr.charCodeAt(i);
    const isft = makeChunk('ISFT', isftBytes);
    const info = options.comment
        ? makeList('INFO', isft, makeChunk('ICMT', new TextEncoder().encode(options.comment + '\0')))
        : makeList('INFO', isft);
    const headerSoFar = 12 + hdrl.length + info.length + 8;
    const targetMoviOffset = 5742;
    const junkPadSize = Math.max(0, targetMoviOffset - headerSoFar - 8);
    const junkAlign = makeChunk('JUNK', new Uint8Array(junkPadSize));
    const moviChildren = [];
    const idx1Entries = [];
    let moviDataOffset = 4;
    function addPacket(id, data) {
        const chunk = makeChunk(id, data);
        moviChildren.push(chunk);
        idx1Entries.push(concat(FOURCC(id), u32le(0x10), u32le(moviDataOffset), u32le(data.length)));
        moviDataOffset += chunk.length;
    }
    frames.forEach((frame, index) => {
        addPacket('00dc', frame);
        if (audio) {
            const start = Math.round(index * sampleRate / fps);
            const end = Math.round((index + 1) * sampleRate / fps);
            const packet = new Uint8Array((end - start) * 2);
            const view = new DataView(packet.buffer);
            for (let i = start; i < end; i++) view.setInt16((i - start) * 2, audio[i], true);
            addPacket('01wb', packet);
        }
    });
    const movi = makeList('movi', ...moviChildren);
    const idx1 = makeChunk('idx1', concat(...idx1Entries));
    const riffContent = concat(FOURCC('AVI '), hdrl, info, junkAlign, movi, idx1);
    return concat(FOURCC('RIFF'), u32le(riffContent.length), riffContent);
}
