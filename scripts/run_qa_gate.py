# -*- coding: utf-8 -*-
"""
run_qa_gate.py
Starts a local static HTTP server for bkk50_web/, runs end-to-end functional & responsive QA
in headless Microsoft Edge (Playwright), captures Desktop (1440x900) & Mobile (390x844)
screenshots into bkk50_web/qa_screenshots/, and writes qa_results.json.
"""
import functools
import http.server
import json
import os
import socketserver
import threading
from playwright.sync_api import sync_playwright

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
WEB_DIR = os.path.normpath(os.path.join(SCRIPT_DIR, ".."))
SHOTS_DIR = os.path.join(WEB_DIR, "qa_screenshots")
os.makedirs(SHOTS_DIR, exist_ok=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_server():
    handler = functools.partial(QuietHandler, directory=WEB_DIR)
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def main():
    httpd, port = start_server()
    base_url = f"http://127.0.0.1:{port}/index.html"
    results = {
        "console_errors": [],
        "page_errors": [],
        "failed_requests": [],
        "checks": {},
        "screenshots": [],
    }

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="msedge", headless=True)

            # ===== 1. DESKTOP (1440 x 900) =====
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            page.on("console", lambda m: results["console_errors"].append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda err: results["page_errors"].append(str(err)))
            page.on("response", lambda r: results["failed_requests"].append(f"{r.status} {r.url}") if r.status >= 400 else None)

            page.goto(base_url, wait_until="networkidle")
            page.evaluate("() => document.fonts.ready")
            page.wait_for_selector("#bkk-map-svg .district-path")

            # Verify initial counts & citations
            map_count = page.locator("#bkk-map-svg .district-path").count()
            table_count = page.locator("#districts-tbody tr").count()
            cite_count = page.locator(".data-citation").count()
            sb_vital_def = page.locator("#sb-vital-def-txt").inner_text()
            sb_mig_out = page.locator("#sb-mig-out-txt").inner_text()
            sb_mig_tot = page.locator("#sb-mig-total").inner_text()
            sb_eld = page.locator("#sb-elderly-pct").inner_text()

            results["checks"]["map_polygons"] = map_count
            results["checks"]["table_rows"] = table_count
            results["checks"]["citation_blocks"] = cite_count
            results["checks"]["scoreboard_values"] = {
                "vital_deficit": sb_vital_def,
                "mig_out": sb_mig_out,
                "mig_total": sb_mig_tot,
                "elderly_pct": sb_eld,
            }

            # Check Desktop horizontal overflow
            desk_ov = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
            results["checks"]["desktop_overflow_px"] = desk_ov["sw"] - desk_ov["iw"]

            # Screenshot 1: Desktop Hero + Scoreboard
            s1 = os.path.join(SHOTS_DIR, "desktop_hero_map.png")
            page.screenshot(path=s1, full_page=False)
            results["screenshots"].append(s1)

            # Screenshot 1b: Desktop Full Split-View (Map + Report Card)
            page.locator("#act-2").scroll_into_view_if_needed()
            page.wait_for_timeout(200)
            s1b = os.path.join(SHOTS_DIR, "desktop_splitview_map.png")
            page.screenshot(path=s1b, full_page=False)
            results["screenshots"].append(s1b)

            # Test 5 representative districts via search + tabs
            rep_districts = ["ปทุมวัน", "พระนคร", "คลองสามวา", "หนองจอก", "ลาดกระบัง"]
            tested_districts = {}
            for name in rep_districts:
                inp = page.locator("#district-search-input")
                inp.fill(name)
                page.wait_for_selector("#search-dropdown button[data-dcode]")
                page.locator("#search-dropdown button[data-dcode]").first.click()
                title = page.locator("#rc-title").inner_text()
                tags = page.locator("#rc-problem-badges .p-badge").all_inner_texts()
                cases = page.locator("#rc-cases-list .case-card").count()
                # Switch to Tab 1 (Overview) & back to Tab 2 (Diagnosis)
                page.locator("#tab-overview").click()
                ov_visible = page.locator("#panel-overview").is_visible()
                kpis = page.locator("#rc-kpi-grid .rc-kpi").count()
                page.locator("#tab-diagnosis").click()
                diag_visible = page.locator("#panel-diagnosis").is_visible()
                tested_districts[name] = {
                    "title": title,
                    "tags": tags,
                    "cases_count": cases,
                    "tab1_kpis": kpis if ov_visible else 0,
                    "tab2_ok": diag_visible,
                }
            results["checks"]["tested_5_districts"] = tested_districts

            # Test all 3 Map Layers
            layer_checks = {}
            for layer in ["vital", "migration", "aging"]:
                page.locator(f'.layer-btn[data-layer="{layer}"]').click()
                layer_checks[layer] = {
                    "legend": page.locator("#legend-title").inner_text(),
                    "citation": page.locator("#map-layer-citation").inner_text(),
                }
            results["checks"]["map_layers"] = layer_checks

            # Test 6 Zone Filters
            zone_checks = {}
            for z in ["กรุงเทพกลาง", "กรุงเทพใต้", "กรุงเทพเหนือ", "กรุงเทพตะวันออก", "กรุงธนเหนือ", "กรุงธนใต้", "ALL"]:
                page.locator(f'.zone-pill[data-zone="{z}"]').click()
                active_cnt = page.locator("#bkk-map-svg .district-path:not(.dimmed)").count()
                zone_checks[z] = active_cnt
            results["checks"]["zone_filters_active_polygons"] = zone_checks

            # Test Scoreboard proportional bar filter & clear
            page.locator("#sb-vital-deficit").click()
            sb_active = page.locator("#bkk-map-svg .district-path:not(.dimmed)").count()
            page.locator("#btn-clear-sb-filter").click()
            sb_cleared = page.locator("#bkk-map-svg .district-path:not(.dimmed)").count()
            results["checks"]["scoreboard_filter"] = {"vital_deficit_active": sb_active, "after_clear": sb_cleared}

            # Test COLOR PALETTE toggle
            page.locator("#btn-palette-toggle").click()
            pal_after_1 = page.evaluate("() => document.documentElement.dataset.palette")
            page.locator("#btn-palette-toggle").click()
            pal_after_2 = page.evaluate("() => document.documentElement.dataset.palette")
            results["checks"]["palette_toggle"] = [pal_after_1, pal_after_2]

            # Screenshot 2: Desktop Act 3 Analysis Charts
            page.locator("#act-3").scroll_into_view_if_needed()
            page.wait_for_timeout(300)
            s2 = os.path.join(SHOTS_DIR, "desktop_analysis.png")
            page.screenshot(path=s2, full_page=False)
            results["screenshots"].append(s2)

            # Screenshot 3: Desktop Act 4 Table & Sort test
            page.locator("#act-4").scroll_into_view_if_needed()
            page.wait_for_timeout(300)
            first_before = page.locator("#districts-tbody tr").first.locator("th").inner_text()
            page.locator('#districts-table thead th[data-col="cum_net_migration_10yr"] button').click()
            first_after = page.locator("#districts-tbody tr").first.locator("th").inner_text()
            sort_attr = page.locator('#districts-table thead th[data-col="cum_net_migration_10yr"]').get_attribute("aria-sort")
            results["checks"]["table_sort"] = {"before": first_before.splitlines()[0], "after": first_after.splitlines()[0], "aria_sort": sort_attr}

            s3 = os.path.join(SHOTS_DIR, "desktop_table_downloads.png")
            page.screenshot(path=s3, full_page=False)
            results["screenshots"].append(s3)

            # Test Compare 2 Districts Modal & capture Screenshot 4
            page.locator("#act-2").scroll_into_view_if_needed()
            page.locator("#btn-compare-district").click()
            page.wait_for_timeout(250)
            cmp_open = page.evaluate("() => document.getElementById('compare-dialog').open")
            cmp_rows = page.locator("#compare-content tbody tr").count()
            s4 = os.path.join(SHOTS_DIR, "desktop_compare_modal.png")
            page.screenshot(path=s4, full_page=False)
            results["screenshots"].append(s4)
            page.locator("#compare-dialog .modal-close-btn").click()
            cmp_closed = not page.evaluate("() => document.getElementById('compare-dialog').open")
            results["checks"]["compare_modal"] = {"opened": cmp_open, "rows": cmp_rows, "closed": cmp_closed}

            # Test Notes Modal
            page.locator("#btn-open-notes").click()
            notes_open = page.evaluate("() => document.getElementById('notes-dialog').open")
            page.locator("#notes-dialog .modal-close-btn").click()
            results["checks"]["notes_modal_opened"] = notes_open

            # Test Export/Share button (verify 0 JS error)
            page.locator("#btn-export-card").click()
            page.wait_for_timeout(600)
            results["checks"]["export_toast"] = page.locator("#toast").inner_text()
            ctx.close()

            # ===== 2. MOBILE (390 x 844) =====
            mctx = browser.new_context(viewport={"width": 390, "height": 844})
            mpage = mctx.new_page()
            mpage.on("console", lambda m: results["console_errors"].append(f"[mobile] {m.text}") if m.type == "error" else None)
            mpage.on("pageerror", lambda err: results["page_errors"].append(f"[mobile] {err}"))
            mpage.on("response", lambda r: results["failed_requests"].append(f"[mobile] {r.status} {r.url}") if r.status >= 400 else None)

            mpage.goto(base_url, wait_until="networkidle")
            mpage.evaluate("() => document.fonts.ready")
            mpage.wait_for_selector("#bkk-map-svg .district-path")

            mob_ov = mpage.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
            results["checks"]["mobile_overflow_px"] = mob_ov["sw"] - mob_ov["iw"]

            ms1 = os.path.join(SHOTS_DIR, "mobile_hero.png")
            mpage.screenshot(path=ms1, full_page=False)
            results["screenshots"].append(ms1)

            mpage.locator("#district-report-card").scroll_into_view_if_needed()
            mpage.wait_for_timeout(300)
            ms2 = os.path.join(SHOTS_DIR, "mobile_report_card.png")
            mpage.screenshot(path=ms2, full_page=False)
            results["screenshots"].append(ms2)

            mctx.close()
            browser.close()
    finally:
        httpd.shutdown()

    out_json = os.path.join(WEB_DIR, "qa_results.json")
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False, indent=2)

    print(json.dumps(results, ensure_ascii=False, indent=2))
    assert len(results["console_errors"]) == 0, f"Console errors: {results['console_errors']}"
    assert len(results["page_errors"]) == 0, f"Page errors: {results['page_errors']}"
    assert len(results["failed_requests"]) == 0, f"Failed requests: {results['failed_requests']}"
    assert results["checks"]["desktop_overflow_px"] <= 0, f"Desktop overflow: {results['checks']['desktop_overflow_px']}"
    assert results["checks"]["mobile_overflow_px"] <= 0, f"Mobile overflow: {results['checks']['mobile_overflow_px']}"
    print("\n[OK] ALL AUTOMATED BROWSER QA CHECKS PASSED!")


if __name__ == "__main__":
    main()
