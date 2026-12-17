# QA Verification Report — BKK DATA INVESTIGATION (`bkk50_web/`)

**สถานะ:** ✅ **PASSED ALL QA GATES (พร้อมให้ผู้ใช้ตรวจและอนุมัติก่อน Deploy)**  
**วันที่ตรวจสอบ:** 17 ธันวาคม 2026  
**เบราว์เซอร์ทดสอบ:** Microsoft Edge (Headless Chromium via Playwright)  

---

## 1. Automated Data Integrity Test (`scripts/build_and_verify_data.py`)

| รายการตรวจสอบ | ผลลัพธ์ | รายละเอียดหลักฐาน |
| :--- | :---: | :--- |
| จำนวนเขตใน JSON & จับคู่ GeoJSON | ✅ PASS | **50/50 เขต (100%)** จับคู่รหัส `dcode 1001–1050` ครบทุกเขต ไม่มี `null`, `NaN`, `undefined` |
| ขนาดไฟล์แผนที่ GeoJSON หลัง Simplify | ✅ PASS | `bkk_50districts.geojson` ขนาด **50.2 KB** (50 Polygon features) โหลดไวทั้ง Desktop & Mobile |
| ยอดรวม Scoreboard ตรงกับ CSV ต้นฉบับ 100% | ✅ PASS | ประชากรรวม `5,455,020 คน` · สูงวัย 60+ `918,138 คน` (`16.83%`, OADR `24.86`, `17/50 เขต` เกิน 20%) |
| อัตราเกิด–ตายรายเขต (พ.ศ. 2567) | ✅ PASS | **30 เขต (60%)** ตายมากกว่าเกิด vs **20 เขต (40%)** เกิดมากกว่าตาย (รวมเกิด `52,237` / ตาย `49,920`) |
| ดุลย้ายถิ่นทะเบียนราษฎร 10 ปี (2552–2561) | ✅ PASS | **38 เขต (76%)** ย้ายออกสุทธิ vs **12 เขต (24%)** ย้ายเข้าสุทธิ (รวมสุทธิ **`-503,896 คน`**) |
| ป้ายปัญหา & การ์ดกรณีศึกษาระดับโลก | ✅ PASS | ทุกเขต (50/50) ได้รับ Problem Tags อย่างน้อย 1 ป้าย และจับคู่ Case Study อย่างน้อย 1–2 เคสพร้อมลิงก์อ้างอิงจริง |
| การอ้างอิงที่มาข้อมูล (`ที่มา: ...`) | ✅ PASS | แสดงป้าย `.data-citation` ครบทุกการ์ด Scoreboard, แผนที่ (เปลี่ยนตาม Layer), การ์ดเขตทั้ง 2 แท็บ, กราฟองก์ 3, ตารางองก์ 4 และ Modal เปรียบเทียบ (รวม **13 จุด**) |

---

## 2. Browser Functional & Console QA (`scripts/run_qa_gate.py`)

