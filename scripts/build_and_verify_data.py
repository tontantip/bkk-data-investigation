# -*- coding: utf-8 -*-
"""
build_and_verify_data.py
1. Copies raw CSV datasets from final_project/data/ into bkk50_web/data/csv/ for downloads.
2. Cleans & joins _raw_bkk.geojson -> bkk50_web/data/bkk_50districts.geojson (exact 50/50 dcode match).
3. Builds bkk50_web/data/bkk50_processed.json with verified CSV sums, district ranks,
   multi-tag problem badges, matched global case studies, and full source citations.
4. Runs strict Automated Data Integrity Assertions (0 NaN/null, 50/50 GeoJSON join, exact CSV sums).
"""
import json
import math
import os
import shutil
import pandas as pd

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
WEB_DIR = os.path.normpath(os.path.join(SCRIPT_DIR, ".."))
WORKSPACE_DIR = os.path.normpath(os.path.join(WEB_DIR, ".."))
SRC_DATA_DIR = os.path.join(WORKSPACE_DIR, "final_project", "data")
OUT_DATA_DIR = os.path.join(WEB_DIR, "data")
OUT_CSV_DIR = os.path.join(OUT_DATA_DIR, "csv")
os.makedirs(OUT_CSV_DIR, exist_ok=True)

CSV_FILES = [
    "bkk_50districts_master_demographics.csv",
    "bkk_50districts_population_by_age.csv",
    "bkk_50districts_vital_statistics.csv",
    "bkk_50districts_migration.csv",
    "bkk_migration_reasons.csv",
    "bkk_migration_household_pattern_2568.csv",
]

