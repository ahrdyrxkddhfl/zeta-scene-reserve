// 규칙 테스트. 실행: node --test
const test = require("node:test");
const assert = require("node:assert");
const SR = require("../src/schedule.js");

const fixed = (v) => () => v; // 난수를 고정한다. 0이면 범위의 가장 작은 값.

test("빠르게(10턴): 1~8턴 유도, 9턴 직전 문장, 10~14턴 장면 구간, 그 뒤는 없음", () => {
  const s = SR.newRoomState();
  SR.reserve(s, "이헌이 반지를 꺼낸다.", "fast", fixed(0));
  const kinds = [];
  for (let i = 0; i < 15; i++) kinds.push(SR.planTurn(s, fixed(0))?.kind || "-");
  assert.deepStrictEqual(kinds, [...Array(8).fill("nudge"), "pre", "scene", ...Array(4).fill("sceneAgain"), "-"]);
  assert.strictEqual(s.active, null);
  assert.strictEqual(s.seen[0].scene, "이헌이 반지를 꺼낸다");
});

test("장면 문장과 직전 문장은 실험한 모양 그대로", () => {
  const s = SR.newRoomState();
  SR.reserve(s, "이헌이 반지를 꺼낸다", "fast", fixed(0));
  const lines = [];
  for (let i = 0; i < 11; i++) lines.push(SR.planTurn(s, fixed(0))?.line);
  const nudge = (how) => `*상대 인물의 말과 행동이 방금 나눈 대화에 이어서 "이헌이 반지를 꺼낸다" ${how}. 이야기는 지금 이 자리에 머문다.*`;
  // 유도 8턴을 3, 3, 2턴으로 나눠 갈수록 세게 민다.
  assert.deepStrictEqual(lines.slice(0, 8), [
    ...Array(3).fill(nudge("쪽으로 조금 움직인다")),
    ...Array(3).fill(nudge("쪽으로 눈에 띄게 움직인다")),
    ...Array(2).fill(nudge("바로 앞까지 다가간다")),
  ]);
  assert.strictEqual(lines[8], '*"이헌이 반지를 꺼낸다" 장면이 지금 막 시작된다.*');
  assert.strictEqual(lines[9], "(OOC: 이번 답에서 이헌이 반지를 꺼낸다는 장면이 나오게 써줘.)");
  assert.strictEqual(lines[10], "(OOC: 이헌이 반지를 꺼낸다는 장면이 아직 안 나왔으면 이번 답에서 나오게 써줘.)");
});

test("진행 중은 하나만, 장면 구간이 끝나면 대기 첫 항목이 올라온다", () => {
  const s = SR.newRoomState();
  SR.reserve(s, "A가 웃는다", "fast", fixed(0));
  SR.reserve(s, "B가 운다", "normal", fixed(0));
  assert.strictEqual(s.queue.length, 1);
  for (let i = 0; i < 14; i++) SR.planTurn(s, fixed(0)); // 10턴 장면 + 장면 구간 4턴
  assert.strictEqual(s.active, null);
  SR.planTurn(s, fixed(0));
  assert.strictEqual(s.active.scene, "B가 운다");
  assert.strictEqual(s.active.turn, 1); // 구간이 끝난 다음 턴에 올라와 1턴부터 센다
});

test("취소하면 대기가 올라오고, 한 번 더는 다음 턴에 장면을 다시 붙인다", () => {
  const s = SR.newRoomState();
  const a = SR.reserve(s, "A가 웃는다", "fast", fixed(0));
  SR.reserve(s, "B가 운다", "fast", fixed(0));
  SR.cancel(s, a.id, fixed(0));
  assert.strictEqual(s.active.scene, "B가 운다");
  for (let i = 0; i < 10; i++) SR.planTurn(s, fixed(0));
  SR.retry(s, s.seen[0].id);
  assert.strictEqual(SR.planTurn(s, fixed(0)).line, "(OOC: 이번 답에서 B가 운다는 장면이 나오게 써줘.)");
});