| รายการตรวจสอบ | ผลลัพธ์ | หลักฐานจากการทดสอบ |
| :--- | :---: | :--- |
| JavaScript Console Errors | ✅ PASS | **0 Errors** (`console_errors: []`) |
| Uncaught Page Errors | ✅ PASS | **0 Errors** (`page_errors: []`) |
| Failed Network Requests (404/500) | ✅ PASS | **0 Failed Requests** (`failed_requests: []` — แก้ `/favicon.ico` 404 ด้วย inline SVG icon แล้ว) |
| ค้นหาและคลิก 5 เขตตัวแทน | ✅ PASS | ทดสอบ `ปทุมวัน`, `พระนคร`, `คลองสามวา`, `หนองจอก`, `ลาดกระบัง`: อัปเดตชื่อเขต, Problem Badges, Case Studies (2 เคส/เขต), สลับแท็บ `ตัวเลขภาพรวม` (4 KPIs) และ `วินิจฉัยปัญหา & ทางออกโลก` ทำงานครบถ้วน |
| สลับ Layer แผนที่ทั้ง 3 โหมด | ✅ PASS | `aging` (OADR/สูงวัย), `vital` (ดุลเกิด–ตาย), `migration` (ดุลย้ายถิ่น) อัปเดตสี Legend และที่มาข้อมูลทุกโหมด |
| ตัวกรอง 6 กลุ่มเขต กทม. | ✅ PASS | จำนวนเขตที่ไฮไลต์ตรงตามจริง: กรุงเทพกลาง `9`, กรุงเทพใต้ `10`, กรุงเทพเหนือ `7`, กรุงเทพตะวันออก `9`, กรุงธนเหนือ `8`, กรุงธนใต้ `7`, ทั้งหมด `50` |
| ตัวกรองจาก Scoreboard Bar | ✅ PASS | คลิกแถบ `30 เขต ตายมากกว่าเกิด` กรองแผนที่เหลือ 30 เขต และกด `ล้างตัวกรอง ×` กลับเป็น 50 เขต |
| ปุ่มสลับ `COLOR PALETTE` | ✅ PASS | สลับ `default` (Color-blind Safe ส้มแดง–น้ำเงิน) $\leftrightarrow$ `rocket` (Rocket Media Lab Editorial) พร้อมเรนเดอร์แผนที่และกราฟใหม่ทันที |
| โหมดเปรียบเทียบ 2 เขต (`<dialog>`) | ✅ PASS | เปิด Modal เทียบ 2 เขตได้ครบ 8 ตัวชี้วัด + กราฟเส้น 17 กลุ่มอายุ และปิดกลับได้ปกติ |
| ปุ่ม `แชร์การ์ดปัญหานี้` (PNG + Link) | ✅ PASS | เรียก `html2canvas` ส่งออก PNG และคัดลอกลิงก์ `?district=...` ได้สำเร็จโดยไม่มี Error |
| ตารางสืบค้น 50 เขต & Sort | ✅ PASS | แสดงครบ 50 แถว, กรอง/ค้นหาได้, คลิกหัวคอลัมน์ `ดุลย้ายถิ่น 10 ปี` เปลี่ยนลำดับจาก `สัมพันธวงศ์` $\rightarrow$ `ราชเทวี` และตั้งค่า `aria-sort="ascending"` ถูกต้อง |

---

## 3. Responsive Layout & Visual QA (Desktop & Mobile)

| ขนาดหน้าจอ | Horizontal Overflow | ภาพหลักฐานที่ตรวจสอบแล้ว |
| :--- | :---: | :--- |
| **Desktop (`1440 × 900`)** | **0 px** (`scrollWidth == innerWidth`) | `qa_screenshots/desktop_hero_map.png`, `desktop_splitview_map.png`, `desktop_analysis.png`, `desktop_table_downloads.png`, `desktop_compare_modal.png` |
| **Mobile (`390 × 844`)** | **0 px** (`scrollWidth == innerWidth`) | `qa_screenshots/mobile_hero.png`, `mobile_report_card.png` |

### บันทึกการปรับแก้ระหว่างรอบ QA (Resolved before Final Pass)
1. **แก้ 404 ของ `/favicon.ico`:** เพิ่ม Inline SVG Favicon ใน `index.html` ทำให้ Console Errors เหลือ 0
2. **แก้แกน Y ของ Quadrant Scatter Plot:** ขยายช่วงแกน Y จาก `[-68k, 60k]` เป็น `[-95k, 62k]` เพื่อไม่ให้จุดของเขตราชเทวี (`-85,126 คน`) หลุดต่ำกว่าแกน X
3. **แก้ระยะปุ่ม Header บน Mobile 390px:** ปรับขนาดตัวอักษรแบรนด์และปุ่มไอคอน 4 ปุ่มบน Mobile (`<= 640px`) ให้มีระยะห่างขอบขวาพอดีไม่ชิดขอบจอ

---

## 4. คำสั่งเปิดดูบนเครื่อง (Local Preview) & ขั้นตอนการ Deploy

### เปิดดูบนเครื่องทันที (`localhost`)
```powershell
cd "g:\My Drive\Goodnote\Data Storytelling\bkk50_web"
python -m http.server 8080
```
จากนั้นเปิดเบราว์เซอร์ไปที่ `http://localhost:8080`

### ขั้นตอนการ Deploy ขึ้น GitHub Pages (รออนุมัติก่อนดำเนินการ)
1. สร้างหรือเลือก GitHub Repository ที่ต้องการ (เช่น `bkk-data-investigation`)
2. Push โฟลเดอร์ `bkk50_web/` (ใช้ไฟล์ Static ล้วน `index.html`, `styles.css`, `app.js`, `data/` ไม่ต้องมี Build Step หรือ Backend) ขึ้น Branch `main` (หรือ `gh-pages`)
3. เปิด **Settings $\rightarrow$ Pages $\rightarrow$ Source: Deploy from a branch** แล้วเลือกโฟลเดอร์ root ของ `bkk50_web`
