// 선택지에 필요한 글만 다루는 순수 함수 모음. 제타 화면(DOM)을 모른다.
// 부탁 글을 만들고(buildAsk), 제타가 쓴 답에서 선택지 3개를 읽는다(readChoices).
(function (root) {
  const isNode = typeof module !== "undefined" && module.exports;
  const CONFIG = isNode ? require("./config.js") : root.SR_CONFIG;
  const SR = isNode ? require("./schedule.js") : root.SR;

  /**
   * 제타에게 선택지를 부탁하는 글을 만든다. 유저 대신 확장이 보낸다.
   *
   * Args:
   *   scene: 유저가 예약한 장면 한 줄.
   *   me: 내 캐릭터 이름.
   *
   * Returns:
   *   부탁 글.
   */
  function buildAsk(scene, me) {
    return SR.fill(CONFIG.ASK_TEMPLATE, { scene, me, iga: SR.hasBatchim(me) ? "이" : "가" });
  }

  /**
   * 제타가 쓴 답에서 번호 붙은 선택지 3개를 읽는다.
   *
   * Args:
   *   answer: 제타가 쓴 답 전체.
   *
   * Returns:
   *   선택지 3개. 제타가 쓴 그대로다. 3개를 못 찾으면 null.
   */
  function readChoices(answer) {
    // 줄 맨 앞의 "1." "1번." "1)"을 찾아 그 자리에서 글을 나눈다.
    const parts = answer.split(/^[ \t]*([1-9])(?:번[.):]?|[.)])[ \t]*/m);
    // 나누면 [앞 설명, "1", 내용, "2", 내용, "3", 내용] 순서가 된다.
    const found = [];
    for (let i = 1; i < parts.length; i += 2) {
      if (Number(parts[i]) !== found.length + 1) return null; // 순서가 다르면 선택지 목록이 아니다
      const body = parts[i + 1].trim();
      // 3번의 빈 줄 뒤 글("셋 중 하나를 골라주면 된다")은 선택지가 아니라서 뺀다.
      const text = (parts[i] === "3" ? body.split(/\n\s*\n/)[0] : body).replace(/\s+/g, " ").trim();
      if (text) found.push(text);
    }
    return found.length === 3 ? found : null;
  }

  /** 글이 행동을 적은 것처럼 끝나는지 본다("걸어간다." "비틀며" "댄 채로."). "~니다"는 존댓말 대사라서 뺀다. */
  function looksLikeAction(text) {
    return /(?:(?<!니)다|며|면서|듯|채로?)[.,…]*(?:\s|$)/.test(text);
  }

  /**
   * 행동과 대사의 *별표*가 뒤집힌 선택지를 바로잡는다. 제타가 가끔 대사 쪽을 기울여서 보낸다.
   * 부르는 곳: main.js(선택지를 받으면).
   *
   * Args:
   *   text: 선택지 하나. 행동은 *별표* 안에 있어야 한다.
   *   me: 내 캐릭터 이름.
   *
   * Returns:
   *   바로잡은 선택지. 뒤집힌 게 확실하지 않으면 받은 그대로.
   */
  function fixMarks(text, me) {
    // 별표로 나누면 홀수 번째 조각이 별표 안쪽이다.
    const parts = text.split("*").map((s, i) => ({ text: s.trim(), marked: i % 2 === 1 })).filter((p) => p.text);
    if (!parts.some((p) => p.marked)) return text;
    const plain = parts.filter((p) => !p.marked);
    // 자기 이름으로 시작하는 말("OO가 문을 연다")은 대사가 아니라 행동이다.
    const startsWithMe = (p) => ["이", "가", "은", "는", "의"].some((josa) => p.text.startsWith(me + josa + " "));
    const flipped =
      plain.some(startsWithMe) ||
      // "나 간다." 같은 대사도 있어서, 별표 안에 행동이 하나도 없을 때만 뒤집힌 것으로 본다.
      (plain.some((p) => looksLikeAction(p.text)) && !parts.some((p) => p.marked && looksLikeAction(p.text)));
    if (!flipped) return text;
    return parts.map((p) => (startsWithMe(p) || looksLikeAction(p.text) ? "*" + p.text + "*" : p.text)).join(" ");
  }

  /**
   * 말풍선의 글이 확장이 쓴 부탁 글인지 본다. 장면이 들어가기 전까지의 앞부분이 똑같아야 한다.
   *
   * Args:
   *   text: 말풍선에 보이는 글.
   *
   * Returns:
   *   부탁 글이면 true.
   */
  function isAsk(text) {
    return text.trim().startsWith(CONFIG.ASK_TEMPLATE.split("{scene}")[0]);
  }

  const api = { buildAsk, readChoices, fixMarks, isAsk };
  if (isNode) module.exports = api;
  else root.SR_CHOICES = api;
})(globalThis);