test("퇴장: 첫 턴 떠나는 문장, 그 뒤 3턴마다 떠나 있다는 문장", () => {
  const s = SR.newRoomState();
  SR.exitAdd(s, "세라", "세라가 유배를 떠난다");
  const lines = [];
  for (let i = 0; i < 7; i++) lines.push(SR.planTurn(s, fixed(0))?.line || "-");
  assert.deepStrictEqual(lines, [
    "*세라가 유배를 떠난다.*", "-", "-",
    "*세라는 떠난 뒤 다른 곳에서 지내고 있다.*", "-", "-",
    "*세라는 떠난 뒤 다른 곳에서 지내고 있다.*",
  ]);
});

test("예약 문장과 퇴장이 겹치면 예약이 먼저, 떠나는 문장은 장면이 끝난 다음 턴", () => {
  const s = SR.newRoomState();
  SR.reserve(s, "A가 웃는다", "fast", fixed(0));
  for (let i = 0; i < 8; i++) SR.planTurn(s, fixed(0)); // 1~8턴: 유도
  SR.exitAdd(s, "민혁", "");
  assert.strictEqual(SR.planTurn(s, fixed(0)).kind, "pre"); // 9턴
  assert.strictEqual(SR.planTurn(s, fixed(0)).kind, "scene"); // 10턴
  for (let i = 0; i < 4; i++) assert.strictEqual(SR.planTurn(s, fixed(0)).kind, "sceneAgain"); // 11~14턴: 장면 구간
  assert.strictEqual(SR.planTurn(s, fixed(0)).line, "*민혁이 자리를 떠난다.*"); // 15턴
});

test("조사: 받침에 따라 은/는, 로/으로", () => {
  assert.strictEqual(SR.hasBatchim("민혁"), true);
  assert.strictEqual(SR.hasBatchim("세라"), false);
  assert.strictEqual(SR.particleRo("손을 잡는다"), "로");
  assert.strictEqual(SR.particleRo("돌아온 밤"), "으로");
  assert.strictEqual(SR.particleRo("함께 걷는 길"), "로");
});

test("장면 구간 중에 취소하면 바로 멈춘다", () => {
  const s = SR.newRoomState();
  const item = SR.reserve(s, "A가 웃는다", "fast", fixed(0));
  while (SR.planTurn(s, fixed(0))?.kind !== "scene");
  assert.strictEqual(SR.planTurn(s, fixed(0)).kind, "sceneAgain");
  SR.cancel(s, item.id);
  assert.strictEqual(SR.planTurn(s, fixed(0)), null);
});

test("장면 문장 끝에 '는 장면'을 붙인다", () => {
  assert.strictEqual(SR.wishOf("주원이 무릎 꿇고 운다"), "주원이 무릎 꿇고 운다는 장면");
  assert.strictEqual(SR.wishOf("첫 키스"), "첫 키스 장면");
  assert.strictEqual(SR.wishOf("고백하는 장면"), "고백하는 장면");
});

test("유도 단계: 유도 기간을 셋으로 나눈다", () => {
  const phases = (total) => Array.from({ length: total }, (_, i) => SR.nudgePhase(i + 1, total));
  assert.deepStrictEqual(phases(8), [1, 1, 1, 2, 2, 2, 3, 3]);
  assert.deepStrictEqual(phases(1), [1]);
  assert.deepStrictEqual(phases(3), [1, 2, 3]);
});

test("유저 문장에서 확장이 쓰는 기호를 뗀다", () => {
  assert.strictEqual(SR.cleanLine(' *이헌이 "반지"를 꺼낸다.* '), "이헌이 반지 를 꺼낸다");
});