CASE_STUDIES = [
    {
        "id": "toyama",
        "title": "Toyama City (ญี่ปุ่น) — Compact City & Senior Transit",
        "country": "ญี่ปุ่น",
        "matches_tags": ["สูงวัยเข้มข้น"],
        "summary": "อุดหนุนที่อยู่อาศัยแนวรถไฟ/รถราง (LRT) + รถรางพื้นต่ำ (Low-floor) + บัตรโดยสารผู้สูงอายุ 100 เยน ทำให้ผู้สูงอายุ 60+ ใช้รถรางเพิ่มขึ้นถึง 350%",
        "metric": "ผู้สูงอายุ 60+ ใช้รถรางเพิ่ม +350%",
        "bkk_limitation": "ต้องเน้นระบบ Feeder และปรับปรุงทางเท้าไร้สิ่งกีดขวางรอบสถานีรถไฟฟ้าหลักและชุมชนชั้นใน",
        "references": [
            {
                "label": "MLIT Japan — Toyama Compact City Policy",
                "url": "https://www.mlit.go.jp/kokusai/itf/kokusai_policy_000010.html",
            },
            {
                "label": "JLGC UK — Toyama's Compact City Blueprint",
                "url": "https://en.jlgc.org.uk/latest/toyamas-compact-city-blueprint-for-addressing-japans-urban-challenges/",
            },
        ],
    },
    {
        "id": "singapore_ageing",
        "title": "Singapore — 2023 Action Plan for Successful Ageing (3Cs)",
        "country": "สิงคโปร์",
        "matches_tags": ["สูงวัยเข้มข้น"],
        "summary": "ขยายศูนย์ Active Ageing Centres ให้ครอบคลุม 220 แห่ง และเขตถนนปลอดภัยผู้สูงอายุ (Silver Zones) 50 แห่งภายในปี 2025 เชื่อมการดูแล Care–Contribution–Connectedness ในชุมชน",
        "metric": "Active Ageing Centres 220 แห่ง · Silver Zones 50 แห่ง (2025)",
        "bkk_limitation": "ต้องประสานความร่วมมือระหว่างศูนย์บริการสาธารณสุข (ศบส.) กทม., สปสช. และนิติบุคคล/ชุมชนในพื้นที่",
        "references": [
            {
                "label": "Ministry of Health Singapore — Action Plan for Successful Ageing",
                "url": "https://www.moh.gov.sg/others/resources-and-statistics/action-plan-for-successful-ageing/",
            }
        ],
    },
    {
        "id": "vienna",
        "title": "Vienna (ออสเตรีย) — Social & Limited-Profit Housing (LPHAs)",
        "country": "ออสเตรีย",
        "matches_tags": ["คนรุ่นใหม่ไหลออก"],
        "summary": "เกือบ 44% ของครัวเรือนอาศัยในที่อยู่อาศัยเพื่อสังคมและสมาคมไม่แสวงกำไร (LPHAs) ที่ควบคุมค่าเช่าตามต้นทุนจริงและแทรกตัวอยู่ใจกลางเมือง ไม่ผลักคนรุ่นใหม่ออกชานเมือง",
        "metric": "~44% ของครัวเรือนอยู่ในที่อยู่อาศัยคุมค่าเช่าตามต้นทุน",
        "bkk_limitation": "ประยุกต์ใช้ Inclusionary Zoning แลกโบนัส FAR คอนโดรอบรถไฟฟ้า หรือปรับปรุงอาคารร้างย่านชั้นในเป็นที่อยู่อาศัยเช่าระยะยาว",
        "references": [
            {
                "label": "OECD Housing Policy Toolkit — Austria",
                "url": "https://housingpolicytoolkit.oecd.org/www/CountryFiches/housing-policy-Austria.pdf",
            },
            {
                "label": "UN-Habitat — Comparative Analysis on Non-Profit Housing",
                "url": "https://unhabitat.org/sites/default/files/2023/04/final_comparative_analysis_on_non-profit_housing.pdf",
            },
        ],
    },
    {
        "id": "nagareyama",
        "title": "Nagareyama City (ญี่ปุ่น) — Family & Commuter Childcare Hub",
        "country": "ญี่ปุ่น",
        "matches_tags": ["ห้องคลอดร้าง"],
        "summary": "สร้างจุดรับ–ส่งเด็ก (Transit Daycare Station) เชื่อมตรงกับสถานีรถไฟเพื่อให้พ่อแม่วัยทำงานฝากลูกก่อนขึ้นรถไฟไปทำงาน ดึงครอบครัวรุ่นใหม่จนประชากรโต +7.65% ในรอบ 5 ปี แตะ 215,130 คน (2025)",
        "metric": "ประชากรโต +7.65% ใน 5 ปี (215,130 คน ณ ปี 2025)",
        "bkk_limitation": "นำร่อง Station Nursery ที่สถานีเชื่อมต่อชานเมืองกับรถไฟฟ้าสายหลัก (เช่น หมอชิต, ลาดพร้าว, บางหว้า, อ่อนนุช)",
        "references": [
            {
                "label": "World Bank — Urban Childcare & Nagareyama Case Study",
                "url": "https://documents1.worldbank.org/curated/en/099712311092375603/pdf/IDU0686d663505050042d70a91b0b2df3763d757.pdf",
            },
            {
                "label": "Urbalytics Japan — Tsukuba Express Corridor Population Growth",
                "url": "https://www.urbalytics.jp/en/blog/tx-corridor-population-growth",
            },
        ],
    },
    {
        "id": "punggol",
        "title": "Punggol Digital District (สิงคโปร์) & EU 15-Minute Outskirts",
        "country": "สิงคโปร์ / สหภาพยุโรป",
        "matches_tags": ["ชานเมืองโตแต่ไม่ครบ"],
        "summary": "พัฒนาชานเมืองแบบครบวงจร รวมแหล่งงานดิจิทัล มหาวิทยาลัย ขนส่งมวลชน และ Mobility Hubs ไว้ใกล้ที่อยู่อาศัย ลดสภาพ 'เมืองนอน (Bedroom Suburb)' ที่ต้องเสียเวลาเดินทางเข้าชั้นใน",
        "metric": "ลดการเดินทางข้ามเมืองด้วยศูนย์งาน–การเรียนรู้–ขนส่งในพื้นที่",
        "bkk_limitation": "เน้นสร้าง Mobility Hubs, รถเมล์ Feeder ความถี่สูง และกระจายแหล่งงาน/บริการสาธารณะในเขตวงแหวนตะวันออกและธนบุรี",
        "references": [
            {
                "label": "URA Singapore — Punggol Digital District",
                "url": "https://www.ura.gov.sg/land-planning/shaping-our-city/punggol-digital-district/",
            },
            {
                "label": "EU DREAMS Project — 15-Minute City in Suburban Outskirts",
                "url": "https://dreams15mc.eu/images/4/45/2024_12_10_Deliverable2.1.DREAMS.pdf",
            },
        ],
    },
]

