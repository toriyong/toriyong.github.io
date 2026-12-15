# 작업 규칙

- 답변과 설명은 한국어로 간결하게.
- 파일 삭제나 구조를 크게 바꾸는 작업은 먼저 물어본다.
- 화면(`site/`)을 고칠 때는 `DESIGN.md`를 먼저 읽고 그 규칙을 따른다. 새 색·모서리·그림자를 임의로 만들지 않고 `style.css`의 `:root` 변수만 쓴다.
- AI 특유의 패턴 금지: 그라데이션, 이모지 아이콘, 카드 옆 색 강조선, 카드 속 카드, 알약 칩 남발. (목록은 DESIGN.md "쓰지 않는 것")
- 화면 문구는 사람이 쓴 것처럼 짧고 자연스럽게. 번역투·상투어 금지.

# 사이트 제약

- 순수 HTML/CSS/JS 정적 사이트(GitHub Pages). 빌드 도구·프레임워크(React, Tailwind, shadcn 등) 없음.
- CSP가 `'self'`만 허용한다. 외부 폰트·CDN·인라인 스크립트/스타일 금지.
- DOM에 데이터를 넣을 때는 `innerHTML` 대신 `common.js`의 `h()` / `textContent`를 쓴다.
- `/study/`는 비밀번호 보호(STUDY_PASSWORD), `/market/`은 공개.
- 비밀키는 코드에 넣지 않는다 (GitHub Secrets 사용).

# 확인 방법

```bash
python collect/market/dart_ipo.py --sample --out site/market/data/raw_ipo.json
python process/market/grade_ipo.py --raw site/market/data/raw_ipo.json --out site/market/data/ipo.json
python collect/secinfra/collect.py --sample --out site/security/data/secinfra.json
python -m http.server -d site 8000
python -m pytest -q tests
```

밝게·어둡게 두 테마와 모바일(390px) 폭에서 모두 확인한다.