test("속도를 바꾸면 바꾼 순간부터 새로 센다: 느리게 9번 뒤 빠르게(10~12)면 19~21번째", () => {
  for (const [rand, expected] of [[0, 19], [0.99, 21]]) {
    const s = SR.newRoomState();
    const a = SR.reserve(s, "윤 결이 용서를 빈다", "slow", fixed(0));
    for (let i = 0; i < 9; i++) SR.planTurn(s, fixed(0));
    SR.setTiming(s, a.id, "fast", fixed(rand));
    let count = 9;
    let kind = null;
    while (kind !== "scene" && count < 40) {
      kind = SR.planTurn(s, fixed(0))?.kind;
      count += 1;
    }
    assert.strictEqual(count, expected);
  }
});

test("이미 골라진 속도를 또 누르면 세던 수가 그대로다", () => {
  const s = SR.newRoomState();
  const a = SR.reserve(s, "A가 웃는다", "fast", fixed(0));
  for (let i = 0; i < 3; i++) SR.planTurn(s, fixed(0));
  SR.setTiming(s, a.id, "fast", fixed(0));
  assert.strictEqual(s.active.turn, 3);
});

test("대기 중인 장면은 속도만 바뀌고 아직 세지 않는다", () => {
  const s = SR.newRoomState();
  SR.reserve(s, "A가 웃는다", "fast", fixed(0));
  const b = SR.reserve(s, "B가 운다", "normal", fixed(0));
  SR.setTiming(s, b.id, "slow", fixed(0));
  assert.strictEqual(s.queue[0].timing, "slow");
  assert.strictEqual(s.active.scene, "A가 웃는다");
});

test("문장을 붙인 장면은 목록 맨 앞에 남고, 다음 장면이 나오면 바뀐다", () => {
  const s = SR.newRoomState();
  const scenes = () => SR.listItems(s).map((i) => i.scene);
  const playScene = () => { while (SR.planTurn(s, () => 0)?.kind !== "scene"); };
  SR.reserve(s, "데이트한다", "fast", () => 0);
  SR.reserve(s, "바다에 간다", "fast", () => 0);
  playScene();
  assert.deepStrictEqual(scenes(), ["데이트한다", "바다에 간다"]);
  playScene();
  assert.deepStrictEqual(scenes(), ["바다에 간다"]);
});

test("나온 장면을 다시 시도하면 다음 메시지에 붙고, 취소하면 목록에서 빠진다", () => {
  const s = SR.newRoomState();
  const item = SR.reserve(s, "데이트한다", "fast", () => 0);
  while (SR.planTurn(s, () => 0)?.kind !== "scene");
  for (let i = 0; i < 4; i++) SR.planTurn(s, () => 0); // 장면 구간을 다 보낸다
  SR.retry(s, item.id);
  assert.strictEqual(SR.planTurn(s, () => 0).kind, "scene");
  assert.strictEqual(SR.planTurn(s, () => 0).kind, "sceneAgain"); // 다시 시도하면 장면 구간도 다시 준다
  SR.retry(s, item.id);
  SR.cancel(s, item.id);
  assert.deepStrictEqual(SR.listItems(s), []);
  assert.strictEqual(SR.planTurn(s, () => 0), null); // 취소했으면 다시 시도도 없던 일
});

// ── ↑ 올리기 (12/21 DH가 정한 규칙) ──
const run = (s, n) => { for (let i = 0; i < n; i++) SR.planTurn(s, fixed(0)); };

test("올리기 1, 2: 기다리는 장면 첫째를 올리면 예약 장면과 자리를 바꾸고, 둘 다 1턴부터 센다", () => {
  const s = SR.newRoomState();
  const a = SR.reserve(s, "A가 웃는다", "fast", fixed(0));
  const b = SR.reserve(s, "B가 운다", "fast", fixed(0));
  run(s, 5);
  assert.strictEqual(SR.promote(s, b.id, fixed(0)), true);
  assert.strictEqual(s.active.id, b.id);
  assert.strictEqual(s.active.turn, 0);
  assert.deepStrictEqual(s.queue.map((x) => x.id), [a.id]);
  run(s, 3);
  SR.promote(s, a.id, fixed(0));
  assert.strictEqual(s.active.id, a.id);
  assert.strictEqual(s.active.turn, 0); // 내려가기 전에 5턴 셌어도 처음부터
  assert.strictEqual(SR.planTurn(s, fixed(0)).kind, "nudge");
});

