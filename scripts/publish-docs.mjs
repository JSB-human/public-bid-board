// 첨부 보관본: docs.mjs 가 읽어 둔 공고문·제안요청서 글자(cache/text)를 사이트에 싣는다.
// 나라장터 파일 서버가 막혀도 뷰어가 이 글자로 문서를 보여 준다.
//
//   node scripts/publish-docs.mjs   → site/docs/<공고번호>.json
//
// 원본 파일(평균 3~4MB, 공고 수백 건이면 1GB 이상)은 GitHub Pages 용량을 넘어 싣지 않는다.
// site/docs 는 저장소에 넣지 않고(.gitignore) 배포할 때마다 만든다.
import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEXT_DIR = path.join(ROOT, 'cache', 'text');
const OUT = path.join(ROOT, 'site', 'docs');
const BIDS = path.join(ROOT, 'site', 'data', 'bids.json');

// "<<<RFP:이름>>>" 표시로 파일별로 나눈다.
export function splitParts(text) {
  const parts = [];
  const re = /<<<(RFP|NOTICE):(.*?)>>>\n?/g;
  let m, last = null;
  while ((m = re.exec(text))) {
    if (last) last.text = text.slice(last.start, m.index).trim();
    last = { kind: m[1] === 'RFP' ? 'rfp' : 'notice', name: m[2], start: re.lastIndex };
    parts.push(last);
  }
  if (last) last.text = text.slice(last.start).trim();
  return parts.map(({ kind, name, text: t }) => ({ kind, name, text: t })).filter((p) => p.text);
}

async function main() {
  const ids = new Set(JSON.parse(await readFile(BIDS, 'utf8')).items.map((x) => x.id));
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });
  let n = 0, bytes = 0;
  for (const f of await readdir(TEXT_DIR).catch(() => [])) {
    const id = f.replace(/\.txt$/, '');
    if (!ids.has(id)) continue;
    let raw;
    try { raw = JSON.parse(await readFile(path.join(TEXT_DIR, f), 'utf8')); } catch { continue; }
    const parts = splitParts(raw.text || '');
    if (!parts.length) continue;
    const json = JSON.stringify({ id, parts });
    await writeFile(path.join(OUT, id + '.json'), json);
    n++; bytes += Buffer.byteLength(json);
  }
  console.log(`첨부 보관본: ${n}건, ${(bytes / 1048576).toFixed(1)}MB`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
