// 규칙(schedule.js), 제타 화면(zeta.js), 패널(panel.js)을 잇는다. 채팅 iframe이 열리면 한 번 실행된다.
(function () {
  let state = SR.newRoomState(); // 지금 방의 예약들.
  let room = null; // 지금 방 번호. 아직 모르면 null이고, 그동안은 저장하지 않는다.
  let ask = null; // 보고 있는 선택지 {text, read, pages, page, note, busy}. 안 보는 중이면 null.
  let notice = ""; // 패널에 한 번 알려줄 말.
  let canceled = null; // 예약을 취소하기 전의 상태. 되돌리기를 누르면 여기로 돌아간다.
  let before = null; // 이번 턴을 세기 전의 상태. 보내기에 실패하면 여기로 돌아간다.

  let sceneTry = 0; // 장면 문장을 붙여 보낼 때마다 바뀌는 번호. 실패한 보내기의 빨간불을 막는다.

  /** 지금 방의 예약을 크롬에 저장한다. 이 컴퓨터에만 남고 밖으로 보내지 않는다. 부르는 곳: refresh. */
  async function save() {
    if (!room) return;
    try {
      await chrome.storage.local.set({ ["room:" + room]: state });
    } catch (error) {
      // 확장을 새로고침하면 열려 있던 화면에서는 저장이 막힌다. 그래도 대화는 이어져야 한다.
      console.log("[장면 예약] 저장하지 못함:", error);
    }
  }

  /** 방이 정해지거나 바뀌면 그 방의 예약을 불러온다. zeta.js가 부른다. */
  async function openRoom(id) {
    if (id === room) return;
    const first = room === null;
    room = null; // 불러오는 동안 전 방의 예약을 새 방에 저장하지 않게 한다.
    let saved = null;
    try {
      saved = (await chrome.storage.local.get("room:" + id))["room:" + id];
    } catch (error) {
      console.log("[장면 예약] 불러오지 못함:", error);
    }
    // 처음 켜졌을 때 저장된 게 없으면, 방 번호를 기다리는 사이에 한 예약을 그대로 쓴다.
    if (saved || !first) state = saved || SR.newRoomState();
    room = id;
    ask = null;
    notice = "";
    canceled = null;
    sceneTry += 1;
    refresh();
    hideNow(); // 대화가 먼저 그려졌으면 붙인 문장이 보이고 있으니 바로 가린다.
  }

  /** 장면 목록을 패널에 다시 그리고 저장한다. 예약이 바뀔 때마다 부른다. */
  function refresh() {
    save();
    panel.render(SR.listItems(state), ask, notice, !!canceled);
  }

  /** 장면 문장을 붙인 답이 다 오면 시계에 빨간불을 켠다. 미리 켜면 장면이 나올 걸 알려주는 셈이라 기다린다. */
  async function lightAfterReply() {
    const mine = ++sceneTry;
    if ((await SR_ZETA.waitReply()) && mine === sceneTry) panel.light();
  }

  /** 이번 턴에 붙일 문장을 돌려준다. 없으면 null. 유저가 보낼 때마다 zeta.js가 부른다. */
  function getLine() {
    canceled = null; // 턴이 지난 뒤에 되돌리면 센 턴이 틀어지므로, 보내고 나면 못 되돌린다.
    before = SR.snapshot(state);
    const plan = SR.planTurn(state);
    if (plan && plan.kind === "scene") lightAfterReply();
    refresh();
    return plan ? plan.line : null;
  }

  /** 보내기에 실패하면 센 턴을 없던 일로 한다. zeta.js가 부른다. */
  function undoTurn() {
    state = before;
    sceneTry += 1;
    refresh();
  }

  /** 선택지 상태를 바꾸고 다시 그린다. */
  function setAsk(changes) {
    ask = { ...ask, ...changes };
    refresh();
  }

  /** 받은 선택지를 새 쪽으로 더한다. 못 받았으면 다시 받는 법을 알려준다. */
  function addPage(choices) {
    if (!ask) return; // 기다리는 사이에 다른 방으로 옮겼다.
    if (!choices) return setAsk({ busy: false, note: "이번엔 선택지를 못 받았어요. ›를 누르면 다시 받아요." });
    const pages = [...ask.pages, choices];
    setAsk({ busy: false, note: "", pages, page: pages.length - 1 });
  }

  /** 부탁 글을 지우고 선택지를 닫는다. 이어서 보내도 되면 true를 돌려준다. */
  async function finishAsk() {
    setAsk({ busy: true, note: "정리하는 중이에요…" });
    const result = await SR_ZETA.deleteAsk(ask.text);
    ask = null;
    notice = result === "stopped" ? "확실하지 않아서 삭제를 멈췄어요. 왼쪽 위 ‹를 눌러 대화로 돌아가 주세요." : "";
    refresh();
    return result !== "stopped";
  }

  // 패널에서 누르면 할 일. 규칙 함수를 부르고 목록을 다시 그린다.
  const actions = {
    reserve(text) {
      const item = SR.reserve(state, text, SR_CONFIG.DEFAULT_TIMING);
      if (item) canceled = null; // 되돌리면 방금 한 예약이 사라지므로 더는 못 되돌리게 한다.
      refresh();
      return !!item;
    },
    cancel(id) {
      canceled = SR.snapshot(state);
      SR.cancel(state, id);
      refresh();
    },
    undoCancel() {
      if (!canceled) return;
      state = canceled;
      canceled = null;
      refresh();
    },
    setTiming(id, timing) {
      SR.setTiming(state, id, timing);
      canceled = null;
      refresh();
    },
    promote(id) {
      SR.promote(state, id);
      canceled = null; // 올린 뒤에 취소를 되돌리면 순서가 꼬이므로 되돌리기는 없앤다.
      refresh();
    },
    retry(id) {
      SR.retry(state, id);
      refresh();
    },
    async showChoices(scene) {
      if (ask) return;
      const me = SR_ZETA.myName();
      const text = SR_CHOICES.buildAsk(scene, me);
      // 답에서 선택지를 뽑고, 행동과 대사가 뒤집힌 것은 바로잡는다.
      const read = (answer) => SR_CHOICES.readChoices(answer)?.map((choice) => SR_CHOICES.fixMarks(choice, me)) || null;
      notice = "";
      setAsk({ text, read, pages: [], page: 0, busy: true, note: "제타가 쓰는 중이에요…" });
      const got = await SR_ZETA.askZeta(text, read);
      if (got.sent) return addPage(got.choices);
      ask = null;
      notice = "지금은 물어볼 수 없어요. 제타가 답을 다 쓴 다음에 눌러 주세요.";
      refresh();
    },
    async turnPage(step) {
      const page = ask.page + step;
      // 이미 받은 쪽이면 바로 보여주고, 마지막을 넘어가면 새로 받는다.
      if (ask.pages[page]) return setAsk({ page, note: "" });
      if (step < 0) return;
      setAsk({ busy: true, note: "제타가 쓰는 중이에요…" });
      addPage(await SR_ZETA.redoAnswer(ask.text, ask.read));
    },
    async pick(text) {
      const ok = await finishAsk();
      if (ok) SR_ZETA.sendText(text);
      return ok;
    },
    closeChoices: finishAsk,
  };

  /**
   * ⚡무료를 누르면 zeta.js가 부른다. 예약이 있으면 그 장면으로 가는 선택지를 패널에 띄운다.
   *
   * Returns:
   *   우리가 맡았으면 true(제타 추천은 안 뜬다). 예약이 없으면 false(제타 추천이 원래대로 뜬다).
   */
  function onSuggest() {
    const item = SR.listItems(state)[0]; // 방금 나온 장면이 있으면 그것, 없으면 기다리는 장면
    if (!item) return false;
    panel.open();
    if (!ask) actions.showChoices(item.scene); // 이미 선택지를 보고 있으면 새로 묻지 않고 열기만 한다.
    return true;
  }

  const panel = SR_PANEL.startPanel(actions, SR_ZETA.panelPlace);
  refresh(); // 예약이 없는 첫 모습도 그려둔다.
  SR_ZETA.watchSend(getLine, undoTurn);
  SR_ZETA.watchSuggest(onSuggest);
  const hideNow = SR_ZETA.watchBubbles(() => state.sent, SR_CHOICES.isAsk);
  SR_ZETA.watchRoom(openRoom);
})();