DATA_SOURCES = {
    "master": {
        "short": "สำนักบริหารการทะเบียน กรมการปกครอง (DOPA) & สยป. กทม. (BMA Open Data), พ.ศ. 2567",
        "file": "bkk_50districts_master_demographics.csv",
        "note": "ฐานข้อมูลบูรณาการ 50 เขต (รหัสเขต 1001–1050) ประชากรทะเบียนราษฎร โครงสร้างอายุ เกิด–ตาย และย้ายถิ่น",
    },
    "age": {
        "short": "กรมการปกครอง (DOPA) & สำนักยุทธศาสตร์และประเมินผล กทม. (ชุดข้อมูลประชากรรายอายุ 50 เขต), พ.ศ. 2567",
        "file": "bkk_50districts_population_by_age.csv",
        "note": "จำแนก 17 กลุ่มอายุ (0–4 ถึง 80+ ปี), โครงสร้าง 3 วัย, OADR และดัชนีการสูงวัย (Aging Index)",
    },
    "vital": {
        "short": "สำนักยุทธศาสตร์และประเมินผล กทม. (ตารางที่ 3-8, 3-9 รายงานสถิติ พ.ศ. 2567) & กรมการปกครอง",
        "file": "bkk_50districts_vital_statistics.csv",
        "note": "สถิติการเกิดและการตายรายเขต 50 เขต (พ.ศ. 2552–2561 และปีล่าสุด พ.ศ. 2567) หมายเหตุ: ยอดจดทะเบียนเกิดกระจุกตัวใน 3 เขตโรงพยาบาลใหญ่",
    },
    "migration_reg": {
        "short": "สำนักบริหารการทะเบียน กรมการปกครอง (DOPA) & สยป. กทม. (สถิติย้ายเข้า–ย้ายออกทะเบียนราษฎร 10 ปี พ.ศ. 2552–2561)",
        "file": "bkk_50districts_migration.csv",
        "note": "การย้ายถิ่นตามทะเบียนบ้าน 50 เขต กทม. (สะสม 10 ปี พ.ศ. 2552–2561 และรายปี 2560–2561)",
    },
    "migration_nso_reasons": {
        "short": "สำนักงานสถิติแห่งชาติ (สสช.) — การสำรวจการย้ายถิ่นของประชากร พ.ศ. 2568 (ตาราง T10–T11)",
        "file": "bkk_migration_reasons.csv",
        "note": "สาเหตุการย้ายถิ่นเข้า กทม. เทียบค่าเฉลี่ยทั่วประเทศ (สะท้อนประชากรแฝงที่ย้ายมาทำงาน/เช่าพักจริง)",
    },
    "migration_nso_household": {
        "short": "สำนักงานสถิติแห่งชาติ (สสช.) — การสำรวจการย้ายถิ่นของประชากร พ.ศ. 2568 (รูปแบบครัวเรือน)",
        "file": "bkk_migration_household_pattern_2568.csv",
        "note": "สัดส่วนการย้ายถิ่นเข้า กทม. แบบตัวคนเดียว vs บางส่วนของครัวเรือน vs ทั้งครัวเรือน เทียบทั่วประเทศ",
    },
    "geojson": {
        "short": "BMA Open Data / Bangkok 50 Districts Administrative Boundaries (GeoJSON)",
        "file": "bkk_50districts.geojson",
        "note": "ขอบเขตการปกครอง 50 สำนักงานเขต กรุงเทพมหานคร จับคู่รหัสเขต dcode 1001–1050 ครบ 100%",
    },
}


def round_coords(coords, decimals=5):
    if isinstance(coords, (int, float)):
        return round(coords, decimals)
    return [round_coords(c, decimals) for c in coords]


def clean_num(v, ndigits=2):
    if pd.isna(v):
        raise ValueError(f"Encountered NaN/null value: {v}")
    f = float(v)
    if math.isnan(f) or math.isinf(f):
        raise ValueError(f"Encountered invalid float: {v}")
    return round(f, ndigits)


