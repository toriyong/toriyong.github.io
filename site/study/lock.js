// 학습 페이지 잠금: data.enc.json(AES-256-GCM)을 비밀번호로 복호화한다.
// - 키 유도: PBKDF2-SHA256(반복 횟수·salt 는 파일에 기록) → AES-GCM 256
// - 같은 탭 안에서는 유도한 키를 sessionStorage 에 두어 단원 페이지로 이동해도 다시 묻지 않는다(탭을 닫으면 사라짐)
// - 비밀번호 자체는 어디에도 저장하지 않는다
(function () {
  "use strict";
  const { h, loadJson } = window.Hub;
  const KEY = "study:key";
  const enc = new TextEncoder();
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const toB64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const ss = {
    get() { try { return sessionStorage.getItem(KEY); } catch (e) { return null; } },
    set(v) { try { sessionStorage.setItem(KEY, v); } catch (e) { /* 저장 불가 환경 */ } },
    del() { try { sessionStorage.removeItem(KEY); } catch (e) { /* noop */ } },
  };

  async function deriveRaw(password, box) {
    const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
    return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: b64(box.salt), iterations: box.iter }, base, 256);
  }

  async function decrypt(raw, box) {
    const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64(box.iv), additionalData: enc.encode(box.aad || "") }, key, b64(box.ct));
    return JSON.parse(new TextDecoder().decode(plain));
  }

  // 캐시 키는 salt 와 함께 저장해, 재배포(salt 변경)·비밀번호 변경 후에는 자동으로 다시 묻는다
  async function tryCached(box) {
    const c = ss.get();
    if (!c) return null;
    const [salt, raw] = c.split(":");
    if (salt !== box.salt || !raw) { ss.del(); return null; }
    try { return await decrypt(b64(raw), box); } catch (e) { ss.del(); return null; }
  }

  function ask(box, mount) {
    return new Promise(resolve => {
      const input = h("input", { type: "password", id: "study-pw", autocomplete: "current-password", required: true, class: "pw-input", "aria-label": "비밀번호" });
      const msg = h("p", { class: "meta pw-msg", role: "status", "aria-live": "polite" });
      const btn = h("button", { type: "submit", class: "more", text: "열기" });
      let fails = 0;
      const form = h("form", { class: "panel pw-form" }, [
        h("h2", { text: "🔒 비밀번호가 필요한 페이지입니다" }),
        h("label", { for: "study-pw", class: "meta", text: "비밀번호" }),
        h("div", { class: "pw-row" }, [input, btn]),
        msg,
      ]);
      form.addEventListener("submit", async ev => {
        ev.preventDefault();
        btn.disabled = input.disabled = true;
        msg.textContent = "확인 중…";
        try {
          const raw = await deriveRaw(input.value, box);
          const data = await decrypt(raw, box);
          ss.set(`${box.salt}:${toB64(raw)}`);
          form.remove();
          resolve(data);
        } catch (e) {
          fails++;
          // 연속 실패 시 화면 입력만 늦춘다(오프라인 대입은 막지 못함 — 강한 비밀번호가 실제 방어선)
          const wait = Math.min(30, 2 ** Math.max(0, fails - 3));
          msg.textContent = fails > 3 ? `비밀번호가 틀렸습니다. ${wait}초 후 다시 시도하세요.` : "비밀번호가 틀렸습니다.";
          setTimeout(() => { btn.disabled = input.disabled = false; input.value = ""; input.focus(); }, fails > 3 ? wait * 1000 : 0);
        }
      });
      mount.replaceChildren(form);
      input.focus();
    });
  }

  // 화면 오른쪽 위 '잠그기' 버튼: 이 탭의 키를 지우고 첫 화면으로
  function lockButton(mount) {
    mount.append(h("p", { class: "meta pw-lock" }, h("button", { type: "button", class: "more", text: "🔒 잠그기",
      onclick: () => { ss.del(); location.reload(); } })));
  }

  async function load(url, mount) {
    if (!window.crypto || !crypto.subtle) throw new Error("이 브라우저는 암호 해제를 지원하지 않습니다 (HTTPS 필요)");
    const box = await loadJson(url);
    if (!box || box.v !== 1 || !box.ct) throw new Error("암호화 데이터 형식 오류");
    const data = (await tryCached(box)) || (await ask(box, mount));
    lockButton(mount);
    return data;
  }

  window.StudyLock = { load };
})();
