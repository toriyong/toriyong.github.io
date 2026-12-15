"""학습 페이지 데이터 빌드 (비밀번호 보호 — 암호화해서 배포).

- 입력: config/exams.yml(시험 일정) + config/study_log.yml(공부 기록) + 공부 계획(Secret STUDY_PLAN 의 YAML, 없으면 config/study.example.yml)
- 출력: site/study/data.enc.json (AES-256-GCM, 키는 Secret STUDY_PASSWORD 에서 PBKDF2-SHA256 로 유도)
  평문 data.json 은 만들지 않는다. STUDY_PASSWORD 가 없으면 데이터 파일을 아예 만들지 않는다(fail-closed).

사용: STUDY_PASSWORD=... python tools/build_study.py [--out site/study/data.enc.json]
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import sys
from datetime import date, datetime, timedelta, timezone

import yaml

KST = timezone(timedelta(hours=9))
PBKDF2_ITER = 600_000          # OWASP 2023 권장값(PBKDF2-HMAC-SHA256). 브라우저 쪽 lock.js 와 파일에 같이 기록된다.


def log(msg: str) -> None:
    print(f"[study] {msg}", file=sys.stderr)


def jsonable(o):
    """YAML 이 읽은 date 객체를 ISO 문자열로."""
    if isinstance(o, (date, datetime)):
        return o.isoformat()[:10]
    if isinstance(o, dict):
        return {k: jsonable(v) for k, v in o.items()}
    if isinstance(o, list):
        return [jsonable(v) for v in o]
    return o


def load_content(folder: str) -> dict:
    """content/study/*.yml → {시험 id: [단원...]}"""
    out = {}
    if not os.path.isdir(folder):
        return out
    for name in sorted(os.listdir(folder)):
        if name.endswith(".yml"):
            with open(os.path.join(folder, name), encoding="utf-8") as fp:
                d = yaml.safe_load(fp) or {}
            if d.get("exam"):
                out[d["exam"]] = d.get("units") or []
    # 단원별 설명(notes/*.yml)을 단원에 붙인다
    ndir = os.path.join(folder, "notes")
    if os.path.isdir(ndir):
        for name in sorted(os.listdir(ndir)):
            if name.endswith(".yml"):
                with open(os.path.join(ndir, name), encoding="utf-8") as fp:
                    d = yaml.safe_load(fp) or {}
                for u in out.get(d.get("notes_for"), []):
                    if u["id"] in (d.get("notes") or {}):
                        u["notes"] = d["notes"][u["id"]]
    return out


def load_log(path: str) -> list:
    """config/study_log.yml → [{date, exam, title, note, items}] (날짜순). 형식이 틀린 줄은 건너뛴다."""
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as fp:
        d = yaml.safe_load(fp) or {}
    out = []
    for row in d.get("log") or []:
        row = jsonable(dict(row or {}))
        if not row.get("date") or not row.get("exam") or not row.get("title"):
            log(f"공부 기록 형식 오류로 건너뜀: {row}")
            continue
        item = {k: str(row[k]) for k in ("date", "exam", "title", "note") if row.get(k)}
        if isinstance(row.get("items"), list):
            item["items"] = [str(x) for x in row["items"] if x]
        out.append(item)
    return sorted(out, key=lambda r: r["date"])


def encrypt(payload: dict, password: str) -> dict:
    """payload(JSON) → {v, kdf, iter, salt, iv, ct} (모두 base64). 브라우저 WebCrypto 로 복호화한다."""
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    salt, iv = os.urandom(16), os.urandom(12)
    key = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITER, dklen=32)
    plain = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    ct = AESGCM(key).encrypt(iv, plain, b"study:v1")   # AAD 로 용도 고정
    b64 = lambda b: base64.b64encode(b).decode("ascii")
    return {"v": 1, "kdf": "PBKDF2-SHA256", "iter": PBKDF2_ITER, "aad": "study:v1",
            "salt": b64(salt), "iv": b64(iv), "ct": b64(ct)}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--exams", default="config/exams.yml")
    ap.add_argument("--example", default="config/study.example.yml")
    ap.add_argument("--content", default="content/study")
    ap.add_argument("--log", default="config/study_log.yml")
    ap.add_argument("--out", default="site/study/data.enc.json")
    args = ap.parse_args()

    with open(args.exams, encoding="utf-8") as fp:
        exams = yaml.safe_load(fp) or {}
    plan_src = "secret"
    plan_text = os.environ.get("STUDY_PLAN", "").strip()
    if not plan_text:
        plan_src = "example"
        with open(args.example, encoding="utf-8") as fp:
            plan_text = fp.read()
    plan = yaml.safe_load(plan_text) or {}

    payload = jsonable({
        "updated_at": datetime.now(KST).strftime("%Y-%m-%dT%H:%M+09:00"),
        "plan_source": plan_src,
        "exams": exams.get("exams", []),
        "plan": plan,
        "content": load_content(args.content),
        "log": load_log(args.log),
    })

    password = os.environ.get("STUDY_PASSWORD", "")
    if not password:
        # 비밀번호가 없으면 평문으로 공개하지 않는다. 배포는 계속(다른 탭은 정상), 학습 페이지는 '데이터 없음' 표시.
        log("STUDY_PASSWORD 가 없어 학습 데이터를 배포하지 않습니다 (Settings → Secrets → Actions 에 등록하세요)")
        return 0
    if len(password) < 10:
        log("경고: STUDY_PASSWORD 가 10자 미만입니다. 오프라인 대입 공격에 약하니 더 길게 바꾸세요")

    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as fp:
        json.dump(encrypt(payload, password), fp)
    log(f"학습 데이터 암호화 생성(계획 출처: {plan_src}, 시험 {len(payload['exams'])}종) → {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