def main():
    # 1. Copy original CSVs into bkk50_web/data/csv/
    for fn in CSV_FILES:
        src = os.path.join(SRC_DATA_DIR, fn)
        dst = os.path.join(OUT_CSV_DIR, fn)
        shutil.copy2(src, dst)
    print(f"[OK] Copied {len(CSV_FILES)} CSV files to {OUT_CSV_DIR}")

    # 2. Read all 6 CSVs
    df_master = pd.read_csv(os.path.join(SRC_DATA_DIR, "bkk_50districts_master_demographics.csv"))
    df_age = pd.read_csv(os.path.join(SRC_DATA_DIR, "bkk_50districts_population_by_age.csv"))
    df_vital = pd.read_csv(os.path.join(SRC_DATA_DIR, "bkk_50districts_vital_statistics.csv"))
    df_mig = pd.read_csv(os.path.join(SRC_DATA_DIR, "bkk_50districts_migration.csv"))
    df_reasons = pd.read_csv(os.path.join(SRC_DATA_DIR, "bkk_migration_reasons.csv"))
    df_hh = pd.read_csv(os.path.join(SRC_DATA_DIR, "bkk_migration_household_pattern_2568.csv"))

    assert len(df_master) == 50, f"Expected 50 districts, got {len(df_master)}"

    # Ensure integer dcode
    for df in (df_master, df_age, df_vital, df_mig):
        df["dcode"] = df["dcode"].astype(int)

    # 3. Clean & standardize GeoJSON -> bkk_50districts.geojson
    raw_geo_path = os.path.join(OUT_DATA_DIR, "_raw_bkk.geojson")
    final_geo_path = os.path.join(OUT_DATA_DIR, "bkk_50districts.geojson")
    if os.path.exists(raw_geo_path):
        with open(raw_geo_path, "r", encoding="utf-8") as f:
            raw_geo = json.load(f)
    else:
        with open(final_geo_path, "r", encoding="utf-8") as f:
            raw_geo = json.load(f)

    master_by_dcode = df_master.set_index("dcode").to_dict(orient="index")
    cleaned_features = []
    geo_dcodes = set()
    for feat in raw_geo["features"]:
        props = feat["properties"]
        dcode = int(str(props.get("dcode") or props.get("amp_code")).strip())
        assert dcode in master_by_dcode, f"GeoJSON dcode {dcode} not in CSV!"
        row = master_by_dcode[dcode]
        geo_dcodes.add(dcode)
        cleaned_features.append({
            "type": "Feature",
            "properties": {
                "dcode": dcode,
                "district_th": str(row["district_th"]),
                "district_en": str(row["district_en"]),
                "zone_bma": str(row["zone_bma"]),
            },
            "geometry": {
                "type": feat["geometry"]["type"],
                "coordinates": round_coords(feat["geometry"]["coordinates"], 5),
            },
        })

    assert len(geo_dcodes) == 50, f"GeoJSON matched {len(geo_dcodes)}/50 districts"
    assert geo_dcodes == set(master_by_dcode.keys()), "GeoJSON dcodes do not match CSV dcodes 100%"

    cleaned_features.sort(key=lambda f: f["properties"]["dcode"])
    with open(final_geo_path, "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "features": cleaned_features}, f, ensure_ascii=False, separators=(",", ":"))
    if os.path.exists(raw_geo_path):
        os.remove(raw_geo_path)
    geo_kb = os.path.getsize(final_geo_path) / 1024
    print(f"[OK] Verified 50/50 GeoJSON match -> {final_geo_path} ({geo_kb:.1f} KB)")

    # 4. Compute exact BKK-wide aggregates & benchmarks directly from CSVs
    total_pop = int(df_master["pop_total_2567"].sum())
    total_0_14 = int(df_master["pop_0_14"].sum())
    total_15_59 = int(df_master["pop_15_59"].sum())
    total_60_plus = int(df_master["pop_60_plus"].sum())
    total_65_plus = int(df_master["pop_65_plus"].sum())
    total_births_2567 = int(df_master["births_2567"].sum())
    total_deaths_2567 = int(df_master["deaths_2567"].sum())
    total_natural_2567 = int(df_master["natural_increase_2567"].sum())

    deaths_gt_births = int((df_master["natural_increase_2567"] < 0).sum())
    births_ge_deaths = int((df_master["natural_increase_2567"] >= 0).sum())

    net_out_10yr = int((df_master["cum_net_migration_10yr"] < 0).sum())
    net_in_10yr = int((df_master["cum_net_migration_10yr"] >= 0).sum())
    total_movein_10yr = int(df_master["cum_movein_10yr"].sum())
    total_moveout_10yr = int(df_master["cum_moveout_10yr"].sum())
    total_net_mig_10yr = int(df_master["cum_net_migration_10yr"].sum())

    net_out_2561 = int((df_master["net_migration_2561"] < 0).sum())
    net_in_2561 = int((df_master["net_migration_2561"] >= 0).sum())
    total_net_mig_2561 = int(df_master["net_migration_2561"].sum())

    pct_60_weighted = round(total_60_plus / total_pop * 100.0, 2)
    oadr_weighted = round(total_60_plus / total_15_59 * 100.0, 2)
    median_pct_60 = round(float(df_master["pct_elderly_60_plus"].median()), 2)
    median_oadr = round(float(df_master["oadr_60_to_15_59"].median()), 2)
    complete_aged_count = int((df_master["pct_elderly_60_plus"] >= 20.0).sum())

    top3_hosp_names = {"ราชเทวี", "บางกอกน้อย", "ปทุมวัน"}
    top3_hosp_births = int(df_master[df_master["district_th"].isin(top3_hosp_names)]["births_2567"].sum())
    top3_hosp_share = round(top3_hosp_births / total_births_2567 * 100.0, 2)

    # Ranks (1 = highest aging / highest OADR / heaviest net outflow / worst natural deficit / highest density)
    df_master["rank_elderly_desc"] = df_master["pct_elderly_60_plus"].rank(ascending=False, method="min").astype(int)
    df_master["rank_oadr_desc"] = df_master["oadr_60_to_15_59"].rank(ascending=False, method="min").astype(int)
    df_master["rank_net_mig_10yr_asc"] = df_master["cum_net_migration_10yr"].rank(ascending=True, method="min").astype(int)
    df_master["rank_natural_asc"] = df_master["natural_increase_2567"].rank(ascending=True, method="min").astype(int)
    df_master["rank_density_desc"] = df_master["pop_density_km2"].rank(ascending=False, method="min").astype(int)

    age_by_dcode = df_age.set_index("dcode").to_dict(orient="index")
    vital_by_dcode = df_vital.set_index("dcode").to_dict(orient="index")
    mig_by_dcode = df_mig.set_index("dcode").to_dict(orient="index")

    age_cols = [
        "age_0_4", "age_5_9", "age_10_14", "age_15_19", "age_20_24", "age_25_29",
        "age_30_34", "age_35_39", "age_40_44", "age_45_49", "age_50_54", "age_55_59",
        "age_60_64", "age_65_69", "age_70_74", "age_75_79", "age_80_plus",
    ]
    age_labels = [
        "0-4", "5-9", "10-14", "15-19", "20-24", "25-29", "30-34", "35-39",
        "40-44", "45-49", "50-54", "55-59", "60-64", "65-69", "70-74", "75-79", "80+",
    ]

    # Build 50 districts list
    districts = []
    for _, r in df_master.sort_values("dcode").iterrows():
        dc = int(r["dcode"])
        ar = age_by_dcode[dc]
        vr = vital_by_dcode[dc]
        mr = mig_by_dcode[dc]

        pct60 = clean_num(r["pct_elderly_60_plus"], 2)
        oadr = clean_num(r["oadr_60_to_15_59"], 2)
        nat2567 = int(r["natural_increase_2567"])
        net10 = int(r["cum_net_migration_10yr"])

        # Multi-Tag Problem Badges (strictly computed from real criteria)
        tags = []
        if pct60 > median_pct_60 or oadr > median_oadr:
            tags.append("สูงวัยเข้มข้น")
        if net10 < 0:
            tags.append("คนรุ่นใหม่ไหลออก")
        if nat2567 < 0:
            tags.append("ห้องคลอดร้าง")
        if net10 >= 0:
            tags.append("ชานเมืองโตแต่ไม่ครบ")
        assert len(tags) >= 1, f"District {dc} received 0 tags!"

        # Match up to 2 best Global Case Studies aligned with tags
        matched = []
        tag_priority_cases = [
            ("สูงวัยเข้มข้น", "toyama"),
            ("คนรุ่นใหม่ไหลออก", "vienna"),
            ("ห้องคลอดร้าง", "nagareyama"),
            ("ชานเมืองโตแต่ไม่ครบ", "punggol"),
            ("สูงวัยเข้มข้น", "singapore_ageing"),
        ]
        # If district has both สูงวัยเข้มข้น + คนรุ่นใหม่ไหลออก + ห้องคลอดร้าง, pick top 2 by severity
        severity_order = []
        if "สูงวัยเข้มข้น" in tags:
            severity_order.append((pct60 - median_pct_60, "สูงวัยเข้มข้น"))
        if "คนรุ่นใหม่ไหลออก" in tags:
            severity_order.append((abs(net10) / 10000.0, "คนรุ่นใหม่ไหลออก"))
        if "ห้องคลอดร้าง" in tags:
            severity_order.append((abs(nat2567) / 250.0, "ห้องคลอดร้าง"))
        if "ชานเมืองโตแต่ไม่ครบ" in tags:
            severity_order.append((net10 / 10000.0 + 1.5, "ชานเมืองโตแต่ไม่ครบ"))
        severity_order.sort(key=lambda x: x[0], reverse=True)

        tag_to_case = {
            "สูงวัยเข้มข้น": ["toyama", "singapore_ageing"],
            "คนรุ่นใหม่ไหลออก": ["vienna"],
            "ห้องคลอดร้าง": ["nagareyama"],
            "ชานเมืองโตแต่ไม่ครบ": ["punggol"],
        }
        for _, tg in severity_order:
            for cid in tag_to_case[tg]:
                if cid not in matched and len(matched) < 2:
                    matched.append(cid)
                    break
        # If still <2 and has สูงวัยเข้มข้น, add singapore_ageing as 2nd
        if len(matched) < 2 and "สูงวัยเข้มข้น" in tags and "singapore_ageing" not in matched:
            matched.append("singapore_ageing")
        assert len(matched) >= 1, f"District {dc} received 0 matched cases!"

        pop_t = int(r["pop_total_2567"])
        age_17_pct = [round(int(ar[c]) / pop_t * 100.0, 2) for c in age_cols]

        mig_series = []
        for yr in range(52, 62):
            mi = int(mr[f"movein{yr}"])
            mo = int(mr[f"moveout{yr}"])
            mig_series.append({"year": 2500 + yr, "in": mi, "out": mo, "net": mi - mo})

        districts.append({
            "dcode": dc,
            "district_th": str(r["district_th"]),
            "district_en": str(r["district_en"]),
            "zone_bma": str(r["zone_bma"]),
            "pop_total_2567": pop_t,
            "pop_male_2567": int(r["pop_male_2567"]),
            "pop_female_2567": int(r["pop_female_2567"]),
            "households_2567": int(r["households_2567"]),
            "area_km2": clean_num(r["area_km2"], 3),
            "pop_density_km2": clean_num(r["pop_density_km2"], 1),
            "pop_0_14": int(r["pop_0_14"]),
            "pop_15_59": int(r["pop_15_59"]),
            "pop_60_plus": int(r["pop_60_plus"]),
            "pop_65_plus": int(r["pop_65_plus"]),
            "pct_youth_0_14": clean_num(r["pct_youth_0_14"], 2),
            "pct_working_15_59": clean_num(r["pct_working_15_59"], 2),
            "pct_elderly_60_plus": pct60,
            "pct_elderly_65_plus": clean_num(r["pct_elderly_65_plus"], 2),
            "aging_stage": str(r["aging_stage"]),
            "oadr_60_to_15_59": oadr,
            "oadr_65_to_15_64": clean_num(r["oadr_65_to_15_64"], 2),
            "aging_index": clean_num(r["aging_index"], 1),
            "births_2567": int(r["births_2567"]),
            "deaths_2567": int(r["deaths_2567"]),
            "natural_increase_2567": nat2567,
            "cbr_2567": clean_num(r["cbr_2567"], 2),
            "cdr_2567": clean_num(r["cdr_2567"], 2),
            "natural_decline_status": str(r["natural_decline_status"]),
            "cum_births_10yr": int(r["cum_births_10yr"]),
            "cum_deaths_10yr": int(r["cum_deaths_10yr"]),
            "cum_natural_increase_10yr": int(r["cum_natural_increase_10yr"]),
            "in_migration_2561": int(r["in_migration_2561"]),
            "out_migration_2561": int(r["out_migration_2561"]),
            "net_migration_2561": int(r["net_migration_2561"]),
            "net_migration_rate_2561": clean_num(r["net_migration_rate_2561"], 2),
            "cum_movein_10yr": int(r["cum_movein_10yr"]),
            "cum_moveout_10yr": int(r["cum_moveout_10yr"]),
            "cum_net_migration_10yr": net10,
            "rank_elderly_desc": int(r["rank_elderly_desc"]),
            "rank_oadr_desc": int(r["rank_oadr_desc"]),
            "rank_net_mig_10yr_asc": int(r["rank_net_mig_10yr_asc"]),
            "rank_natural_asc": int(r["rank_natural_asc"]),
            "rank_density_desc": int(r["rank_density_desc"]),
            "is_hospital_hub": str(r["district_th"]) in top3_hosp_names,
            "problem_tags": tags,
            "matched_case_ids": matched,
            "age_17_pct": age_17_pct,
            "mig_series_52_61": mig_series,
        })

    # 5. Zone summaries (6 BMA Zones)
    zones = []
    zone_order = ["กรุงเทพกลาง", "กรุงเทพใต้", "กรุงเทพเหนือ", "กรุงเทพตะวันออก", "กรุงธนเหนือ", "กรุงธนใต้"]
    for z in zone_order:
        g = df_master[df_master["zone_bma"] == z]
        zpop = int(g["pop_total_2567"].sum())
        z60 = int(g["pop_60_plus"].sum())
        z15 = int(g["pop_15_59"].sum())
        zarea = float(g["area_km2"].sum())
        zones.append({
            "zone_bma": z,
            "district_count": int(len(g)),
            "pop_total_2567": zpop,
            "area_km2": round(zarea, 2),
            "density_km2": round(zpop / zarea, 1),
            "pct_elderly_60_plus": round(z60 / zpop * 100.0, 2),
            "oadr_60_to_15_59": round(z60 / z15 * 100.0, 2),
            "natural_increase_2567": int(g["natural_increase_2567"].sum()),
            "cum_net_migration_10yr": int(g["cum_net_migration_10yr"].sum()),
            "deaths_gt_births_count": int((g["natural_increase_2567"] < 0).sum()),
            "net_out_10yr_count": int((g["cum_net_migration_10yr"] < 0).sum()),
        })

    # 6. Migration Reasons & Household Patterns (NSO 2568)
    migration_reasons = []
    for _, r in df_reasons.iterrows():
        migration_reasons.append({
            "reason_th": str(r["reason_th"]),
            "bkk_migrants_thousand": clean_num(r["bkk_migrants_thousand"], 2),
            "bkk_share_pct": clean_num(r["bkk_share_pct"], 2),
            "thailand_share_pct": clean_num(r["thailand_share_pct"], 2),
            "data_source": str(r["data_source"]),
        })

    household_patterns = []
    for _, r in df_hh.iterrows():
        household_patterns.append({
            "pattern": str(r["pattern"]),
            "bkk_migrants_thousand": clean_num(r["bkk_migrants_thousand"], 2),
            "bkk_pct": clean_num(r["bkk_pct"], 2),
            "thailand_thousand": clean_num(r["thailand_thousand"], 2),
            "thailand_pct": clean_num(r["thailand_pct"], 2),
        })

    payload = {
        "meta": {
            "brand": "BKK DATA INVESTIGATION",
            "brand_sub": "PUBLIC DATA JOURNALISM · SPECIAL REPORT",
            "title": "กรุงเทพฯ เมืองที่ขับไล่อนาคต",
            "subtitle": "เมื่อคนรุ่นใหม่หนี ห้องคลอดร้าง และใจกลางเมืองถูกทิ้งไว้ให้คนชรา",
            "age_labels": age_labels,
            "sources": DATA_SOURCES,
        },
        "scoreboard": {
            "total_districts": 50,
            "total_pop_2567": total_pop,
            "total_0_14": total_0_14,
            "total_15_59": total_15_59,
            "total_60_plus": total_60_plus,
            "total_65_plus": total_65_plus,
            "vital_2567": {
                "deaths_gt_births_count": deaths_gt_births,
                "births_ge_deaths_count": births_ge_deaths,
                "deaths_gt_births_pct": round(deaths_gt_births / 50 * 100.0, 1),
                "births_ge_deaths_pct": round(births_ge_deaths / 50 * 100.0, 1),
                "total_births": total_births_2567,
                "total_deaths": total_deaths_2567,
                "net_natural": total_natural_2567,
                "top3_hospital_births": top3_hosp_births,
                "top3_hospital_share_pct": top3_hosp_share,
            },
            "migration_10yr": {
                "net_out_count": net_out_10yr,
                "net_in_count": net_in_10yr,
                "net_out_pct": round(net_out_10yr / 50 * 100.0, 1),
                "net_in_pct": round(net_in_10yr / 50 * 100.0, 1),
                "total_movein": total_movein_10yr,
                "total_moveout": total_moveout_10yr,
                "total_net": total_net_mig_10yr,
            },
            "migration_2561": {
                "net_out_count": net_out_2561,
                "net_in_count": net_in_2561,
                "total_net": total_net_mig_2561,
            },
            "aging_2567": {
                "pct_60_plus_weighted": pct_60_weighted,
                "median_pct_60_plus": median_pct_60,
                "oadr_weighted": oadr_weighted,
                "median_oadr": median_oadr,
                "complete_aged_count_20pct": complete_aged_count,
                "pct_youth_weighted": round(total_0_14 / total_pop * 100.0, 2),
                "pct_working_weighted": round(total_15_59 / total_pop * 100.0, 2),
            },
        },
        "zones": zones,
        "districts": districts,
        "migration_reasons": migration_reasons,
        "household_patterns": household_patterns,
        "case_studies": CASE_STUDIES,
    }

    out_json = os.path.join(OUT_DATA_DIR, "bkk50_processed.json")
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    # Also write bkk50_bundle.js so index.html works seamlessly even when opened directly via file://
    with open(final_geo_path, "r", encoding="utf-8") as f:
        final_geo_str = f.read()
    bundle_js_path = os.path.join(OUT_DATA_DIR, "bkk50_bundle.js")
    with open(bundle_js_path, "w", encoding="utf-8") as f:
        f.write("window.__BKK50_DATA__ = ")
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\nwindow.__BKK50_GEOJSON__ = ")
        f.write(final_geo_str)
        f.write(";\n")
    print(f"[OK] Wrote direct-open bundle -> {bundle_js_path} ({os.path.getsize(bundle_js_path)/1024:.1f} KB)")

    # 7. Automated Data Integrity Test Gate
    raw_str = json.dumps(payload, ensure_ascii=False)
    assert "NaN" not in raw_str and "Infinity" not in raw_str, "JSON contains NaN/Infinity!"
    assert len(payload["districts"]) == 50
    assert payload["scoreboard"]["vital_2567"]["deaths_gt_births_count"] + payload["scoreboard"]["vital_2567"]["births_ge_deaths_count"] == 50
    assert payload["scoreboard"]["migration_10yr"]["net_out_count"] + payload["scoreboard"]["migration_10yr"]["net_in_count"] == 50
    assert sum(d["pop_total_2567"] for d in districts) == total_pop
    assert sum(d["cum_net_migration_10yr"] for d in districts) == total_net_mig_10yr
    assert sum(d["natural_increase_2567"] for d in districts) == total_natural_2567
    assert all(len(d["problem_tags"]) >= 1 and len(d["matched_case_ids"]) >= 1 for d in districts)

    print("\n=== AUTOMATED DATA INTEGRITY TEST: ALL PASSED ===")
    print(f"  - Districts matched (CSV <-> GeoJSON): 50/50 (100%)")
    print(f"  - Total Pop 2567: {total_pop:,} | 60+ Elderly: {total_60_plus:,} ({pct_60_weighted}%) | OADR: {oadr_weighted}")
    print(f"  - Vital 2567: {deaths_gt_births} districts Deaths>Births ({deaths_gt_births*2}%) vs {births_ge_deaths} Births>=Deaths")
    print(f"  - Migration 10yr (2552-2561): {net_out_10yr} districts Net Out ({net_out_10yr*2}%) vs {net_in_10yr} Net In | Sum: {total_net_mig_10yr:+,}")
    print(f"  - Complete Aged (>=20% 60+): {complete_aged_count}/50 districts")
    print(f"  - Output JSON: {out_json} ({os.path.getsize(out_json)/1024:.1f} KB)")


if __name__ == "__main__":
    main()
