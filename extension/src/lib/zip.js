// 最小的 zip 打包（只"存储"不压缩——课件大多是 PDF / PPT，本来就压过了，再压也小不了多少）。
// 文件名用 UTF-8（中文名没问题）。不支持超过 4GB 的包。
const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** 同名文件自动加 (2)、(3)…；路径里不允许 .. 和开头的 / */
export function uniquePaths(paths) {
  const seen = new Map();
  return paths.map((raw) => {
    const p = String(raw).replace(/\\/g, '/').split('/').filter((s) => s && s !== '.' && s !== '..').join('/') || 'file';
    const key = p.toLowerCase();
    const n = (seen.get(key) || 0) + 1;
    seen.set(key, n);
    if (n === 1) return p;
    const dot = p.lastIndexOf('.');
    const slash = p.lastIndexOf('/');
    return dot > slash + 0 && dot > 0 ? `${p.slice(0, dot)} (${n})${p.slice(dot)}` : `${p} (${n})`;
  });
}

/**
 * files: [{ path, bytes: Uint8Array }] → 一组可以直接交给 new Blob(parts) 的片段（不把整个包再拷一遍，省内存）
 */
export function zipParts(files, now = new Date()) {
  const enc = new TextEncoder();
  const time = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xffff;
  const date = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;
  const paths = uniquePaths(files.map((f) => f.path));
  const parts = [];
  const central = [];
  let offset = 0;
  files.forEach((f, i) => {
    const name = enc.encode(paths[i]);
    const crc = crc32(f.bytes);
    const size = f.bytes.length;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true); local.setUint16(8, 0, true);
    local.setUint16(10, time, true); local.setUint16(12, date, true); local.setUint32(14, crc, true); local.setUint32(18, size, true); local.setUint32(22, size, true);
    local.setUint16(26, name.length, true); local.setUint16(28, 0, true);
    parts.push(new Uint8Array(local.buffer), name, f.bytes);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true); cd.setUint16(10, 0, true);
    cd.setUint16(12, time, true); cd.setUint16(14, date, true); cd.setUint32(16, crc, true); cd.setUint32(20, size, true); cd.setUint32(24, size, true);
    cd.setUint16(28, name.length, true); cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), name);
    offset += 30 + name.length + size;
  });
  const cdSize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  return [...parts, ...central, new Uint8Array(end.buffer)];
}

// 找出"课程助手自己下载到 下载/Brightspace/课程名/ 里"的文件（chrome.downloads.search 的结果里挑）
export function ownDownloads(all, folder, extId) {
  const want = String(folder || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!want.startsWith('brightspace/') || want.length < 14 || want.split('/').length !== 2 || want.includes('..')) return [];
  return (all || []).filter((d) => d && d.byExtensionId === extId && d.exists !== false && d.state === 'complete'
    && String(d.filename || '').replace(/\\/g, '/').toLowerCase().includes(`/${want}/`));
}
