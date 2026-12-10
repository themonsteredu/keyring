// These short names fit the badge's FAT gallery. A spare name lets a badge
// that rejects an existing name commit the replacement before retiring it.
export const artworkNames = Array.from({ length:99 }, (_, i) => 'MOAKIT' + (i ? i + 1 : '') + '.AVI');

export function isLegacyArtworkName(name) {
  return /^M[0-9A-F]{7}\.AVI$/i.test(name);
}

// The earlier studio used random names. Recognize its AVI layout as well as
// its filename before removing a file from a user-selected USB directory.
export function isStudioVideo(bytes, fileSize) {
  if (bytes.length < 5746) return false;
  const header = new TextDecoder('latin1').decode(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return header.startsWith('RIFF') && view.getUint32(4, true) + 8 === fileSize &&
    header.startsWith('AVI LIST', 8) && header.startsWith('hdrlavih', 20) &&
    header.startsWith('vidsMJPG', 108) && header.includes('AviBuilder\0') &&
    header.startsWith('movi', 5742);
}
