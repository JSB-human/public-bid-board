// 제안요청서 본문에서 기술 태그를 찾는다. [이름, 찾을 말, 둘레에 이 말이 있으면 버림]
// 보안 위반 처벌표('비공개 항공사진 유출')와 기술적용계획표('개발프레임워크 : 전자정부 표준프레임워크')는
// 거의 모든 제안요청서에 붙는 서식이라 그 안의 말은 세지 않는다.
const TECH_RULES = [
  ['전자정부프레임워크', /전자정부\s*(?:표준)?\s*프레임워크|eGovFrame/i, /개발\s*프레임워크\s*[:：]|m\.egovframe|모바일\s*표준|프레임워크\s*포털/],
  ['Java/Spring', /\b(?:Java|Spring\s*Boot|Spring\s*Framework|JSP|JPA)\b/i, /C\+\+[^.]{0,8}Java|동적\s*표현|시큐어\s*코딩|업로드|파일\s*제한|(?:asp|exe|php)\s*,|,\s*(?:asp|exe|php)\b|Objective|Servlet\s*2/i],
  ['Python', /\bPython\b|파이썬|\bFastAPI\b|\bDjango\b|\bPyTorch\b/i],
  ['React', /\bReact(?:\.js|JS)?\b|\bNext\.js\b/i],
  ['Vue', /\bVue(?:\.js|JS)?\b|\bNuxt\b/i],
  ['TypeScript', /\bTypeScript\b/i],
  ['PostgreSQL', /\bPostgreSQL\b|\bPostgres\b/i],
  ['PostGIS', /\bPostGIS\b/i],
  ['Oracle', /\bOracle\b|오라클/i, /자격증/],
  ['MySQL/MariaDB', /\b(?:MySQL|MariaDB)\b/i],
  ['Docker/K8s', /\b(?:Docker|Kubernetes|K8s)\b|컨테이너\s*기반|쿠버네티스/i],
  ['클라우드', /\b(?:AWS|NCP|KT\s*Cloud|Azure|GCP)\b|클라우드\s*(?:네이티브|전환|구축|이관)/i, /전환할\s*경우|전환에\s*따른|기상|강우|관측|예보/],
  ['LLM/생성형AI', /\b(?:LLM|sLLM|GPT|vLLM|LangChain)\b|생성형\s*AI|초거대\s*AI|거대언어모델/i, /유출|보안|금지|제한|비인가|승인|입력|업로드|가이드|챗\s*GPT/],
  ['RAG', /\bRAG\b|검색\s*증강\s*생성|벡터\s*(?:DB|데이터베이스)/i, /오염|은닉|권한별|권한을/],
  ['GIS/QGIS', /\b(?:QGIS|ArcGIS|GeoServer|OpenLayers|Leaflet)\b|공간정보\s*(?:엔진|DB)/i],
  ['3D/디지털트윈', /\b(?:Cesium|Three\.js|Unreal|Unity|WebGL|3D\s*Tiles)\b|디지털\s*트윈/i],
  ['드론/LiDAR', /\bLiDAR\b|라이다|\bMMS\s*(?:측량|장비|차량|촬영|데이터)|모바일\s*맵핑|드론\s*(?:촬영|영상)|항공\s*사진/i, /비공개|비검색|유출|누출/],
];

export function techTags(flat) {
  const out = [];
  for (const [label, re, skip] of TECH_RULES) {
    const all = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    for (const m of flat.matchAll(all)) {
      if (skip && skip.test(flat.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30))) continue;
      out.push(label);
      break;
    }
    if (out.length >= 10) break;
  }
  return out;
}
