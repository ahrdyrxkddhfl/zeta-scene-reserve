// 장면을 적는 패널. 시계 버튼을 누르면 열린다.
// 규칙(schedule.js)도 제타 화면(zeta.js)도 모른다. 누른 것을 main.js에 알려주고, 받은 목록을 그리기만 한다.
(function (root) {
  const CONFIG = root.SR_CONFIG;

  const CSS = `
    :host { all: initial; position: fixed; z-index: 2147483000; transform: translateX(-50%); }
    * { box-sizing: border-box; font-family: inherit; }
    .wrap { position: relative; font-family: Pretendard, "Malgun Gothic", sans-serif; font-size: 14px; color: #eee; }
    button { border: 0; background: none; color: inherit; font-size: inherit; cursor: pointer; }
    button:focus-visible, input:focus-visible { outline: 2px solid #9b7bff; outline-offset: 1px; }
    .clock { display: block; width: 32px; height: 32px; border-radius: 50%; background: #1c1c1c; border: 1px solid #3a3a3a; }
    .clock.new::after { content: ""; position: absolute; top: -1px; left: 23px; width: 9px; height: 9px; border-radius: 50%; background: #ff4d4f; }
    .clock svg { display: block; margin: auto; }
    .clock.waiting { border-color: #6a2bff; color: #b9a3ff; }
    .box { position: absolute; bottom: 40px; left: 0; width: min(340px, calc(100vw - 24px));
      max-height: 50vh; overflow-y: auto; padding: 12px; border-radius: 16px; background: #1c1c1c; border: 1px solid #3a3a3a; }
    .box[hidden] { display: none; }
    input { width: 100%; padding: 10px 12px; border-radius: 10px; border: 1px solid #3a3a3a; background: #111; color: #eee; font-size: 14px; }
    input::placeholder { color: #8a8a8a; }
    input.next { margin-top: 14px; }
    .head { position: sticky; top: -12px; display: flex; align-items: center; margin: -12px 0 0; padding: 8px 0 4px 2px; background: #1c1c1c; }
    .title { flex: 1; color: #9a9a9a; font-size: 12px; }
    .hide { width: 32px; height: 32px; color: #9a9a9a; }
    .undo { padding: 4px 6px; color: #b9a3ff; }
    .item { margin-top: 4px; }
    .item + .item, .more + .item { margin-top: 14px; }
    .top { display: flex; align-items: flex-start; gap: 8px; }
    .scene { flex: 1; line-height: 1.5; overflow-wrap: anywhere; }
    .cancel { flex: none; padding: 3px 6px; color: #9a9a9a; font-size: 12px; }
    .cancel:hover, .hide:hover { color: #eee; }
    .cancel:disabled { color: #b9a3ff; cursor: default; }
    .up { flex: none; padding: 0 6px 0 0; color: #9a9a9a; font-size: 14px; }
    .up:hover { color: #eee; }
    .title.wait { margin: 16px 2px 8px; }
    .more { margin-top: 10px; width: 100%; padding: 9px; border-radius: 10px; background: #2a2a2a; }
    .choices { margin-top: 12px; padding-top: 12px; border-top: 1px solid #333; }
    .choice { display: block; width: 100%; margin-top: 8px; padding: 10px 12px; border-radius: 12px; background: #2a2a2a; text-align: left; line-height: 1.5; overflow-wrap: anywhere; }
    .choice:hover, .more:hover { background: #353535; }
    .choice em { color: #b5b5b5; }
    .note { margin: 8px 2px; color: #b5b5b5; line-height: 1.5; }
    .nav { display: flex; align-items: center; gap: 4px; margin-top: 8px; color: #9a9a9a; font-size: 12px; }
    .nav button { min-width: 32px; height: 32px; border-radius: 8px; }
    .nav button:disabled { opacity: .35; cursor: default; }
    .nav .close { margin-left: auto; padding: 0 8px; }
    .speeds { display: flex; gap: 6px; margin-top: 4px; }
    .speeds button { padding: 5px 10px; border-radius: 999px; color: #9a9a9a; }
    .speeds button[aria-pressed="true"] { background: #6a2bff; color: #fff; }
  `;

  /**
   * 요소 하나를 만든다. 유저가 적은 글은 text로만 넣어서 코드로 읽히지 않게 한다.
   * 부르는 곳: 이 파일 안.
   *
   * Args:
   *   tag: 요소 종류(예: "button").
   *   className: 모양을 정하는 이름.
   *   text: 안에 보일 글.
   *
   * Returns:
   *   만든 요소.
   */
  function make(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  }

  /**
   * 기다리는 장면 하나를 그린다. 장면 글, 취소 버튼, 속도 버튼 세 개.
   * 부르는 곳: startPanel 안의 render.
   *
   * Args:
   *   item: 예약 하나({id, scene, timing}). shownAt이 있으면 이미 문장을 붙인 장면이다.
   *   actions: 누를 때 부를 함수들(cancel, setTiming, retry, promote).
   *
   * Returns:
   *   그린 요소.
   */
  function drawItem(item, actions) {
    const box = make("div", "item");
    const top = make("div", "top");
    if (item.waiting) {
      // 기다리는 장면만 ↑가 있다. 누르면 한 칸 올라가고, 첫째면 예약 장면이 된다(schedule.js의 promote).
      const up = make("button", "up", "↑");
      up.setAttribute("aria-label", "위로 올리기");
      up.onclick = () => actions.promote(item.id);
      top.append(up);
    }
    top.append(make("div", "scene", item.scene));
    if (item.shownAt) {
      const again = make("button", "cancel", item.retryPending ? "다음 말에 다시 나와요" : "다시 시도");
      again.disabled = !!item.retryPending;
      again.onclick = () => actions.retry(item.id);
      top.append(again);
    }
    const cancel = make("button", "cancel", "취소");
    cancel.setAttribute("aria-label", "예약 취소");
    cancel.onclick = () => actions.cancel(item.id);
    top.append(cancel);
    box.append(top);
    if (item.shownAt) return box; // 이미 나온 장면은 속도를 고를 게 없다.

    const speeds = make("div", "speeds");
    for (const [key, timing] of Object.entries(CONFIG.TIMING)) {
      const button = make("button", "", timing.label);
      button.setAttribute("aria-pressed", String(item.timing === key));
      button.onclick = () => actions.setTiming(item.id, key);
      speeds.append(button);
    }
    box.append(speeds);
    return box;
  }

  /**
   * 선택지 하나를 그린다. *지문*은 기울여 보여주고 별표는 뺀다.
   * 부르는 곳: drawChoices.
   */
  function drawChoice(text, onPick) {
    const button = make("button", "choice");
    text.split("*").forEach((part, i) => {
      if (part) button.append(i % 2 ? make("em", "", part) : part); // 홀수 번째 조각이 별표 안쪽이다
    });
    button.onclick = onPick;
    return button;
  }

  /**
   * 선택지 칸을 그린다. 기다리는 중, 못 받음, 3개 보여주기 중 하나다.
   * 부르는 곳: startPanel 안의 render.
   *
   * Args:
   *   ask: {pages: 받은 선택지 묶음들, page: 지금 보는 쪽, note: 알려줄 말, busy: 기다리는 중인지}.
   *   actions: 누를 때 부를 함수들(pick, turnPage, closeChoices).
   */
  function drawChoices(ask, actions) {
    const box = make("div", "choices");
    const texts = ask.busy ? [] : ask.pages[ask.page] || [];
    if (ask.note) box.append(make("div", "note", ask.note));
    for (const text of texts) box.append(drawChoice(text, () => actions.pick(text)));
    const nav = make("div", "nav");
    const before = make("button", "", "‹");
    before.setAttribute("aria-label", "앞 선택지");
    before.disabled = ask.busy || ask.page <= 0;
    before.onclick = () => actions.turnPage(-1);
    const next = make("button", "", "›");
    next.setAttribute("aria-label", "다른 선택지");
    next.disabled = ask.busy;
    next.onclick = () => actions.turnPage(1);
    const close = make("button", "close", "닫기");
    close.disabled = ask.busy;
    close.onclick = () => actions.closeChoices();
    nav.append(before, make("span", "", ask.pages.length ? `${ask.page + 1}/${ask.pages.length}` : ""), next, close);
    box.append(nav);
    return box;
  }

  /**
   * 시계 버튼과 패널을 화면에 얹는다.
   * 부르는 곳: main.js가 시작할 때 한 번.
   *
   * Args:
   *   actions: 누를 때 부를 함수들.
   *     reserve(글): 예약한다. 예약됐으면 true를 돌려준다.
   *     cancel(번호): 취소한다. undoCancel(): 방금 한 취소를 되돌린다.
   *     setTiming(번호, 속도): 속도를 바꾼다.
   *     retry(번호): 장면 문장을 다음 메시지에 다시 붙인다.
   *     promote(번호): 기다리는 장면을 한 칸 올린다. 첫째면 예약 장면이 된다.
   *     pick(글): 고른다. 보냈으면 true를 돌려준다. turnPage(±1): 쪽을 넘긴다. closeChoices(): 닫는다.
   *   getPlace: 시계 버튼을 놓을 자리 {x, y}를 돌려주는 함수. 놓을 곳이 없으면 null.
   *
   * Returns:
   *   {render, light, open}.
   *   open(): 패널을 연다.
   *   render(목록, 선택지, 알릴 말, 되돌릴 수 있는지): 패널 안을 다시 그린다. 선택지를 안 보는 중이면 null.
   *   light(): 시계에 빨간불을 켠다. 패널을 열면 꺼진다.
   */
  function startPanel(actions, getPlace) {
    const host = make("div");
    const shadow = host.attachShadow({ mode: "open" });
    shadow.append(make("style", "", CSS));
    const wrap = make("div", "wrap");
    const clock = make("button", "clock");
    clock.setAttribute("aria-label", "장면 예약");
    clock.innerHTML =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
    const box = make("div", "box");
    box.hidden = true;
    const input = make("input");
    input.placeholder = "보고 싶은 장면을 적어줘";
    input.setAttribute("aria-label", "보고 싶은 장면");
    const list = make("div");
    // ✕는 패널만 닫는다. 예약은 그대로 남는다.
    const head = make("div", "head");
    const title = make("div", "title");
    const hide = make("button", "hide", "✕");
    hide.setAttribute("aria-label", "패널 닫기");
    hide.onclick = () => (box.hidden = true);
    head.append(title, hide);
    box.append(head, input, list);
    wrap.append(box, clock);
    shadow.append(wrap);
    document.body.append(host);

    clock.onclick = () => {
      box.hidden = !box.hidden;
      clock.classList.remove("new");
      if (!box.hidden && !input.classList.contains("next")) input.focus();
    };
    input.onkeydown = (event) => {
      if (event.key === "Escape") box.hidden = true;
      // 한글을 조합하는 중의 Enter는 글자를 확정하는 것이라 예약하지 않는다.
      if (event.key !== "Enter" || event.isComposing) return;
      if (actions.reserve(input.value)) input.value = "";
    };

    // 제타 입력창은 글이 길어지면 커지고 화면에 따라 사라지기도 해서, 자리를 계속 맞춘다.
    const move = () => {
      const place = getPlace();
      host.style.display = place ? "block" : "none";
      if (!place) return;
      host.style.left = place.x + "px";
      host.style.top = place.y + "px";
    };
    move();
    setInterval(move, CONFIG.PANEL_MOVE_MS);

    /** 고른 말이 보내졌으면 답이 보이게 패널을 닫는다. 못 보냈으면 안내를 읽게 열어둔다. */
    const pick = async (text) => {
      if (await actions.pick(text)) box.hidden = true;
    };

    /** 장면이 나왔다고 시계에 빨간불을 켠다. 패널이 열려 있으면 이미 보고 있으니 안 켠다. */
    function light() {
      if (box.hidden) clock.classList.add("new");
    }

    /** 패널을 연다. ⚡무료를 눌렀을 때 선택지를 바로 보여주려고 main.js가 부른다. */
    function open() {
      box.hidden = false;
      clock.classList.remove("new");
    }

    function render(items, ask, notice, canUndo) {
      clock.classList.toggle("waiting", items.length > 0);
      // 예약이 있으면 그 장면이 먼저 보이게 입력칸을 아래로 내린다. 선택지를 보는 중엔 고르는 데 방해되지 않게 숨긴다.
      const waiting = items.length > 0;
      input.classList.toggle("next", waiting);
      input.placeholder = waiting ? "다음 장면도 예약하기" : "보고 싶은 장면을 적어줘";
      input.hidden = !!ask;
      // 자리가 바뀔 때만 옮긴다. 그릴 때마다 옮기면 적던 중에 커서가 빠진다.
      const bottom = waiting ? input : list;
      if (box.lastChild !== bottom) box.append(bottom);
      list.replaceChildren();
      if (notice) list.append(make("div", "note", notice));
      // 맨 위 제목. 예약 장면(턴을 세는 것) 또는 방금 나온 장면이 위, 기다리는 장면이 아래다.
      title.textContent = !waiting ? "장면 예약" : items[0].waiting ? "기다리는 장면" : items[0].shownAt ? "방금 장면" : "예약 장면";
      if (canUndo) {
        const row = make("div", "note", "예약을 취소했어요.");
        const undo = make("button", "undo", "되돌리기");
        undo.onclick = () => actions.undoCancel();
        row.append(undo);
        list.append(row);
      }
      items.forEach((item, i) => {
        // 앞 칸과 종류가 바뀌는 곳에 작은 제목을 단다.
        const prev = items[i - 1];
        if (prev && item.waiting && !prev.waiting) list.append(make("div", "title wait", "기다리는 장면"));
        else if (prev && !item.waiting && !item.shownAt && prev.shownAt) list.append(make("div", "title wait", "예약 장면"));
        list.append(drawItem(item, actions));
        // 선택지는 ⚡무료를 눌러서 받는다(main.js의 onSuggest). 패널에는 따로 버튼을 두지 않는다.
      });
      if (ask) list.append(drawChoices(ask, { ...actions, pick }));
    }

    return { render, light, open };
  }

  root.SR_PANEL = { startPanel };
})(globalThis);
