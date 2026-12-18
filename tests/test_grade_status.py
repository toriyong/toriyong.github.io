import os
import sys
from datetime import date

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "process", "market"))
from grade_ipo import status_of  # noqa: E402


def test_listing_day_counts_as_listed():
    it = {"sub_start": "2026-12-08", "sub_end": "2026-12-09", "listing_date": "2026-12-18"}
    assert status_of(it, date(2026, 12, 17)) == "awaiting_listing"
    assert status_of(it, date(2026, 12, 18)) == "listed"
    assert status_of(it, date(2026, 12, 19)) == "listed"
