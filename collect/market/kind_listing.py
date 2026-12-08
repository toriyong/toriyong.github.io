"""KRX KIND 에서 공모주 상장일·시장을 가져온다.

- '신규상장기업현황': 이미 상장한 종목의 실제 상장일 (상장 당일 이후에만 올라온다)
- '공모기업현황': 청약 중·상장 대기 종목의 상장예정일 (상장주선인 제공 자료)

DART에는 상장일이 없고, 상장하면 corp_cls 가 E(비상장)에서 K/Y 등으로 바뀌어
IPO 후보 목록에서 빠진다. KIND 목록으로 상장일을 붙이고, 상장 후에도 목록에 남긴다.
신규상장 목록만 쓰면 '상장 대기' 종목은 상장일이 비므로 공모기업현황의 예정일로 채운다.
공개 웹 화면(로그인 불필요)의 목록 조회 요청을 그대로 쓴다.
"""
from __future__ import annotations

import html
import re
import sys
from datetime import date, timedelta

import requests

BASE = "https://kind.krx.co.kr"
UA = "Mozilla/5.0 (toriyong.github.io data collector)"
ROW = re.compile(r"<tr[^>]*fnDetailView\('([^']*)'[^>]*>(.*?)</tr>", re.S)
CELL = re.compile(r"<td[^>]*>(.*?)</td>", re.S)
MARKET = {"코스닥": "코스닥", "유가증권": "코스피", "코넥스": "코넥스"}


def norm_name(s: str) -> str:
    """회사명 비교용: 공백·법인 표기·괄호·특수문자 제거, 소문자."""
    s = html.unescape(s or "")
    s = re.sub(r"\(주\)|㈜|주식회사|\(유\)|유한회사", "", s)
    s = re.sub(r"(?i)\b(co\.?,?\s*ltd\.?|inc\.?|corp\.?|corporation|limited)\b", "", s)
    return re.sub(r"[^0-9a-z가-힣]", "", s.lower())


def fetch_new_listings(days_back: int = 90, days_ahead: int = 30, timeout: int = 30) -> list[dict]:
    s = _session(timeout)
    main = f"{BASE}/listinvstg/listingcompany.do?method=searchListingTypeMain"
    s.get(main, timeout=timeout)
    today = date.today()
    out: list[dict] = []
    page = 1
    while page <= 10:
        r = s.post(f"{BASE}/listinvstg/listingcompany.do", timeout=timeout, headers={"Referer": main, "X-Requested-With": "XMLHttpRequest"}, data={
            "method": "searchListingTypeSub", "forward": "listingtype_sub",
            "currentPageSize": "100", "pageIndex": str(page), "orderMode": "1", "orderStat": "D",
            "searchMode": "", "searchCodeType": "", "repIsuSrtCd": "", "isurCd": "", "searchCorpName": "",
            "marketType": "", "country": "", "detailMarket": "",
            "fromDate": (today - timedelta(days=days_back)).isoformat(),
            "toDate": (today + timedelta(days=days_ahead)).isoformat(),
            "secuGrpArrStr": "0|ST|FS|MF|SC|RT|IF|DR|", "listTypeArrStr": "01|", "choicTypeArrStr": "",
        })
        r.raise_for_status()
        rows = ROW.findall(r.text)
        for isur, body in rows:
            cells = CELL.findall(body)
            if len(cells) < 7:
                continue
            first = cells[0]
            name = re.search(r'title="([^"]*)"', body)
            alt = re.search(r"alt='([^']*)'", first) or re.search(r'alt="([^"]*)"', first)
            text = lambda c: html.unescape(re.sub(r"<[^>]+>", " ", c)).strip()
            d = text(cells[1])
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", d):
                continue
            out.append({
                "name": html.unescape(name.group(1)).strip() if name else text(first),
                "listing_date": d,
                "market": MARKET.get(alt.group(1) if alt else "", alt.group(1) if alt else None),
                "listing_type": text(cells[2]),
                "industry": text(cells[4]),
                "underwriter": text(cells[6]),
                "isur_cd": isur,
            })
        total = re.search(r"전체\s*<em>(\d+)</em>", r.text)
        if not rows or not total or page * 100 >= int(total.group(1)):
            break
        page += 1
    return out


def _session(timeout: int) -> requests.Session:
    s = requests.Session()
    s.headers["User-Agent"] = UA
    s.get(f"{BASE}/main.do?method=loadInitPage&scrnmode=1", timeout=timeout)          # 세션 쿠키
    return s


