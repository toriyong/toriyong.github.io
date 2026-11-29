// 학습 단원: ?u=단원id (&mode=quiz) · ?e=시험id&mode=all(전체 문제) · &mode=week(주간 복습) · 매개변수 없으면 단원 목록
(async function () {
  "use strict";
  const { h, loadJson } = window.Hub;
  const box = document.getElementById("unit");
  const q = new URLSearchParams(location.search);
  const NAME = { eis: "정보보안기사 실기", eip: "정보처리기사 실기", cka: "CKA" };
  const DONE = "study:unit:";
  const MEMO = "study:memo:";
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* noop */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* noop */ } },
  };

  let data;
  try {
    data = await loadJson("../data.json");
  } catch (e) {
    box.replaceChildren(h("p", { class: "meta", text: "학습 데이터를 불러오지 못했습니다." }));
    return;
  }
  const content = data.content || {};
  const all = Object.entries(content).flatMap(([exam, units]) => units.map((u, i) => ({ ...u, exam, idx: i })));

  const quizItem = (z, n) => h("li", { class: "quiz" }, [
    h("p", { class: "quiz-q" }, [h("span", { class: "quiz-n", text: `Q${n}` }), z.q]),
    z.code ? h("pre", { class: "code" }, h("code", { text: z.code.replace(/\n$/, "") })) : null,
    h("details", { class: "quiz-a" }, [h("summary", { text: "정답 보기" }), h("p", { text: z.a })]),
  ]);
  // 공부 기록(config/study_log.yml): 그날 실제로 공부한 내용을 패널로 보여 준다
  const logPanels = (exam, date) => (data.log || []).filter(r => r.exam === exam && r.date === date).map(r =>
    h("section", { class: "panel log-panel" }, [
      h("div", { class: "panel-head" }, [
        h("h2", { text: "✔ 공부 기록 (완료)" }),
        r.note ? h("a", { href: `../notes/?n=${encodeURIComponent(r.note)}`, text: "정리 노트 보기 →" }) : null,
      ]),
      h("p", { class: "log-title", text: r.title }),
      (r.items || []).length ? h("ul", { class: "points" }, r.items.map(t => h("li", { text: t }))) : null,
    ]));
  const toggleAll = open => document.querySelectorAll("details.quiz-a").forEach(d => { d.open = open; });
  const tools = () => h("div", { class: "unit-tools" }, [
    h("button", { type: "button", class: "more", text: "정답 모두 펼치기", onclick: () => toggleAll(true) }),
    h("button", { type: "button", class: "more", text: "모두 접기", onclick: () => toggleAll(false) }),
  ]);

  // ---------- 전체 문제 점검
  if (q.get("mode") === "all" && content[q.get("e")]) {
    const exam = q.get("e");
    let n = 0;
    document.title = `${NAME[exam]} 전체 문제 · toriyong`;
    box.replaceChildren(
      h("h1", { text: `${NAME[exam] || exam} · 전체 문제 점검` }),
      h("p", { class: "lead", text: "답을 가리고 먼저 써 본 뒤 정답을 확인하세요. 틀린 문제는 해당 단원으로 돌아가 다시 봅니다." }),
      tools(),
      ...content[exam].map(u => h("section", { class: "panel" }, [
        h("h2", null, h("a", { href: `?u=${u.id}`, text: `${u.id.split("-")[1]} ${u.title}` })),
        h("ol", { class: "quiz-list" }, (u.quiz || []).map(z => quizItem(z, ++n))),
      ])),
    );
    return;
  }

  // ---------- 주간 복습(토·일 한 묶음): 그 주에 공부한 단원의 핵심 정리 + 문제
  if (q.get("mode") === "week" && content[q.get("e")]) {
    const exam = q.get("e");
    const ids = (q.get("ids") || "").split(",");
    const units = content[exam].filter(x => ids.includes(x.id));
    const sat = /^\d{4}-\d{2}-\d{2}$/.test(q.get("w") || "") ? q.get("w") : "";
    const key = `study:week:${exam}:${sat}`;
    let n = 0;
    document.title = `${NAME[exam]} 주간 복습 · toriyong`;
    const note = h("textarea", { class: "note", rows: 5, placeholder: "예) Snort 옵션 순서가 헷갈림, IPsec 터널/전송 모드 다시 보기 …" });
    note.value = store.get(key) || "";
    note.addEventListener("input", () => store.set(key, note.value));
    box.replaceChildren(
      h("p", { class: "meta", text: `${NAME[exam] || exam}${sat ? " · " + sat + " 주말" : ""}` }),
      h("h1", { text: `주간 복습 · ${units.length}개 단원` }),
      h("section", { class: "panel" }, [h("h2", { text: "토·일 이틀 동안 할 일" }), h("ol", { class: "points" }, [
        "토요일: 자료를 보지 않고 아래 문제를 단원 순서대로 끝까지 풀고, 틀리거나 망설인 문제를 메모에 적는다.",
        "일요일: 메모에 적은 주제의 핵심 정리와 설명(단원 제목을 누르면 열림)을 다시 읽고, 틀린 문제만 한 번 더 푼다.",
        "다 끝나면 캘린더로 돌아가 '주간 복습'을 체크한다(토·일 한 번에 체크됨).",
      ].map(t => h("li", { text: t })))]),
      h("section", { class: "panel" }, [
        h("h2", { text: "헷갈린 것 메모" }),
        h("p", { class: "meta", text: "이 브라우저에만 저장됩니다(다른 기기와 동기화되지 않음)." }),
        note,
      ]),
      tools(),
      ...units.map(u => h("section", { class: "panel" }, [
        h("h2", null, h("a", { href: `?u=${u.id}`, text: `${u.id.split("-")[1]} ${u.title}` })),
        h("details", null, [h("summary", { text: "핵심 정리 펼치기" }), h("ul", { class: "points" }, u.points.map(p => h("li", { text: p })))]),
        h("ol", { class: "quiz-list" }, (u.quiz || []).map(z => quizItem(z, ++n))),
      ])),
    );
    return;
  }

  // ---------- 기출문제 풀이(시험 직전 2주): 기출 원문은 싣지 않고 풀이 절차·오답 메모·복습 단원만 제공
  if (q.get("mode") === "past" && content[q.get("e")]) {
    const exam = q.get("e");
    const d = Number(q.get("d")) || 1, of = Number(q.get("of")) || 12;
    const key = `study:past:${exam}:${d}`;
    document.title = `${NAME[exam]} 기출 풀이 ${d}일차 · toriyong`;
    const note = h("textarea", { class: "note", rows: 8, placeholder: "예) 2025년 2회 — 14문제 중 9개 정답. 틀린 것: Snort 옵션, IPsec 모드, 위험 처리 전략 …" });
    note.value = store.get(key) || "";
    note.addEventListener("input", () => store.set(key, note.value));
    const steps = [
      "오늘 풀 기출 회차를 정한다(최근 회차부터, 하루 1회차). 문제는 가지고 있는 기출 자료(구글 드라이브 02.공부 폴더)에서 꺼낸다.",
      "실제 시험처럼 시간을 재고, 자료를 보지 않고 답을 손으로 끝까지 쓴다.",
      "채점한 뒤 틀리거나 망설인 문제의 주제를 아래 메모에 적는다.",
      "그 주제의 단원(아래 목록)을 열어 핵심 정리와 연습문제를 다시 본다.",
      d >= of - 1 ? "마지막 이틀은 새 회차 대신 그동안의 오답 메모와 '전체 문제 점검'만 다시 본다." : "이틀 뒤 같은 회차의 틀린 문제만 다시 풀어 본다.",
    ];
    box.replaceChildren(
      h("p", { class: "meta", text: `${NAME[exam] || exam}${q.get("date") ? " · " + q.get("date") : ""}` }),
      h("h1", { text: `기출문제 풀이 ${d}일차 / ${of}` }),
      h("section", { class: "panel" }, [h("h2", { text: "오늘 할 일" }), h("ol", { class: "points" }, steps.map(t => h("li", { text: t })))]),
      ...logPanels(exam, q.get("date")),
      h("section", { class: "panel" }, [
        h("h2", { text: "오답 메모" }),
        h("p", { class: "meta", text: "이 브라우저에만 저장됩니다(다른 기기와 동기화되지 않음)." }),
        note,
      ]),
      h("section", { class: "panel" }, [
        h("div", { class: "panel-head" }, [h("h2", { text: "틀린 주제 복습" }), h("a", { href: `?e=${exam}&mode=all`, text: "전체 문제 점검 →" })]),
        h("ol", { class: "unit-list" }, content[exam].map(x => h("li", null, h("a", { href: `?u=${x.id}&mode=quiz`, text: x.title })))),
      ]),
    );
    return;
  }

  // ---------- 단원 보기
  const u = all.find(x => x.id === q.get("u"));
  if (u) {
    const list = content[u.exam];
    const prev = list[u.idx - 1], next = list[u.idx + 1];
    const quizFirst = q.get("mode") === "quiz";
    const done = () => store.get(DONE + u.id) === "1";
    document.title = `${u.title} · 학습 · toriyong`;
    const points = h("section", { class: "panel" }, [
      h("h2", { text: "핵심 정리" }),
      quizFirst ? h("details", null, [h("summary", { text: "핵심 정리 펼치기 (문제를 먼저 풀어 보세요)" }), h("ul", { class: "points" }, u.points.map(p => h("li", { text: p })))])
                : h("ul", { class: "points" }, u.points.map(p => h("li", { text: p }))),
    ]);
    const notes = (u.notes || []).length ? h("section", { class: "panel doc" }, [
      h("h2", { text: "설명" }),
      ...u.notes.flatMap(n => [
        n.h ? h("h3", { class: "doc-h", text: n.h }) : null,
        ...(n.p || []).map(t => h("p", { class: "doc-p", text: t })),
        n.code ? h("pre", { class: "code" }, h("code", { text: n.code.replace(/\n$/, "") })) : null,
      ]),
    ]) : null;
    const quiz = h("section", { class: "panel" }, [
      h("div", { class: "panel-head" }, [h("h2", { text: "연습문제" }), tools()]),
      h("ol", { class: "quiz-list" }, (u.quiz || []).map((z, i) => quizItem(z, i + 1))),
    ]);
    // ---- 내 메모 (이 브라우저에만 저장된다)
    const ta = h("textarea", { class: "memo-ta", rows: "8",
      placeholder: "공부하면서 적어 두세요. 입력하는 대로 이 브라우저에 저장됩니다." });
    ta.value = store.get(MEMO + u.id) || "";
    const memoState = h("span", { class: "meta", text: ta.value ? "저장됨" : "" });
    let timer = null;
    ta.addEventListener("input", () => {
      memoState.textContent = "입력 중…";
      clearTimeout(timer);
      timer = setTimeout(() => {
        ta.value.trim() ? store.set(MEMO + u.id, ta.value) : store.del(MEMO + u.id);
        memoState.textContent = ta.value.trim() ? "저장됨" : "";
      }, 400);
    });
    const dlBtn = h("button", { type: "button", class: "more", text: "이 시험 메모 전부 내려받기" });
    dlBtn.onclick = () => {
      const lines = [`# ${NAME[u.exam] || u.exam} 메모`, ""];
      let n = 0;
      for (const x of list) {
        const m = store.get(MEMO + x.id);
        if (!m) continue;
        n++; lines.push(`## ${x.title}`, "", m.trim(), "");
      }
      if (!n) { memoState.textContent = "내려받을 메모가 없습니다"; return; }
      const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/markdown" }));
      const a = h("a", { href: url, download: `${u.exam}-memo.md` });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    const memo = h("section", { class: "panel" }, [
      h("div", { class: "panel-head" }, [h("h2", { text: "내 메모" }), memoState]),
      ta,
      h("div", { class: "memo-foot" }, [
        h("span", { class: "meta", text: "이 브라우저에만 저장됩니다. 기기를 옮기거나 방문 기록을 지우면 사라지니, 중요한 내용은 내려받아 두세요." }),
        dlBtn,
      ]),
    ]);

    const doneBtn = h("button", { type: "button", class: "more" });
    const paint = () => { doneBtn.textContent = done() ? "✔ 이 단원 학습 완료 (취소)" : "이 단원 학습 완료로 표시"; };
    doneBtn.onclick = () => { done() ? store.del(DONE + u.id) : store.set(DONE + u.id, "1"); paint(); };
    paint();
    box.replaceChildren(
      h("p", { class: "meta", text: `${NAME[u.exam] || u.exam} · ${u.idx + 1} / ${list.length} 단원${quizFirst ? " · 문제 풀이 모드" : ""}` }),
      h("h1", { text: u.title }),
      ...(quizFirst ? [quiz, points, notes] : [notes, points, quiz]),
      memo,
      h("div", { class: "unit-nav" }, [
        prev ? h("a", { href: `?u=${prev.id}`, text: `← ${prev.title}` }) : h("span"),
        doneBtn,
        next ? h("a", { href: `?u=${next.id}`, text: `${next.title} →` }) : h("span"),
      ]),
    );
    return;
  }

  // ---------- 단원 목록
  document.title = "학습 단원 · toriyong";
  box.replaceChildren(
    h("h1", { text: "학습 단원" }),
    h("p", { class: "lead", text: "단원을 누르면 핵심 정리와 연습문제가 열립니다. 각 단원 아래에 메모를 적어 둘 수 있습니다." }),
    ...Object.entries(content).map(([exam, units]) => h("section", { class: "panel" }, [
      h("div", { class: "panel-head" }, [h("h2", { text: NAME[exam] || exam }), h("a", { href: `?e=${exam}&mode=all`, text: "전체 문제 점검 →" })]),
      h("ol", { class: "unit-list" }, units.map(x => h("li", null, [
        h("a", { href: `?u=${x.id}`, text: x.title }),
        h("span", { class: "meta", text: ` 정리 ${x.points.length} · 문제 ${(x.quiz || []).length}${store.get(MEMO + x.id) ? " · ✎ 메모" : ""}${store.get(DONE + x.id) === "1" ? " · ✔ 완료" : ""}` }),
      ]))),
    ])),
  );
})();
