const fs = require('fs');

/**
 * Identifies a file by its first bytes ("magic numbers") instead of trusting the
 * client-supplied MIME type or extension. Returns one of the MIME types below, or
 * null when the content is not a recognised JPEG / PNG / WEBP / MP4 / MOV file
 * (so renamed executables, scripts, HTML and truncated files are all rejected).
 */
function detectMime(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(16);
    const read = fs.readSync(fd, buf, 0, 16, 0);
    if (read < 12) return null;

    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
    if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return 'image/webp';

    // ISO base media (MP4 / MOV): bytes 4-8 name the first "atom".
    const atom = buf.slice(4, 8).toString('ascii');
    if (atom === 'ftyp') {
      const brand = buf.slice(8, 12).toString('ascii');
      return brand === 'qt  ' ? 'video/quicktime' : 'video/mp4';
    }
    if (['moov', 'mdat', 'wide', 'free', 'skip'].includes(atom)) return 'video/quicktime';
    return null;
  } catch (err) {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

module.exports = { detectMime };
