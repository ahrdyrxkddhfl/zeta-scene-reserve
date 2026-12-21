// 붙여 보내기에서 화면 없이 확인할 수 있는 부분. 실행: node --test
const test = require("node:test");
const assert = require("node:assert");
const ZETA = require("../src/zeta.js");

test("유저 글 다음 줄에 문장을 붙인다", () => {
  assert.strictEqual(ZETA.joinLine("안녕", "*손을 잡는다.*"), "안녕\n*손을 잡는다.*");
});

test("빈칸으로 보내면 문장만 보낸다", () => {
  assert.strictEqual(ZETA.joinLine("", "*손을 잡는다.*"), "*손을 잡는다.*");
  assert.strictEqual(ZETA.joinLine("  ", "*손을 잡는다.*"), "*손을 잡는다.*");
});

test("말풍선에서 붙인 문장만 떼고 유저 글을 남긴다", () => {
  const lines = ["(떡밥)", "*손을 잡는다.*"];
  assert.strictEqual(ZETA.cutLine("안녕\n(떡밥)", lines), "안녕");
  assert.strictEqual(ZETA.cutLine("안녕\n손을 잡는다.", lines), "안녕");
});

test("빈칸으로 보낸 턴은 남는 글이 없다", () => {
  assert.strictEqual(ZETA.cutLine("손을 잡는다.", ["*손을 잡는다.*"]), "");
});

test("붙인 문장이 없는 말풍선은 건드리지 않는다", () => {
  assert.strictEqual(ZETA.cutLine("안녕", ["(떡밥)"]), null);
  assert.strictEqual(ZETA.cutLine("손을 잡는다. 그리고 웃는다", ["*손을 잡는다.*"]), null);
});

test("장면 턴의 OOC 줄도 내 말풍선에서 떼어진다", () => {
  const line = '(OOC: 이번 답에서 "주원이 무릎 꿇고 운다" 장면을 써줘.)';
  assert.strictEqual(ZETA.cutLine("대답하면, 뭐?\n" + line, [line]), "대답하면, 뭐?");
});

test("매 턴 붙이는 유도 문장도 내 말풍선에서 떼어진다(제타는 별표를 빼고 보여준다)", () => {
  const SR = require("../src/schedule.js");
  const s = SR.newRoomState();
  SR.reserve(s, "주원이 무릎 꿇고 운다", "fast", () => 0);
  const plan = SR.planTurn(s, () => 0);
  assert.strictEqual(plan.kind, "nudge");
  const shown = ("열받아서 주원을 노려본다.\n" + plan.line).replace(/\*/g, "");
  assert.strictEqual(ZETA.cutLine(shown, s.sent), "열받아서 주원을 노려본다.");
});
