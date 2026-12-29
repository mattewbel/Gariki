const test = require('node:test');
const assert = require('node:assert/strict');
const { speakable, sentences, isEcho, unrepeated } = require('../src/main/spoken');

test('signs, paths, codes and emoji never reach the free voice', () => {
  for (const [said, spoken] of [
    ['`home.css`의 **padding**을 12px로 줄일게요 🙂', 'home CSS의 padding을 십이 픽셀로 줄일게요.'],
    ['버튼 색을 #2f7bff로 할게요', '버튼 색을 색상 코드로 할게요.'], ['src/ui/home.js 42번째 줄이에요.', 'home JS 마흔두 번째 줄이에요.'],
    ['[문서](https://a.b/c) 말고 https://example.com/docs?x=1 페이지요.', '문서 말고 example.com 페이지요.'],
    ['A → B 순서로 바꿀게요 (약 30% 정도).', 'A, B 순서로 바꿀게요, 약 삼십 퍼센트 정도.'], ['- 첫째\n- 둘째\n', '첫째. 둘째.'], ['좋아요!! 정말요?!', '좋아요! 정말요?'],
    ['👍', ''], ['```js\nx()\n```', ''], ['...', ''],
  ]) assert.equal(speakable(said, 'ko'), spoken);
  assert.equal(speakable('Padding of `home.css`: 12px (30%)', 'en'), 'Padding of home CSS: 12 pixels, 30 percent.');
});
test('Korean numbers are said the way people say them', () => {
  for (const [a, b] of [['1번이요, 2번이요?', '일번이요, 이번이요?'], ['3개 중 2번째', '세 개 중 두 번째.'], ['1.5배, 버전 0.9.0', '일 점 오배, 버전 영 점 구 점 영.'], ['10시 30분에 1,200원', '열 시 삼십분에 천이백원.'], ['20명, 2단계, 12345', '스무 명, 이 단계, 만이천삼백사십오.'], ['6~12초', '육에서 십이초.']]) assert.equal(speakable(a, 'ko'), b);
});
test('sentences come one by one, short ones with their neighbour', () => {
  assert.deepEqual(sentences('네, 알겠어요. 크기는 1.5배로 할게요. 맞나요?'), ['네, 알겠어요.', '크기는 1.5배로 할게요. 맞나요?']);
  assert.deepEqual(sentences('こんにちは。画面を見ましょう。'), ['こんにちは。 画面を見ましょう。']);
  assert.deepEqual(sentences(''), []);
});
test('our own voice in the microphone is told from the user', () => {
  const said = '저장 버튼을 파란색으로 바꿀까요, 아니면 초록색으로 할까요?';
  assert.ok(isEcho('파란색으로 바꿀까요', 0.4, said)); assert.ok(isEcho('버튼 색을 파악합니다', 0.4, '저장 버튼 색을 파란색으로 바꿀까요?')); assert.ok(isEcho('하영', 0.1, said)); assert.ok(isEcho('', 0.1, said));
  assert.ok(!isEcho('파란색으로', 0.9, said), 'they went on after we stopped'); assert.ok(!isEcho('아니 그거 말고', 0.4, said)); assert.ok(!isEcho('네', 0.4, said));
});
test('a sentence that speech recognition started over is taken once', () => {
  for (const [a, b] of [['저장 버튼 색을 바꿀게요. 저장 버튼', '저장 버튼 색을 바꿀게요.'], ['Deixo 30% menor. Deixo 30% menor.', 'Deixo 30% menor.'], ['네. 네 번째 버튼이요.', '네. 네 번째 버튼이요.'], ['La número 1, la número 2. La número 2.', 'La número 1, la número 2.'], ['Bold. And blue.', 'Bold. And blue.'], ['네', '네'],
    ['Now start the work. No!', 'Now start the work. No!'], ['No. Start the work. No.', 'No. Start the work. No.'], ['Start the work. Start the work?', 'Start the work. Start the work?'], ['바로 작업해. 바로', '바로 작업해. 바로'],
    ['Don’t allow it. Allow it!', 'Don’t allow it. Allow it!'], ['Do I allow it? Allow it!', 'Do I allow it? Allow it!'], ['허용. 허용.', '허용.'], ['No. No.', 'No.']]) assert.equal(unrepeated(a), b);
});
test('a sentence that was written over and over is taken once', () => {
  const { unrepeated } = require('../src/main/spoken'), s = '목록이 왼쪽에 있어요?';
  assert.equal(unrepeated(`${s} ${s} ${s} 목록이 왼`), s); assert.equal(unrepeated(`네. ${s} ${s} ${s}`), `네. ${s}`); assert.equal(unrepeated(`${s} ${s} ${s} 그리고 좋아요`), `${s} 그리고 좋아요`);
  for (const cut of ['목', '목록이']) assert.equal(unrepeated(`${s} ${s} ${s} ${cut}`), s);
  const t = '알림이 너무 빨리 사라져'; assert.equal(unrepeated(`${t} ${t} ${t} ${t}`), t); assert.equal(unrepeated(`${t} ${t} ${t} 알림`), t);
  assert.equal(unrepeated('정말? 정말?'), '정말? 정말?'); assert.equal(unrepeated('Now start work. Now start work. Now start work. No'), 'Now start work. No');
});
test('a voice that goes up at the end makes a finished sentence a question', () => {
  const { rise, asked } = require('../src/main/spoken');
  const voice = (from, to) => { let p = 0; return Float32Array.from({ length: 22400 }, (_, i) => { const t = i / 16000; if (t > 1) return 0; p += 2 * Math.PI * (t < 0.8 ? from : from + (to - from) * (t - 0.8) / 0.2) / 16000; return 0.2 * Math.sin(p) + 0.1 * Math.sin(2 * p); }); };
  const up = voice(120, 200), flat = voice(120, 118);
  assert.ok(rise(up) > 5); assert.ok(rise(flat) < 1); assert.equal(rise(new Float32Array(100)), 0); assert.equal(rise(new Float32Array(16000)), 0);
  assert.equal(asked('바꿔도 될 것 같아.', up), '바꿔도 될 것 같아?'); assert.equal(asked('바꿔도 될 것 같아.', flat), '바꿔도 될 것 같아.'); assert.equal(asked('바로 해.', up), '바로 해?'); assert.equal(asked('始めますか。', up), '始めますか?'); assert.equal(asked('はい。', up), 'はい。');
  for (const t of ['응.', '이거 접기 버튼을', '사실 뭐 이제는...', '정말 그래?']) assert.equal(asked(t, up), t);
});