def parse_pubofr_rows(page_html: str) -> list[dict]:
    """공모기업현황 목록 HTML → [{name, listing_date(예정), market, underwriter, sub_end}]
    열 순서: 회사명 · 신고서제출일 · 수요예측 · 청약 · 납입일 · 확정공모가 · 공모금액 · 상장예정일 · 주선인"""
    text = lambda c: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", c))).strip()
    out = []
    for _isur, body in ROW.findall(page_html):
        cells = CELL.findall(body)
        if len(cells) < 9:
            continue
        d = text(cells[7])
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", d):        # '-' = 아직 예정일 없음
            continue
        name = re.search(r'title="([^"]*)"', body)
        alt = re.search(r"alt='([^']*)'", cells[0]) or re.search(r'alt="([^"]*)"', cells[0])
        subs = re.findall(r"\d{4}-\d{2}-\d{2}", text(cells[3]))
        out.append({
            "name": html.unescape(name.group(1)).strip() if name else text(cells[0]),
            "listing_date": d,
            "market": MARKET.get(alt.group(1) if alt else "", alt.group(1) if alt else None),
            "underwriter": text(cells[8]),
            "sub_end": subs[-1] if subs else None,
            "scheduled": True,
        })
    return out


def fetch_scheduled_listings(days_back: int = 180, timeout: int = 30) -> list[dict]:
    """KIND '공모기업현황'(신고서 제출일 기준 최근 days_back 일)에서 상장예정일을 가져온다."""
    s = _session(timeout)
    main = f"{BASE}/listinvstg/pubofrprogcom.do?method=searchPubofrProgComMain"
    s.get(main, timeout=timeout)
    today = date.today()
    out: list[dict] = []
    page = 1
    while page <= 10:
        r = s.post(f"{BASE}/listinvstg/pubofrprogcom.do", timeout=timeout,
                   headers={"Referer": main, "X-Requested-With": "XMLHttpRequest"}, data={
            "method": "searchPubofrProgComSub", "forward": "pubofrprogcom_sub",
            "currentPageSize": "100", "pageIndex": str(page), "orderMode": "1", "orderStat": "D",
            "searchMode": "", "searchCodeType": "", "searchCorpName": "", "isurCd": "", "repIsuSrtCd": "",
            "bzProcsNo": "", "detailMarket": "", "marketType": "", "searchCorpNameTmp": "",
            "repMajAgntDesignAdvserComp": "", "repMajAgntComp": "", "designAdvserComp": "",
            "fromDate": (today - timedelta(days=days_back)).isoformat(), "toDate": today.isoformat(),
        })
        r.raise_for_status()
        rows = parse_pubofr_rows(r.text)
        out.extend(rows)
        total = re.search(r"전체\s*<em>(\d+)</em>", r.text)
        if not ROW.search(r.text) or not total or page * 100 >= int(total.group(1)):
            break
        page += 1
    return out


def merge_listings(actual: list[dict], scheduled: list[dict]) -> list[dict]:
    """실제 상장일(신규상장)을 우선하고, 없는 종목만 상장예정일(공모기업현황)로 채운다."""
    have = {norm_name(x["name"]) for x in actual if x.get("name")}
    return list(actual) + [x for x in scheduled if x.get("name") and norm_name(x["name"]) not in have]


def index_by_name(listings: list[dict]) -> dict[str, dict]:
    return {norm_name(x["name"]): x for x in listings if x.get("name")}


def match(corp_name: str, idx: dict[str, dict]) -> dict | None:
    """정확히 같은 이름 우선, 없으면 한쪽이 다른 쪽으로 시작하는 경우(KIND 약칭 대비, 짧은 쪽 4자 이상·후보 1개일 때만)."""
    key = norm_name(corp_name)
    if not key:
        return None
    if key in idx:
        return idx[key]
    cands = [v for k, v in idx.items() if min(len(k), len(key)) >= 4 and (key.startswith(k) or k.startswith(key))]
    return cands[0] if len(cands) == 1 else None


if __name__ == "__main__":
    xs = fetch_new_listings()
    ys = fetch_scheduled_listings()
    print(f"신규상장 {len(xs)}건 · 공모기업 상장예정 {len(ys)}건", file=sys.stderr)
    for x in (xs[:5] + ys[:10]):
        print(x)
