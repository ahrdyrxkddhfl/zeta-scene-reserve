// 규칙만 담은 순수 함수 모음. 제타 화면(DOM)을 모른다.
// "이번 턴에 무슨 문장을 붙일까"를 정하는 곳이라, 브라우저와 Node 테스트에서 같은 코드를 쓴다.
(function (root) {
  const CONFIG = typeof module !== "undefined" && module.exports ? require("./config.js") : root.SR_CONFIG;

  /**
   * 대화방 하나의 빈 상태를 만든다.
   *
   * Returns:
   *   {active, queue, seen, exits, sent, nextId} 형태의 객체.
   *   active: 지금 진행 중인 예약(없으면 null). queue: 대기 예약. seen: 나온 장면.
   *   exits: 퇴장시킨 인물. sent: 확장이 붙여 보낸 문장(말풍선에서 가릴 때 쓴다).
   */
  function newRoomState() {
    return { active: null, queue: [], seen: [], exits: [], sent: [], nextId: 1, lastTemplate: {} };
  }

  /** 한글 마지막 글자에 받침이 있는지 본다. 한글이 아니면 받침 없음으로 본다. */
  function hasBatchim(text) {
    const ch = String(text).trim().slice(-1);
    const code = ch.charCodeAt(0) - 0xac00;
    if (code < 0 || code > 11171) return false;
    return code % 28 !== 0;
  }

  /** 받침에 따라 "로/으로"를 고른다. ㄹ 받침은 "로"를 쓴다(예: 길로). */
  function particleRo(text) {
    const ch = String(text).trim().slice(-1);
    const code = ch.charCodeAt(0) - 0xac00;
    if (code < 0 || code > 11171) return "로";
    const jong = code % 28;
    return jong === 0 || jong === 8 ? "로" : "으로";
  }

  /** 유저가 적은 한 줄을 정리한다. 앞뒤 공백, 끝의 마침표, 확장이 쓰는 기호(* " 괄호)를 뗀다. */
  function cleanLine(text) {
    return String(text || "")
      .replace(/[*"“”()\n]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/[.。!?]+$/, "")
      .trim();
  }

  /** 문장 틀의 {이름}을 값으로 바꾼다. */
  function fill(template, vars) {
    return template.replace(/\{(\w+)\}/g, (all, key) => (key in vars ? vars[key] : all));
  }

  /**
   * 문장 틀 목록에서 하나를 고른다. 바로 전에 쓴 틀은 피한다(틀이 2개 이상일 때).
   *
   * Args:
   *   kind: 틀 종류("pre", "scene" 등).
   *   state: 대화방 상태. lastTemplate에 마지막으로 쓴 번호를 남긴다.
   *   rand: 0~1 난수 함수. 테스트에서 고정값을 넣는다.
   */
  function pickTemplate(kind, state, rand) {
    const list = CONFIG.TEMPLATES[kind];
    let candidates = list.map((_, i) => i);
    if (list.length > 1) candidates = candidates.filter((i) => i !== state.lastTemplate[kind]);
    const i = candidates[Math.floor(rand() * candidates.length)];
    state.lastTemplate[kind] = i;
    return list[i];
  }

  /** 시기에 맞춰 장면 턴을 무작위로 뽑는다. 범위 양 끝을 포함한다. */
  function drawSceneTurn(timing, rand) {
    const [lo, hi] = CONFIG.TIMING[timing].scene;
    return lo + Math.floor(rand() * (hi - lo + 1));
  }

  /** 장면 문장 끝에 "는 장면"을 붙인다. 예: "무릎 꿇고 운다" → "무릎 꿇고 운다는 장면". "다"로 안 끝나면 " 장면". */
  function wishOf(scene) {
    if (/장면$/.test(scene)) return scene;
    return /다$/.test(scene) ? scene + "는 장면" : scene + " 장면";
  }

  /** 대기 예약을 진행 중으로 올린다. 이때부터 턴을 센다. */
  function activate(state, item, rand) {
    item.turn = 0;
    item.sceneTurn = drawSceneTurn(item.timing, rand);
    item.retry = false;
    state.active = item;
  }

  /**
   * 장면을 예약한다. 진행 중인 예약이 없으면 바로 시작하고, 있으면 대기에 넣는다.
   *
   * Args:
   *   state: 대화방 상태(이 함수가 고친다).
   *   scene: 유저가 적은 장면 한 줄.
   *   timing: "fast" | "normal" | "slow".
   *   rand: 난수 함수.
   *
   * Returns:
   *   만든 예약. 장면이 비었거나 시기가 틀리면 null.
   */
  function reserve(state, scene, timing, rand = Math.random) {
    const text = cleanLine(scene);
    if (!text || !CONFIG.TIMING[timing]) return null;
    const item = { id: state.nextId++, scene: text, timing, plants: [] };
    // 진행 중인 예약이 있거나 방금 장면의 구간이 남아 있으면 기다리는 장면으로 간다. 유저가 ↑로 올릴 수 있다.
    if (state.active || inWindow(state)) state.queue.push(item);
    else activate(state, item, rand);
    return item;
  }

  /** 방금 나온 장면의 장면 구간이 아직 남아 있는지 본다. 부르는 곳: reserve, reservationLine. */
  function inWindow(state) {
    const shown = state.seen[0];
    return !!shown && !shown.closed && shown.windowLeft > 0;
  }

  /**
   * 기다리는 장면을 한 칸 올린다(패널의 ↑).
   * 부르는 곳: main.js(패널에서 ↑를 누르면).
   *
   * 기다리는 장면 첫째를 올리면 예약 장면이 된다. 그때
   *   원래 예약 장면은 기다리는 장면 첫째로 내려가고, 센 턴은 버린다(다시 올라오면 1턴부터).
   *   방금 나온 장면은 남은 장면 구간을 멈추고, 기다리는 장면 첫째로 내려간다(다시 올리면 1턴부터).
   * 둘째부터는 바로 위 장면과 자리만 바꾼다.
   *
   * Args:
   *   state: 대화방 상태(이 함수가 고친다).
   *   id: 올릴 장면의 번호.
   *   rand: 난수 함수. 새 예약 장면의 장면 턴을 뽑는 데 쓴다.
   *
   * Returns:
   *   올렸으면 true. 기다리는 장면이 아니면 false.
   */
  function promote(state, id, rand = Math.random) {
    const i = state.queue.findIndex((q) => q.id === id);
    if (i < 0) return false;
    if (i > 0) {
      // 파이썬의 q[i-1], q[i] = q[i], q[i-1] 과 같다.
      [state.queue[i - 1], state.queue[i]] = [state.queue[i], state.queue[i - 1]];
      return true;
    }
    const item = state.queue.shift();
    const down = []; // 기다리는 장면 맨 위로 내려갈 것들. 이 순서대로 놓인다.
    if (state.active) {
      const old = state.active;
      // 내려가 있는 동안 이야기가 딴 데로 갔으니, 다시 올라오면 떡밥부터 새로 깐다.
      delete old.turn;
      delete old.sceneTurn;
      down.push(old);
    }
    const shown = state.seen[0];
    if (shown && !shown.closed) {
      // 방금 장면은 나온 기록(seen)에서는 닫고, 같은 장면을 새 예약으로 만들어 내려보낸다.
      // 번호를 새로 주는 까닭: 같은 번호면 취소를 눌렀을 때 나온 기록 쪽이 먼저 잡혀서 기다리는 장면이 안 지워진다.
      shown.closed = true;
      shown.windowLeft = 0;
      shown.retryPending = false;
      down.push({ id: state.nextId++, scene: shown.scene, timing: shown.timing, plants: [] });
    }
    state.queue.unshift(...down); // 파이썬의 queue[0:0] = down 과 같다.
    activate(state, item, rand);
    return true;
  }

  /** 예약을 취소한다. 진행 중인 것을 취소하면 대기 첫 항목이 올라온다. 이미 나온 장면이면 목록에서만 뺀다. */
  function cancel(state, id, rand = Math.random) {
    const shown = state.seen.find((s) => s.id === id);
    if (shown) {
      shown.closed = true;
      shown.retryPending = false;
      shown.windowLeft = 0; // 취소하면 장면 구간도 끝낸다.
      return true;
    }
    if (state.active && state.active.id === id) {
      state.active = null;
      const next = state.queue.shift();
      if (next) activate(state, next, rand);
      return true;
    }
    const before = state.queue.length;
    state.queue = state.queue.filter((q) => q.id !== id);
    return state.queue.length !== before;
  }

  /**
   * 기다리는 장면의 속도를 바꾼다. 바꾼 순간부터 턴을 새로 센다.
   * 부르는 곳: main.js(패널에서 속도를 누르면).
   *
   * Args:
   *   state: 대화방 상태(이 함수가 고친다).
   *   id: 바꿀 예약의 번호.
   *   timing: "fast" | "normal" | "slow".
   *   rand: 난수 함수.
   *
   * Returns:
   *   바꿨으면 true. 없는 예약이거나 이미 그 속도면 false.
   */
  function setTiming(state, id, timing, rand = Math.random) {
    if (!CONFIG.TIMING[timing]) return false;
    const isActive = !!state.active && state.active.id === id;
    const item = isActive ? state.active : state.queue.find((q) => q.id === id);
    // 같은 속도를 또 눌렀을 때 새로 세면, 누를 때마다 장면이 뒤로 밀린다.
    if (!item || item.timing === timing) return false;
    item.timing = timing;
    // 처음부터 세면 느리게 20번 뒤 빠르게(5~7번째)를 눌렀을 때 이미 지나쳐서 장면이 안 나온다.
    if (isActive) activate(state, item, rand);
    return true;
  }

  /**
   * 패널에 보여줄 장면을 순서대로 돌려준다.
   * 부르는 곳: main.js.
   *
   * Returns:
   *   [방금 문장을 붙인 장면, 진행 중인 예약, 대기 예약...]. 없는 것은 빠진다.
   *   나온 장면은 가장 최근 것 하나만 둔다. 다음 장면이 나오면 저절로 바뀐다.
   */
  function listItems(state) {
    const shown = state.seen[0] && !state.seen[0].closed ? [state.seen[0]] : [];
    // 기다리는 장면에는 waiting 표시를 단 복사본을 준다. 패널이 ↑ 버튼과 제목을 나눌 때 쓴다.
    return [...shown, ...(state.active ? [state.active] : []), ...state.queue.map((q) => ({ ...q, waiting: true }))];
  }

  /** 이미 나온 장면을 한 번 더 보낸다. 다음 메시지에 장면 문장을 다시 붙인다. */
  function retry(state, id) {
    const item = state.seen.find((s) => s.id === id);
    if (!item) return false;
    item.retryPending = true;
    return true;
  }

  /**
   * 인물을 퇴장시킨다.
   *
   * Args:
   *   name: 인물 이름(예: 세라).
   *   line: 떠나는 모습 한 줄(예: 세라가 유배를 떠난다). 비우면 "{name}이/가 자리를 떠난다".
   */
  function exitAdd(state, name, line) {
    const who = cleanLine(name);
    if (!who || state.exits.some((e) => e.name === who)) return null;
    const how = cleanLine(line) || `${who}${hasBatchim(who) ? "이" : "가"} 자리를 떠난다`;
    const item = { name: who, line: how, leaveSent: false, since: 0 };
    state.exits.push(item);
    return item;
  }

  /** 퇴장을 풀어 인물을 다시 부른다. */
  function exitRemove(state, name) {
    const before = state.exits.length;
    state.exits = state.exits.filter((e) => e.name !== name);
    return state.exits.length !== before;
  }

  /**
   * 유도 기간 중 몇 번째 단계인지 정한다. 기간을 셋으로 똑같이 나눈다.
   * 부르는 곳: reservationLine.
   *
   * Args:
   *   turn: 지금 턴(1부터).
   *   total: 유도하는 턴 수(장면 턴 - 2). 예: 장면이 10턴이면 1~8턴이 유도.
   *
   * Returns:
   *   1, 2, 3 중 하나. 예: total 8이면 1~3턴 1, 4~6턴 2, 7~8턴 3.
   */
  function nudgePhase(turn, total) {
    // 앞에서부터 셋으로 자른다. total 8이면 3, 3, 2턴씩.
    return Math.min(3, Math.floor(((turn - 1) * 3) / total) + 1);
  }

  /** 예약에서 이번 턴에 붙일 문장을 고른다. 붙일 게 없으면 null. */
  function reservationLine(state, rand) {
    const pending = state.seen.find((s) => s.retryPending);
    if (pending) {
      pending.retryPending = false;
      pending.windowLeft = CONFIG.SCENE_WINDOW - 1; // 다시 시도하면 장면 구간을 처음부터 다시 준다.
      return { kind: "scene", text: fill(pickTemplate("scene", state, rand), { scene: pending.scene, wish: wishOf(pending.scene) }), item: pending };
    }
    // 장면 구간: 장면 턴 다음 몇 턴 동안 "아직 안 나왔으면" 문장을 붙인다.
    // 이 턴에는 다음 예약의 턴을 세지 않는다(한 턴에 문장은 하나만 붙이므로).
    const shown = state.seen[0];
    if (shown && !shown.closed && shown.windowLeft > 0) {
      shown.windowLeft -= 1;
      return { kind: "sceneAgain", text: fill(pickTemplate("sceneAgain", state, rand), { scene: shown.scene, wish: wishOf(shown.scene) }), item: shown };
    }
    // 장면 구간이 끝났고 진행 중인 예약이 없으면 기다리던 첫 장면을 올린다.
    if (!state.active && state.queue.length) activate(state, state.queue.shift(), rand);
    const a = state.active;
    if (!a) return null;
    a.turn += 1;
    const vars = { scene: a.scene, ro: particleRo(a.scene), wish: wishOf(a.scene) };
    if (a.turn === a.sceneTurn) return { kind: "scene", text: fill(pickTemplate("scene", state, rand), vars), item: a };
    if (a.turn === a.sceneTurn - 1) return { kind: "pre", text: fill(pickTemplate("pre", state, rand), vars), item: a };
    // 장면 전까지는 매 턴 유도한다. 한 번에 던지면 인물과 먼 장면은 제타가 무시한다.
    // 유도 기간을 셋으로 나눠 갈수록 세게 민다(nudge1 → nudge2 → nudge3).
    if (a.turn < a.sceneTurn - 1) {
      const phase = nudgePhase(a.turn, a.sceneTurn - 2);
      return { kind: "nudge", text: fill(pickTemplate("nudge" + phase, state, rand), vars), item: a };
    }
    return null;
  }

  /** 퇴장에서 이번 턴에 붙일 문장을 고른다. busy면(예약 문장이 이미 있으면) 떠나는 문장은 다음 턴으로 미룬다. */
  function exitLine(state, busy, rand) {
    let out = null;
    for (const e of state.exits) {
      if (!e.leaveSent) {
        if (!busy && !out) {
          e.leaveSent = true;
          e.since = 0;
          out = { kind: "exitLeave", text: fill(pickTemplate("exitLeave", state, rand), { line: e.line }), exit: e };
        }
        continue;
      }
      e.since += 1;
      if (!busy && !out && e.since % CONFIG.EXIT_REMIND_EVERY === 0) {
        const vars = { name: e.name, eun: hasBatchim(e.name) ? "은" : "는" };
        out = { kind: "exitRemind", text: fill(pickTemplate("exitRemind", state, rand), vars), exit: e };
      }
    }
    return out;
  }

  /**
   * 유저가 보내기를 누를 때마다 부른다. 턴을 세고 이번 메시지 뒤에 붙일 문장을 정한다.
   * 한 턴에는 문장을 하나만 붙인다(둘을 붙이면 한 답에 섞여 꼬인다). 예약 문장이 먼저다.
   *
   * Args:
   *   state: 대화방 상태(이 함수가 고친다).
   *   rand: 난수 함수.
   *
   * Returns:
   *   {line, kind} 또는 붙일 게 없으면 null.
   */
  function planTurn(state, rand = Math.random) {
    const r = reservationLine(state, rand);
    const x = exitLine(state, !!r, rand);
    const pick = r || x;
    if (!pick) return null;
    state.sent.push(pick.text);
    if (state.sent.length > 200) state.sent.shift();
    if (r && r.item) r.item.plants = (r.item.plants || []).concat({ kind: r.kind, turn: r.item.turn ?? null });
    if (r && r.kind === "scene" && state.active && r.item === state.active) {
      state.seen.unshift({ ...state.active, shownAt: Date.now(), windowLeft: CONFIG.SCENE_WINDOW - 1 });
      state.active = null; // 기다리던 장면은 장면 구간이 끝난 다음 턴에 올라온다(reservationLine).
    }
    return { line: pick.text, kind: pick.kind };
  }

  /**
   * 직전 planTurn을 되돌린다. 전송에 실패했을 때 쓴다.
   * 상태를 통째로 되돌리기 위해 planTurn 전에 떠 둔 복사본을 받는다.
   */
  function snapshot(state) {
    return JSON.parse(JSON.stringify(state));
  }

  const api = {
    newRoomState, reserve, promote, cancel, setTiming, listItems, retry, exitAdd, exitRemove, planTurn, snapshot,
    cleanLine, hasBatchim, particleRo, fill, nudgePhase, wishOf,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SR = api;
})(globalThis);