test("올리기 3: 기다리는 장면끼리는 한 칸씩 올라간다", () => {
  const s = SR.newRoomState();
  const a = SR.reserve(s, "A가 웃는다", "fast", fixed(0));
  const b = SR.reserve(s, "B가 운다", "fast", fixed(0));
  const c = SR.reserve(s, "C가 간다", "fast", fixed(0));
  SR.promote(s, c.id, fixed(0));
  assert.strictEqual(s.active.id, a.id);
  assert.deepStrictEqual(s.queue.map((x) => x.id), [c.id, b.id]);
});

test("올리기 4: 예약 장면을 취소하면 기다리는 장면 첫째가 저절로 올라간다", () => {
  const s = SR.newRoomState();
  const a = SR.reserve(s, "A가 웃는다", "fast", fixed(0));
  const b = SR.reserve(s, "B가 운다", "fast", fixed(0));
  SR.cancel(s, a.id, fixed(0));
  assert.strictEqual(s.active.id, b.id);
});

test("올리기 5, 6: 장면 구간 중 새 예약은 기다리고, 올리면 방금 장면은 기다리는 장면으로 내려간다", () => {
  const s = SR.newRoomState();
  const a = SR.reserve(s, "A가 웃는다", "fast", fixed(0));
  while (SR.planTurn(s, fixed(0))?.kind !== "scene");
  const b = SR.reserve(s, "B가 운다", "fast", fixed(0));
  assert.strictEqual(s.active, null);
  assert.deepStrictEqual(s.queue.map((x) => x.id), [b.id]);
  assert.strictEqual(SR.planTurn(s, fixed(0)).kind, "sceneAgain"); // 방금 장면의 구간은 계속
  SR.promote(s, b.id, fixed(0));
  assert.strictEqual(s.active.id, b.id);
  assert.strictEqual(s.active.turn, 0);
  const list = SR.listItems(s);
  assert.deepStrictEqual(list.map((x) => x.scene), ["B가 운다", "A가 웃는다"]); // 방금 장면 A는 기다리는 장면으로
  assert.strictEqual(list[1].waiting, true);
  assert.strictEqual(SR.planTurn(s, fixed(0)).kind, "nudge"); // A의 남은 구간은 멈췄다
  SR.promote(s, list[1].id, fixed(0));
  assert.strictEqual(s.active.scene, "A가 웃는다");
  assert.strictEqual(s.active.turn, 0); // 다시 올리면 1턴부터
  assert.ok(a);
  SR.cancel(s, s.queue[0].id); // 내려간 장면도 취소로 지워진다
  assert.deepStrictEqual(SR.listItems(s).map((x) => x.scene), ["A가 웃는다"]);
});

test("올리기 7: 아무것도 없을 때 예약하면 바로 예약 장면이 된다", () => {
  const s = SR.newRoomState();
  const a = SR.reserve(s, "A가 웃는다", "fast", fixed(0));
  assert.strictEqual(s.active.id, a.id);
});

test("장면 구간이 끝나면 기다리던 장면이 저절로 올라간다", () => {
  const s = SR.newRoomState();
  SR.reserve(s, "A가 웃는다", "fast", fixed(0));
  while (SR.planTurn(s, fixed(0))?.kind !== "scene");
  const b = SR.reserve(s, "B가 운다", "fast", fixed(0));
  run(s, 4); // 구간 4턴
  assert.strictEqual(SR.planTurn(s, fixed(0)).kind, "nudge");
  assert.strictEqual(s.active.id, b.id);
});

test("목록은 기다리는 장면에 waiting 표시를 단다", () => {
  const s = SR.newRoomState();
  SR.reserve(s, "A가 웃는다", "fast", fixed(0));
  SR.reserve(s, "B가 운다", "fast", fixed(0));
  assert.deepStrictEqual(SR.listItems(s).map((x) => !!x.waiting), [false, true]);
});
