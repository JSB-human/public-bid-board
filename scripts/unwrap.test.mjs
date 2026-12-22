import test from 'node:test';
import assert from 'node:assert/strict';
import { unwrap } from '../site/hwp.js';

// 압축하지 않는(stored) 작은 ZIP
function zip(files) {
  const enc = new TextEncoder(), locals = [], centrals = [];
  let off = 0;
  for (const [name, data] of files) {
    const n = enc.encode(name), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(0x800, 6); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(0x800, 8); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    locals.push(h, n, data); centrals.push(c, n); off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, e]));
}
const hwp = Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(8)]);
const pdf = Buffer.from('%PDF-1.4 xx');

test('ZIP 으로 싸인 .hwp 는 안의 문서를 꺼낸다', async () => {
  const r = await unwrap(zip([['제안요청서.hwp', hwp]]), 'hwp');
  assert.equal(r.ext, 'hwp');
  assert.equal(Buffer.compare(Buffer.from(r.data), hwp), 0);
});
test('이름과 달라도 속을 보고 형식을 정한다', async () => {
  assert.equal((await unwrap(new Uint8Array(pdf), 'hwp')).ext, 'pdf');
  assert.equal((await unwrap(zip([['mimetype', pdf], ['Contents/section0.xml', pdf]]), 'hwp')).ext, 'hwpx');
  assert.equal((await unwrap(zip([['a.hwp', hwp], ['b.pdf', pdf]]), 'hwp')).ext, 'zip');
});
