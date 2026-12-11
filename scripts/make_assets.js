// 시연용 샘플 그림, 마패 배지, 앱 아이콘을 만든다 (개발용, 한 번 실행하면 됨)
//   node scripts/make_assets.js
// js/art.js 의 도형을 그대로 써서 만들기 때문에 모두 '직접 그린 그림'이다. (저작권 문제 없음)
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
globalThis.GO = {};
const art = require(path.join(root, 'js', 'art.js'));
const treasures = JSON.parse(fs.readFileSync(path.join(root, 'data', 'treasures.json'), 'utf8'));
const regions = JSON.parse(fs.readFileSync(path.join(root, 'data', 'regions.json'), 'utf8'));

fs.mkdirSync(path.join(root, 'samples'), { recursive: true });
fs.mkdirSync(path.join(root, 'assets', 'badges'), { recursive: true });

// 1) 샘플 그림: 사진 인증 대상 국보마다 1장 + 흐릿한 사진 2장 + 국보 아님 3장
const index = [];
const put = (file, svg, meta) => { fs.writeFileSync(path.join(root, 'samples', file), svg); index.push(Object.assign({ file }, meta)); };
treasures.filter(t => t.photoVerify).forEach(t => {
  put(t.id + '.svg', art.sampleScene(t, 'good'), { label: t.name, truth: t.id, quality: 'good' });
});
['kr-nt-0285', 'kr-nt-0020'].forEach(id => {
  const t = treasures.find(x => x.id === id);
  put(id + '-blur.svg', art.sampleScene(t, 'blur'), { label: t.name + ' (멀리·흐릿)', truth: id, quality: 'blur' });
});
[['building', '평범한 건물'], ['field', '들판 풍경'], ['street', '거리 사진']].forEach(([k, label]) => {
  put('none-' + k + '.svg', art.sampleScene({ name: label, category: '' }, 'none', k), { label: label + ' (국보 아님)', truth: null, quality: 'good' });
});
fs.writeFileSync(path.join(root, 'samples', 'index.json'), JSON.stringify(index, null, 2));

// 2) 마패 배지
regions.forEach(r => {
  const b = r.badge;
  const file = b.image.replace(/^assets\//, '');
  const locked = r.status !== 'open';
  const label = b.name.replace(' 마패', '');
  fs.writeFileSync(path.join(root, 'assets', file), art.mapae(b.horses, b.color, label, locked));
});

// 3) 앱 아이콘
fs.writeFileSync(path.join(root, 'assets', 'icon.svg'),
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#FAF6EE"/>' +
  '<circle cx="32" cy="32" r="25" fill="#fff" stroke="#2B2B2B" stroke-width="3"/><circle cx="32" cy="32" r="18" fill="none" stroke="#1F6FB2" stroke-width="2"/>' +
  '<rect x="17" y="17" width="30" height="30" rx="5" fill="#D2382F" transform="rotate(-6 32 32)"/>' +
  '<text x="32" y="43" font-size="26" text-anchor="middle" fill="#fff" font-family="serif" font-weight="700" transform="rotate(-6 32 32)">寶</text></svg>');

console.log('샘플', index.length, '장, 배지', regions.length, '개 생성 완료');
