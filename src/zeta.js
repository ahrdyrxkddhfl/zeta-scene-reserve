// 제타 채팅 화면(frame.pingpong.ai)을 다루는 곳. 제타가 화면을 바꾸면 이 파일만 고친다.
// 무슨 문장을 붙일지는 모른다. main.js가 알려주는 문장을 붙여서 보내기만 한다.
(function (root) {
  const CONFIG = typeof module !== "undefined" && module.exports ? require("./config.js") : root.SR_CONFIG;

  // 제타 화면에서 찾을 것들의 이름. 2026-12-20에 실제 화면에서 확인했다.
  const OUTER_ORIGIN = "https://zeta-ai.io"; // 채팅 iframe을 담고 있는 바깥 페이지 주소
  const SELECTORS = {
    input: 'textarea[name="message"]',
    send: '[data-testid="chat-send-button"]',
    myText: ".bg-bubble-user .chat", // 내 말풍선(보라색) 안의 글
    message: "[data-key]", // 이름, 프로필 사진까지 포함한 메시지 한 칸
    myName: ".caption1", // 내 메시지 칸 안의 내 캐릭터 이름
    anyText: ".chat", // 말풍선과 지문의 글
    shownAnswer: ".swiper-slide-active", // 다시 생성한 답이 여러 개일 때 지금 보이는 답
    log: '[role="log"]', // 대화가 쌓이는 스크롤 영역
    deletePick: '[aria-label="Select delete start point"]', // 삭제 화면에서 메시지 칸마다 덮인 투명 버튼
    redo: '[aria-label="Regenerate with a request"]', // 마법봉. 같은 줄의 맨 끝 버튼이 ↺ 또는 ›다
    suggest: '[aria-label="Suggested replies"]', // 입력창 왼쪽 ⚡무료. 누르면 제타가 다음 말을 추천한다(12/21 화면 구조에서 확인)
  };

  // 확장이 보내기를 대신 누르는 동안만 true. 이게 없으면 우리가 누른 것도 다시 가로채서 끝없이 돈다.
  let sendingByUs = false;

  /**
   * 유저 글과 붙일 문장을 하나로 합친다.
   * 부르는 곳: sendWithLine.
   *
   * Args:
   *   text: 유저가 쓴 글. 빈칸일 수 있다.
   *   line: 붙일 문장.
   *
   * Returns:
   *   합친 글. 유저 글이 비었으면 문장만.
   */
  function joinLine(text, line) {
    return text.trim() ? text + CONFIG.LINE_JOIN + line : line;
  }

  /**
   * 입력창의 글을 바꾼다.
   * 부르는 곳: sendWithLine.
   *
   * Args:
   *   input: 제타 입력창.
   *   text: 새로 넣을 글.
   */
  function setInputText(input, text) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    setter.call(input, text);
    // 글자만 바꾸면 제타가 모른다. 유저가 타자를 친 것처럼 "글이 바뀌었다"는 신호를 보낸다.
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  /**
   * 문장을 붙인 다음 보내기 버튼을 대신 누른다. 보내지지 않았으면 유저 글로 되돌린다.
   * 부르는 곳: watchSend.
   *
   * Args:
   *   input: 제타 입력창.
   *   line: 붙일 문장.
   *   onFail: 보내기에 실패했을 때 부를 함수. 센 턴을 되돌리는 데 쓴다.
   */
  function sendWithLine(input, line, onFail) {
    const original = input.value;
    const joined = joinLine(original, line);
    setInputText(input, joined);

    // 제타가 바뀐 글을 받아들인 다음에 누르려고 한 박자 늦춘다.
    setTimeout(() => {
      const button = document.querySelector(SELECTORS.send);
      sendingByUs = true;
      if (button) button.click();
      sendingByUs = false;
    }, 0);

    // 보내졌으면 입력창이 비어 있다. 우리가 넣은 글이 그대로면 실패로 본다.
    setTimeout(() => {
      const now = document.querySelector(SELECTORS.input);
      if (!now || now.value !== joined) return;
      setInputText(now, original);
      onFail();
    }, CONFIG.SEND_TIMEOUT_MS);
  }

  /** 이 이벤트가 "보내기"인지 본다. 보내기 버튼 클릭이거나, 입력창에서 누른 Enter면 true. */
  function isSend(event) {
    if (event.type === "click") {
      const button = event.target.closest(SELECTORS.send);
      return !!button && !button.disabled;
    }
    // 한글을 조합하는 중의 Enter는 글자를 확정하는 것이고, Shift+Enter는 줄바꿈이다.
    return event.key === "Enter" && !event.shiftKey && !event.isComposing && event.target.matches(SELECTORS.input);
  }

  /**
   * 유저가 보낼 때마다 알아채서, 붙일 문장이 있으면 붙여 보낸다.
   * 부르는 곳: main.js가 시작할 때 한 번.
   *
   * Args:
   *   getLine: 보낼 때마다 부르는 함수. 이번 턴에 붙일 문장을 돌려준다. 없으면 null.
   *   onFail: 보내기에 실패했을 때 부르는 함수.
   */
  function watchSend(getLine, onFail) {
    const handle = (event) => {
      if (sendingByUs || !isSend(event)) return;
      const input = document.querySelector(SELECTORS.input);
      if (!input) return;
      const line = getLine();
      if (!line) return; // 붙일 게 없으면 손대지 않는다. 제타가 원래대로 보낸다.
      event.preventDefault();
      event.stopImmediatePropagation();
      sendWithLine(input, line, onFail);
    };
    // 마지막 true: 제타보다 우리가 먼저 알아채게 한다.
    document.addEventListener("click", handle, true);
    document.addEventListener("keydown", handle, true);
  }

  /**
   * ⚡무료(제타 추천) 버튼을 누르는 순간을 가로챈다. 예약이 있으면 제타 추천 대신 우리 선택지를 띄운다.
   * 부르는 곳: main.js가 시작할 때 한 번.
   *
   * Args:
   *   onSuggest: 무료를 누를 때마다 부르는 함수. 우리가 맡았으면 true, 제타에게 그대로 맡기려면 false를 돌려준다.
   */
  function watchSuggest(onSuggest) {
    document.addEventListener(
      "click",
      (event) => {
        if (!event.target.closest || !event.target.closest(SELECTORS.suggest)) return;
        if (!onSuggest()) return; // 예약이 없으면 제타 추천이 원래대로 뜬다.
        event.preventDefault();
        event.stopImmediatePropagation();
      },
      true, // 제타보다 먼저 알아채야 제타 추천 창이 안 뜬다.
    );
  }

  /**
   * 말풍선 글의 끝에서 확장이 붙인 문장을 찾아 뗀다.
   * 부르는 곳: hideLines.
   *
   * Args:
   *   text: 말풍선에 보이는 글.
   *   lines: 확장이 붙여 보낸 문장들.
   *
   * Returns:
   *   유저가 쓴 글만 남긴 것. 붙인 문장이 없으면 null.
   */
  function cutLine(text, lines) {
    const shown = text.trimEnd();
    for (const line of lines) {
      const plain = line.replace(/\*/g, ""); // 제타는 *지문*의 별표를 빼고 기울여서 보여준다.
      if (shown.endsWith(plain)) return shown.slice(0, -plain.length).trimEnd();
    }
    return null;
  }

  /**
   * 화면에 있는 내 말풍선에서 붙인 문장을 가린다. 제타에 보내진 글은 그대로다.
   * 부르는 곳: watchBubbles. 화면이 바뀔 때마다.
   *
   * Args:
   *   lines: 확장이 붙여 보낸 문장들.
   */
  function hideLines(lines) {
    for (const bubble of document.querySelectorAll(SELECTORS.myText)) {
      const rest = cutLine(bubble.textContent, lines);
      if (rest === null) continue;
      // 글이 여러 조각(보통 글, 기울인 지문)으로 나뉘어 있어서, 앞에서부터 유저 글 길이만큼만 남긴다.
      // 조각을 지우면 제타가 화면을 다시 그릴 때 오류가 날 수 있어서, 조각은 두고 글자만 비운다.
      let keep = rest.length;
      const walker = document.createTreeWalker(bubble, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const length = node.nodeValue.length;
        if (length > keep) node.nodeValue = node.nodeValue.slice(0, keep);
        keep = Math.max(0, keep - length);
      }
      // 빈칸으로 보낸 턴이면 남는 글이 없다. 텅 빈 말풍선 대신 메시지 칸을 통째로 가린다.
      if (!rest) bubble.closest(SELECTORS.message).style.display = "none";
    }
  }

  /**
   * 화면이 바뀔 때마다 붙인 문장을 가린다. 제타는 스크롤할 때도 말풍선을 새로 그려서 계속 지켜봐야 한다.
   * 부르는 곳: main.js가 시작할 때 한 번.
   *
   * Args:
   *   getLines: 지금까지 붙여 보낸 문장들을 돌려주는 함수.
   *   isAsk: 말풍선 글이 선택지를 부탁한 글인지 알려주는 함수.
   *
   * Returns:
   *   지금 바로 한 번 더 가리는 함수. 저장한 예약을 늦게 불러왔을 때 쓴다.
   */
  function watchBubbles(getLines, isAsk) {
    const hide = () => {
      hideLines(getLines());
      hideAsks(isAsk);
    };
    new MutationObserver(hide).observe(document.body, { childList: true, subtree: true, characterData: true });
    hide();
    return hide;
  }

  /**
   * 시계 버튼을 놓을 자리를 정한다. 입력창 바로 위, "스냅샷"과 "에피소드 변경" 사이의 빈 곳이다.
   * 부르는 곳: panel.js가 자리를 맞출 때마다.
   *
   * Returns:
   *   {x: 버튼의 가운데, y: 버튼의 위쪽}. 입력창이 없거나 위로 스크롤했으면 null.
   */
  function panelPlace() {
    // 위로 스크롤하면 제타 버튼 줄이 숨으니 시계도 같이 숨긴다. 맨 아래가 0이고 올라갈수록 음수다.
    const log = document.querySelector(SELECTORS.log);
    if (log && Math.abs(log.scrollTop) > 60) return null;
    const input = document.querySelector(SELECTORS.input);
    const rect = input && input.getBoundingClientRect();
    if (!rect || !rect.width) return null;
    return { x: rect.left + rect.width * CONFIG.PANEL_SIDE, y: rect.top - CONFIG.PANEL_ABOVE_INPUT };
  }

  /** ms 동안 기다린다. */
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

  /**
   * 조건이 맞을 때까지 되풀이해서 본다.
   * 부르는 곳: deleteAsk.
   *
   * Args:
   *   check: 찾으면 값을, 못 찾으면 거짓인 값을 돌려주는 함수.
   *
   * Returns:
   *   check가 돌려준 값. DELETE_WAIT_MS가 지나도 없으면 null.
   */
  async function waitFor(check) {
    const end = Date.now() + CONFIG.DELETE_WAIT_MS;
    while (Date.now() < end) {
      const found = check();
      if (found) return found;
      await sleep(50);
    }
    return null;
  }

  /**
   * 이 칸이 내가 보낸 메시지면 그 글을 찾는다.
   * 제타가 답 안에 내 캐릭터의 보라색 말풍선을 쓸 때가 있어서, 보라색인지만 보면 답을 내 글로 착각한다.
   * 부르는 곳: myName, findAsk, hideAsks.
   *
   * Args:
   *   message: 메시지 한 칸.
   *
   * Returns:
   *   내 글이 들어 있는 요소. 제타의 답이면 null.
   */
  function myBubble(message) {
    if (!message || message.querySelector(SELECTORS.shownAnswer)) return null; // 넘겨 보는 칸은 답에만 있다
    const texts = message.querySelectorAll(SELECTORS.anyText);
    // 내 메시지는 말풍선이 하나뿐이다. 답은 지문과 말풍선이 여러 개 섞인다.
    return texts.length === 1 && texts[0].matches(SELECTORS.myText) ? texts[0] : null;
  }

  /** 내 캐릭터 이름을 화면에서 읽는다. 아직 보낸 메시지가 없으면 "내 캐릭터". */
  function myName() {
    const mine = messagesInOrder().findLast(myBubble);
    const name = mine?.querySelector(SELECTORS.myName);
    return (name && name.textContent.trim()) || "내 캐릭터";
  }

  /**
   * 화면에 그려진 메시지 칸을 대화 순서대로 돌려준다.
   * 제타는 그린 순서와 대화 순서가 다를 수 있어서 화면 위치로 줄을 세운다.
   */
  function messagesInOrder() {
    return [...document.querySelectorAll(SELECTORS.message)].sort(
      (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top
    );
  }

  /**
   * 맨 끝에 있는 부탁 글과 그 답을 찾는다.
   * 부르는 곳: waitAnswer, deleteAsk.
   *
   * Args:
   *   ask: 확장이 보낸 부탁 글.
   *
   * Returns:
   *   {bubble: 부탁 글, answer: 답 칸(아직 없으면 null)}.
   *   마지막 내 글이 부탁 글과 다르거나, 답 뒤에 다른 메시지가 더 있으면 null.
   */
  function findAsk(ask) {
    const list = messagesInOrder();
    const at = list.findLastIndex(myBubble);
    if (at < 0 || list.length - at > 2) return null;
    const bubble = myBubble(list[at]);
    if (bubble.textContent.trim() !== ask) return null;
    return { bubble, answer: list[at + 1] || null };
  }

  /**
   * 기울인 글과 굵은 글을 *지문* 모양으로 되돌린다. 줄마다 따로 감싸야 번호 줄과 안 섞인다.
   * 부르는 곳: toText.
   */
  function toNarration(text) {
    return text
      .split("\n")
      .map((line) => {
        const body = line.trim();
        // 번호만 있거나 대사(따옴표)면 감싸지 않는다.
        if (!body || /^[1-9](번)?[.):]?$/.test(body) || /^["“]/.test(body)) return line;
        return "*" + body + "* ";
      })
      .join("\n");
  }

  /**
   * 화면의 글을 읽는다. 지문은 *별표*로 감싸고, 문단과 번호 목록은 줄을 나눈다.
   * 부르는 곳: readAnswer.
   *
   * Args:
   *   root: 글이 들어 있는 요소.
   *
   * Returns:
   *   읽은 글.
   */
  function toText(root) {
    let out = "";
    // 글이 줄바꿈 count개로 끝나게 맞춘다. 이미 있으면 더하지 않는다.
    const breakLine = (count) => {
      if (!out) return;
      while (!out.endsWith("\n".repeat(count))) out += "\n";
    };
    const visit = (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        // 제타가 짝이 안 맞는 별표를 글자로 흘릴 때가 있다. 남기면 그 뒤의 지문과 대사가 뒤집힌다.
        out += node.nodeValue.replaceAll("*", "");
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || ["svg", "STYLE", "SCRIPT"].includes(node.tagName)) return;
      const tag = node.tagName;
      if (tag === "BR") out += "\n";
      else if (tag === "EM" || tag === "STRONG") out += toNarration(toTextInside(node));
      else if (tag === "P") {
        breakLine(node.closest("li") ? 1 : 2);
        node.childNodes.forEach(visit);
        breakLine(node.closest("li") ? 1 : 2);
      } else if (["DIV", "LI", "OL", "UL"].includes(tag)) {
        breakLine(1);
        // 목록의 번호는 브라우저가 그려주는 것이라 글에는 없을 수 있다. 없으면 붙인다.
        if (tag === "LI" && !/^\s*[1-9]\s*[.)]/.test(node.textContent)) {
          out += [...node.parentElement.children].indexOf(node) + 1 + ". ";
        }
        node.childNodes.forEach(visit);
        breakLine(1);
      } else node.childNodes.forEach(visit);
    };
    root.childNodes.forEach(visit);
    return out;
  }

  /** 지문 안쪽의 글을 읽는다. 줄바꿈(br)만 살린다. 부르는 곳: toText. */
  function toTextInside(node) {
    return [...node.childNodes]
      .map((n) => (n.nodeType === Node.TEXT_NODE ? n.nodeValue.replaceAll("*", "") : n.tagName === "BR" ? "\n" : toTextInside(n)))
      .join("");
  }

  /** 답 칸에서 지금 보이는 답의 글을 읽는다. 부르는 곳: waitAnswer, redoAnswer. */
  function readAnswer(answer) {
    if (!answer) return "";
    const shown = answer.querySelector(SELECTORS.shownAnswer) || answer;
    // 선택지 3개를 내 캐릭터 말풍선 3개로 썼으면, 그 말풍선이 곧 선택지다.
    const mine = [...shown.querySelectorAll(SELECTORS.myText)];
    if (mine.length === 3) return mine.map((b, i) => i + 1 + ". " + toText(b).replace(/\s+/g, " ").trim()).join("\n");
    return [...shown.querySelectorAll(SELECTORS.anyText)].map(toText).join("\n\n").trim();
  }

  /**
   * 제타가 답을 다 쓸 때까지 기다렸다가 선택지를 읽는다.
   * 부르는 곳: askZeta, redoAnswer.
   *
   * Args:
   *   ask: 보낸 부탁 글.
   *   oldText: 다시 생성하기 전의 답. 이 글이 그대로면 아직 새 답이 아니다. 처음이면 "".
   *   readChoices: 답에서 선택지를 뽑는 함수. 못 뽑으면 null을 돌려준다.
   *
   * Returns:
   *   선택지 3개. 못 받았으면 null.
   */
  async function waitAnswer(ask, oldText, readChoices) {
    const start = Date.now();
    let last = "";
    let stillSince = start;
    while (Date.now() - start < CONFIG.ANSWER_TIMEOUT_MS) {
      await sleep(CONFIG.ANSWER_CHECK_MS);
      const text = readAnswer(findAsk(ask)?.answer);
      if (text !== last) {
        last = text;
        stillSince = Date.now();
      }
      if (!text || text === oldText) continue;
      const still = Date.now() - stillSince;
      const choices = readChoices(text);
      if (choices && still >= CONFIG.ANSWER_STILL_MS) return choices;
      if (!choices && still >= CONFIG.ANSWER_FAIL_MS) break;
    }
    // 왜 못 읽었는지 나중에 볼 수 있게 개발자 도구(F12)의 Console에만 남긴다.
    // warn으로 남기면 크롬 확장 화면에 빨간 "오류" 버튼이 떠서 고장 난 것처럼 보인다.
    console.log("[장면 예약] 선택지를 못 읽은 답:", last || "(글이 없음)");
    return null;
  }

  /**
   * 유저가 보낸 말에 제타가 답을 다 쓸 때까지 기다린다.
   * 부르는 곳: main.js(장면 문장을 붙여 보낼 때). 보내기 직전에 불러야 한다.
   *
   * Returns:
   *   답이 다 왔으면 true. 너무 오래 안 오면 false.
   */
  async function waitReply() {
    const read = () => {
      const message = messagesInOrder().at(-1);
      return myBubble(message) ? "" : readAnswer(message);
    };
    const oldText = read(); // 보내기 전의 마지막 답. 이것과 달라져야 새 답이다.
    const start = Date.now();
    let last = "";
    let stillSince = start;
    while (Date.now() - start < CONFIG.ANSWER_TIMEOUT_MS) {
      await sleep(CONFIG.ANSWER_CHECK_MS);
      const text = read();
      if (text !== last) {
        last = text;
        stillSince = Date.now();
      }
      if (text && text !== oldText && Date.now() - stillSince >= CONFIG.ANSWER_STILL_MS) return true;
    }
    return false;
  }

  /**
   * 부탁 글을 제타에 보내고 선택지를 받는다. 유저가 쓰던 글은 입력창에 되돌려놓는다.
   * 부르는 곳: main.js(⚡무료를 누르면).
   *
   * Returns:
   *   {sent: 보내졌는지, choices: 선택지 3개 또는 null}.
   */
  async function askZeta(ask, readChoices) {
    const input = document.querySelector(SELECTORS.input);
    if (!input) return { sent: false, choices: null };
    // 전에 못 지운 똑같은 부탁이 맨 끝에 남아 있으면 또 보내지 않고 그 답을 읽는다.
    if (findAsk(ask)?.answer) return { sent: true, choices: await waitAnswer(ask, "", readChoices) };
    const draft = input.value;
    setInputText(input, ask);
    await sleep(50);
    const button = document.querySelector(SELECTORS.send);
    // 우리가 누른 것이라고 표시해서, 이 글은 턴으로 세지 않고 장면 문장도 안 붙게 한다.
    sendingByUs = true;
    if (button) button.click();
    sendingByUs = false;
    const sent = await waitFor(() => document.querySelector(SELECTORS.input)?.value !== ask);
    const now = document.querySelector(SELECTORS.input);
    if (now && (draft || !sent)) setInputText(now, draft);
    if (!sent) return { sent: false, choices: null };
    return { sent: true, choices: await waitAnswer(ask, "", readChoices) };
  }

  /**
   * 답을 다시 생성하게 하고 새 선택지를 받는다.
   * 부르는 곳: main.js(마지막 쪽에서 ›를 누르면).
   *
   * Returns:
   *   선택지 3개. 못 받았으면 null.
   */
  async function redoAnswer(ask, readChoices) {
    const found = findAsk(ask);
    const wand = found?.answer?.querySelector(SELECTORS.redo);
    if (!wand) return null;
    const oldText = readAnswer(found.answer);
    // 맨 끝 버튼이 처음엔 ↺, 한 번 다시 생성한 뒤엔 ›다. 마지막 답에서 ›를 누르면 새로 쓴다.
    [...wand.parentElement.querySelectorAll("button")].at(-1).click();
    return waitAnswer(ask, oldText, readChoices);
  }

  /** 글자가 똑같은 버튼이나 메뉴를 찾는다. 같은 글자가 여러 겹이면 가장 안쪽 것. 부르는 곳: deleteAsk. */
  function findByText(selector, text) {
    return [...document.querySelectorAll(selector)]
      .filter((el) => el.textContent.trim() === text && !el.closest(SELECTORS.message)) // 대화에 나온 같은 글자는 뺀다
      .at(-1);
  }

  /**
   * 삭제 화면에서 이 메시지 칸이 골라졌는지 본다. 부르는 곳: deleteAsk.
   * 칸마다 투명한 버튼이 덮여 있고, 골라진 칸의 버튼에만 보라색 옆줄이 생긴다.
   */
  function isPicked(message) {
    const cover = message.querySelector(SELECTORS.deletePick);
    return !!cover && parseFloat(getComputedStyle(cover).borderLeftWidth) > 0;
  }

  /**
   * 부탁 글과 그 답을 대화에서 지운다. 제타의 삭제는 고른 곳부터 끝까지 지우고 되돌릴 수 없다.
   * 그래서 조금이라도 확실하지 않으면 지우지 않는다.
   * 부르는 곳: main.js(선택지를 고르거나 닫으면).
   *
   * Args:
   *   ask: 보낸 부탁 글.
   *
   * Returns:
   *   "deleted": 지웠다. "kept": 안 지웠다(화면에서는 가려진다).
   *   "stopped": 삭제 화면까지 갔다가 멈췄다. 유저가 뒤로 가기를 눌러야 한다.
   */
  async function deleteAsk(ask) {
    const found = findAsk(ask);
    if (!found) return "kept";
    const rect = found.bubble.getBoundingClientRect();
    found.bubble.dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX: rect.left + 5, clientY: rect.top + 5 })
    );
    const menu = await waitFor(() => findByText("body *", "삭제"));
    if (!menu) return "kept";
    // 메뉴가 뜨는 사이에 유저가 다른 말을 보냈을 수 있어서 한 번 더 본다.
    if (!findAsk(ask)) return "kept";
    menu.click();

    const confirm = await waitFor(() => findByText("button", "대화 삭제"));
    if (!confirm) return "stopped";
    await sleep(300);
    // 골라진 칸이 부탁 글과 그 답뿐일 때만 지운다. 다른 글까지 골라졌으면 진짜 대화가 날아간다.
    const target = findAsk(ask);
    const picked = messagesInOrder().filter(isPicked);
    const allowed = target ? [target.bubble.closest(SELECTORS.message), target.answer] : [];
    if (!target || picked[0] !== allowed[0] || !picked.every((m) => allowed.includes(m))) return "stopped";
    confirm.click();

    // "정말로 삭제하시겠어요?" 창은 바깥 페이지에 떠서 여기선 못 누른다. outer.js에 눌러달라고 쪽지를 보낸다.
    window.top.postMessage({ type: "SR_PRESS_DELETE" }, OUTER_ORIGIN);
    // 대화 화면으로 돌아왔고 부탁 글이 없어졌는지까지 봐야 정말 지워진 것이다.
    const back = await waitFor(() => document.querySelector(SELECTORS.input) && messagesInOrder().length && !findAsk(ask));
    return back ? "deleted" : "stopped";
  }

  /**
   * 유저가 고른 선택지를 보낸다. 유저가 직접 보낸 것과 똑같이 턴을 세고 장면 문장도 붙는다.
   * 부르는 곳: main.js(선택지를 누르면).
   */
  async function sendText(text) {
    const input = document.querySelector(SELECTORS.input);
    if (!input) return;
    setInputText(input, text);
    await sleep(50);
    document.querySelector(SELECTORS.send)?.click();
  }

  /**
   * 부탁 글과 그 답을 화면에서 가린다. 지우기 전이거나 못 지웠을 때 유저에게 안 보이게 한다.
   * 부르는 곳: watchBubbles. 화면이 바뀔 때마다.
   *
   * Args:
   *   isAsk: 말풍선 글이 부탁 글인지 알려주는 함수.
   */
  function hideAsks(isAsk) {
    // 삭제 화면에서는 무엇을 지우는지 유저가 볼 수 있어야 하니 가리지 않는다.
    const deleting = !!document.querySelector(SELECTORS.deletePick);
    const list = messagesInOrder();
    list.forEach((message, i) => {
      const mine = myBubble(message);
      const before = myBubble(list[i - 1]);
      const hide = !deleting && (mine ? isAsk(mine.textContent) : !!before && isAsk(before.textContent));
      // 칸을 없애면 다시 생성 버튼과 삭제가 안 될 수 있어서, 자리는 두고 안 보이게만 한다.
      const value = hide ? "hidden" : "";
      if (message.style.visibility !== value) message.style.visibility = value;
    });
  }

  /**
   * 지금 어느 대화방인지 바깥 페이지(outer.js)에 물어보고, 방이 바뀔 때마다 알려준다.
   * 부르는 곳: main.js가 시작할 때 한 번.
   *
   * Args:
   *   onRoom: 방 번호를 받는 함수. 같은 번호가 또 올 수도 있다.
   */
  function watchRoom(onRoom) {
    // 바깥 페이지의 스크립트가 아직 안 켜졌을 수 있어서 답이 올 때까지 다시 묻는다.
    const ask = () => window.top.postMessage({ type: "SR_ASK_ROOM" }, OUTER_ORIGIN);
    const timer = setInterval(ask, CONFIG.ROOM_CHECK_MS);
    window.addEventListener("message", (event) => {
      if (event.origin !== OUTER_ORIGIN || event.data?.type !== "SR_ROOM") return;
      clearInterval(timer);
      onRoom(event.data.room);
    });
    ask();
  }

  const api = { watchRoom, joinLine, cutLine, watchSend, watchSuggest, watchBubbles, panelPlace, myName, waitReply, askZeta, redoAnswer, deleteAsk, sendText };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SR_ZETA = api;
})(globalThis);
