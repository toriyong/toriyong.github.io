"""KIND 공모기업현황 → 상장예정일 파싱, 신규상장(실제)과 병합 검증 (2026-12-08 화면 구조 기준)."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "collect", "market"))
import kind_listing  # noqa: E402


def row(name, alt, sub, listing, uw="신영증권(주)"):
    return f"""<tr
        style="cursor: pointer;" onclick="fnDetailView('20260311000003')">
        <td class="first" title="{name}">
            <img src='../images/common/icn_t_ko.gif' class='vmiddle' alt='{alt}' />
            {name}
        </td>
        <td class="txc">2026-10-08</td>
        <td class="txc">&nbsp;&nbsp;&nbsp;2026-11-20<br/> ~ 2026-11-26</td>
        <td class="txc">&nbsp;&nbsp;&nbsp;{sub[0]}<br/> ~ {sub[1]}</td>
        <td class="txc">2026-12-04</td>
        <td class="txr">16,500</td>
        <td class="txr">28,050</td>
        <td class="txc">{listing}</td>
        <td class="txl">{uw}</td>
    </tr>"""


PAGE = "<table><tbody>" + row("엔키화이트햇", "코스닥", ("2026-12-01", "2026-12-02"), "2026-12-11") \
    + row("미정회사", "코스닥", ("2027-01-10", "2027-01-11"), "-") + "</tbody></table>전체 <em>2</em>건"


def test_parse_scheduled_listing_date():
    rows = kind_listing.parse_pubofr_rows(PAGE)
    assert len(rows) == 1                      # 상장예정일 '-' 인 회사는 건너뜀
    r = rows[0]
    assert r["name"] == "엔키화이트햇"
    assert r["listing_date"] == "2026-12-11"
    assert r["market"] == "코스닥"
    assert r["sub_end"] == "2026-12-02"
    assert r["underwriter"] == "신영증권(주)"
    assert r["scheduled"] is True


def test_actual_listing_wins_over_scheduled():
    actual = [{"name": "(주)엔키화이트햇", "listing_date": "2026-12-11", "market": "코스닥"}]
    scheduled = kind_listing.parse_pubofr_rows(PAGE) + [{"name": "다비오", "listing_date": "2026-12-17", "scheduled": True}]
    idx = kind_listing.index_by_name(kind_listing.merge_listings(actual, scheduled))
    assert not idx["엔키화이트햇"].get("scheduled")       # 실제 상장일 우선
    assert kind_listing.match("다비오", idx)["listing_date"] == "2026-12-17"
