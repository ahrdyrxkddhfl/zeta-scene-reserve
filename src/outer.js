// 바깥 페이지(zeta-ai.io)에서 도는 파일. 대화방 주소와 삭제 확인 창은 채팅 iframe이 아니라 여기에 있다.
// 다른 출처의 페이지끼리는 서로의 화면을 못 보므로, iframe의 zeta.js와 쪽지를 주고받는다.
(function () {
  const CONFIG = globalThis.SR_CONFIG;
  const CHAT_ORIGIN = "https://frame.pingpong.ai"; // 쪽지를 받아줄 주소. 다른 곳에서 온 쪽지는 무시한다.
  const DIALOG_TEXT = "정말로 삭제하시겠어요?";
  const BUTTON_TEXT = "삭제하기";

  /**
   * 화면에 떠 있는 삭제 확인 창의 "삭제하기" 버튼을 찾는다.
   * 부르는 곳: pressDelete.
   *
   * Returns:
   *   버튼. 확인 창이 없으면 undefined.
   */
  function findDeleteButton() {
    return [...document.querySelectorAll("button")].find((button) => {
      if (button.textContent.trim() !== BUTTON_TEXT) return false;
      // 글자만 같은 다른 버튼을 누르지 않게, 가까운 바깥 칸에 확인 문구가 있는지도 본다.
      let box = button.parentElement;
      for (let i = 0; box && i < 4; i++, box = box.parentElement) {
        if (box.textContent.includes(DIALOG_TEXT)) return true;
      }
      return false;
    });
  }

  /** 확인 창이 뜰 때까지 기다렸다가 "삭제하기"를 한 번 누른다. 부르는 곳: 아래 message. */
  async function pressDelete() {
    const end = Date.now() + CONFIG.DELETE_WAIT_MS;
    while (Date.now() < end) {
      const button = findDeleteButton();
      if (button) return button.click();
      await new Promise((done) => setTimeout(done, 50));
    }
  }

  let chat = null; // 방 번호를 물어본 채팅 iframe. 방이 바뀌면 여기로 알려준다.
  let sentRoom = null; // 마지막으로 알려준 방 번호.

  /** 지금 주소(zeta-ai.io/ko/rooms/방번호)에서 방 번호를 읽어 iframe에 알려준다. */
  function tellRoom() {
    const room = location.pathname.match(/\/rooms\/([^/]+)/)?.[1];
    if (!chat || !room) return;
    sentRoom = room;
    chat.postMessage({ type: "SR_ROOM", room }, CHAT_ORIGIN);
  }

  window.addEventListener("message", (event) => {
    if (event.origin !== CHAT_ORIGIN) return;
    // zeta.js의 deleteAsk가 "지워도 된다"고 확인을 끝낸 뒤에만 이 쪽지를 보낸다.
    if (event.data?.type === "SR_PRESS_DELETE") pressDelete();
    if (event.data?.type === "SR_ASK_ROOM") {
      chat = event.source;
      tellRoom();
    }
  });

  // 제타는 새로고침 없이 다른 방으로 옮겨갈 수 있어서, 주소가 바뀌는지 계속 본다.
  setInterval(() => {
    if (chat && !location.pathname.includes("/rooms/" + sentRoom)) tellRoom();
  }, CONFIG.ROOM_CHECK_MS);
})();
