/* ==========================================================================
   BKK DATA INVESTIGATION — Interactive Data Storytelling Engine (D3 v7)
   ========================================================================== */
(() => {
  'use strict';

  const STATE = {
    data: null,
    geojson: null,
    districtMap: new Map(),
    caseMap: new Map(),
    selectedDcode: null,
    activeLayer: 'aging',      // 'aging' | 'vital' | 'migration'
    activeZone: 'ALL',
    activeSbFilter: null,      // null | 'vital-deficit' | 'vital-surplus' | 'mig-out' | 'mig-in'
    palette: 'default',        // 'default' | 'rocket'
    bkkAgeAvg: [],
  };

  const PALETTES = {
    default: {
      warm: '#D94826',
      warmDark: '#9A2C12',
      cool: '#1D4ED8',
      coolDark: '#1E3A8A',
      amber: '#C27803',
      // Single-hue monochrome sequential ramp (น้อย = สีอ่อน -> มาก = สีเข้ม)
      monoRamp: ['#FFF5F0', '#FED7C3', '#FBA987', '#EE704B', '#D94826', '#8E2009'],
    },
    rocket: {
      warm: '#E11D48',
      warmDark: '#9F1239',
      cool: '#0F766E',
      coolDark: '#115E59',
      amber: '#CA8A04',
      // Single-hue Rocket rose-crimson monochrome sequential ramp
      monoRamp: ['#FFF1F2', '#FECDD3', '#FDA4AF', '#FB7185', '#E11D48', '#881337'],
    },
  };

  const TAG_CLASS = {
    'สูงวัยเข้มข้น': 'p-badge-aging',
    'คนรุ่นใหม่ไหลออก': 'p-badge-outflow',
    'ห้องคลอดร้าง': 'p-badge-vital',
    'ชานเมืองโตแต่ไม่ครบ': 'p-badge-suburb',
  };

  const fmtInt = (n) => new Intl.NumberFormat('th-TH').format(Math.round(n));
  const fmtSigned = (n) => `${n > 0 ? '+' : ''}${fmtInt(n)}`;
  const fmtDec = (n, d = 2) => Number(n).toFixed(d);
  const pal = () => PALETTES[STATE.palette];

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(el._timer);
    el._timer = setTimeout(() => { el.hidden = true; }, 2800);
  }

  // =========================================================================
  // 1. Initialization & Data Loading
  // =========================================================================
  async function init() {
    try {
      if (window.__BKK50_DATA__ && window.__BKK50_GEOJSON__) {
        STATE.data = window.__BKK50_DATA__;
        STATE.geojson = window.__BKK50_GEOJSON__;
      } else {
        const [dataRes, geoRes] = await Promise.all([
          fetch('data/bkk50_processed.json'),
          fetch('data/bkk_50districts.geojson'),
        ]);
        if (!dataRes.ok || !geoRes.ok) {
          throw new Error(`HTTP error loading data (${dataRes.status}, ${geoRes.status})`);
        }
        STATE.data = await dataRes.json();
        STATE.geojson = await geoRes.json();
      }

      STATE.data.districts.forEach((d) => STATE.districtMap.set(d.dcode, d));
      STATE.data.case_studies.forEach((c) => STATE.caseMap.set(c.id, c));

      // Compute BKK weighted 17-age-group profile for sparkline benchmark
      const totPop = STATE.data.scoreboard.total_pop_2567;
      STATE.bkkAgeAvg = STATE.data.meta.age_labels.map((_, idx) => {
        let weighted = 0;
        for (const d of STATE.data.districts) {
          weighted += (d.age_17_pct[idx] / 100) * d.pop_total_2567;
        }
        return +(weighted / totPop * 100).toFixed(2);
      });

      // Pick initial district from ?district=... or default ปทุมวัน (dcode 1007)
      const params = new URLSearchParams(window.location.search);
      const qDist = params.get('district');
      let initial = STATE.data.districts.find((d) => d.district_th === 'ปทุมวัน') || STATE.data.districts[0];
      if (qDist) {
        const qLow = qDist.trim().toLowerCase();
        const found = STATE.data.districts.find(
          (d) => d.district_th === qDist.trim() || d.district_en.toLowerCase() === qLow || String(d.dcode) === qLow
        );
        if (found) initial = found;
      }
      STATE.selectedDcode = initial.dcode;

      renderScoreboard();
      renderMap();
      renderReportCard();
      renderDivergingBars();
      renderQuadrantScatter();
      renderReasonsChart();
      renderHouseholdChart();
      renderDataTable();
      renderGlobalReferences();
      bindEvents();
      setupScrollSpy();
      setupDialogClosedByFallback();
    } catch (err) {
      console.error('Failed to initialize BKK50 app:', err);
      showToast('ไม่สามารถโหลดชุดข้อมูลได้ กรุณาเปิดผ่าน Local Server');
    }
  }

  // =========================================================================
  // 2. Act 1: 50-District Scoreboard
  // =========================================================================
  function renderScoreboard() {
    const sb = STATE.data.scoreboard;
    const v = sb.vital_2567;
    const m = sb.migration_10yr;
    const a = sb.aging_2567;

    // Card 1: Vital
    const segDef = document.getElementById('sb-vital-deficit');
    const segSur = document.getElementById('sb-vital-surplus');
    segDef.style.width = `${v.deaths_gt_births_pct}%`;
    segSur.style.width = `${v.births_ge_deaths_pct}%`;
    document.getElementById('sb-vital-def-pct').textContent = `${v.deaths_gt_births_pct.toFixed(0)}%`;
    document.getElementById('sb-vital-sur-pct').textContent = `${v.births_ge_deaths_pct.toFixed(0)}%`;
    document.getElementById('sb-vital-def-txt').textContent = `${v.deaths_gt_births_count} เขต`;
    document.getElementById('sb-vital-sur-txt').textContent = `${v.births_ge_deaths_count} เขต`;

    // Card 2: Migration
    const segOut = document.getElementById('sb-mig-out');
    const segIn = document.getElementById('sb-mig-in');
    segOut.style.width = `${m.net_out_pct}%`;
    segIn.style.width = `${m.net_in_pct}%`;
    document.getElementById('sb-mig-out-pct').textContent = `${m.net_out_pct.toFixed(0)}%`;
    document.getElementById('sb-mig-in-pct').textContent = `${m.net_in_pct.toFixed(0)}%`;
    document.getElementById('sb-mig-out-txt').textContent = `${m.net_out_count} เขต`;
    document.getElementById('sb-mig-in-txt').textContent = `${m.net_in_count} เขต`;

    // Card 3: Total Net Migration KPI
    document.getElementById('sb-mig-total').textContent = `${fmtSigned(m.total_net)} คน`;
    document.getElementById('sb-pop-sub').textContent = `ประชากร กทม. ปี 2567: ${fmtInt(sb.total_pop_2567)} คน`;

    // Card 4: Elderly KPI
    document.getElementById('sb-elderly-pct').textContent = `${a.pct_60_plus_weighted.toFixed(2)}%`;
    document.getElementById('sb-elderly-sub').textContent =
      `OADR ${a.oadr_weighted.toFixed(1)} · ${a.complete_aged_count_20pct}/50 เขต เกินเกณฑ์ 20% (${fmtInt(sb.total_60_plus)} คน)`;
    document.getElementById('sb-aging-stage-pill').textContent = `สังคมสูงวัยสมบูรณ์ (${a.complete_aged_count_20pct} เขต ≥20%)`;
  }

  // =========================================================================
  // 3. Act 2 Left: Interactive D3.js 50-District Choropleth Map
  // =========================================================================
  function getLayerColorScale(layer) {
    const ramp = pal().monoRamp;
    if (layer === 'aging') {
      return d3.scaleQuantize().domain([9.5, 27.0]).range(ramp);
    }
    if (layer === 'vital') {
      return d3.scaleQuantize().domain([-1300, 2100]).range(ramp);
    }
    // migration 10yr (น้อย/ติดลบ = สีอ่อน -> มาก/บวก = สีเข้ม)
    return d3.scaleQuantize().domain([-86000, 50000]).range(ramp);
  }

  function getDistrictMetricForLayer(d, layer) {
    if (layer === 'aging') return d.pct_elderly_60_plus;
    if (layer === 'vital') return d.natural_increase_2567;
    return d.cum_net_migration_10yr;
  }

  function matchesFilters(d) {
    if (STATE.activeZone !== 'ALL' && d.zone_bma !== STATE.activeZone) return false;
    if (STATE.activeSbFilter === 'vital-deficit' && !(d.natural_increase_2567 < 0)) return false;
    if (STATE.activeSbFilter === 'vital-surplus' && !(d.natural_increase_2567 >= 0)) return false;
    if (STATE.activeSbFilter === 'mig-out' && !(d.cum_net_migration_10yr < 0)) return false;
    if (STATE.activeSbFilter === 'mig-in' && !(d.cum_net_migration_10yr >= 0)) return false;
    return true;
  }

  function renderMap() {
    const svg = d3.select('#bkk-map-svg');
    const W = 760, H = 610;
    svg.attr('viewBox', `0 0 ${W} ${H}`);
    svg.selectAll('*').remove();

    const projection = d3.geoMercator().fitExtent([[18, 18], [W - 18, H - 18]], STATE.geojson);
    const pathGen = d3.geoPath().projection(projection);
    const colorScale = getLayerColorScale(STATE.activeLayer);

    const wrap = document.getElementById('map-canvas-wrap');
    const tooltip = document.getElementById('map-tooltip');

    const g = svg.append('g').attr('class', 'districts-layer');

    g.selectAll('path')
      .data(STATE.geojson.features)
      .join('path')
      .attr('class', (f) => {
        const d = STATE.districtMap.get(f.properties.dcode);
        const cls = ['district-path'];
        if (d.dcode === STATE.selectedDcode) cls.push('selected');
        if (!matchesFilters(d)) cls.push('dimmed');
        return cls.join(' ');
      })
      .attr('d', pathGen)
      .attr('fill', (f) => {
        const d = STATE.districtMap.get(f.properties.dcode);
        return colorScale(getDistrictMetricForLayer(d, STATE.activeLayer));
      })
      .attr('tabindex', 0)
      .attr('role', 'button')
      .attr('aria-label', (f) => `เขต${f.properties.district_th} (${f.properties.district_en})`)
      .on('mouseenter', function (event, f) {
        const d = STATE.districtMap.get(f.properties.dcode);
        d3.select(this).raise();
        tooltip.innerHTML = `
          <div class="tt-name">เขต${d.district_th} (${d.district_en})</div>
          <div class="tt-zone">${d.zone_bma} · ประชากร ${fmtInt(d.pop_total_2567)} คน</div>
          <div class="tt-row"><span>สูงวัย 60+ / OADR:</span><strong>${fmtDec(d.pct_elderly_60_plus)}% (${fmtDec(d.oadr_60_to_15_59, 1)})</strong></div>
          <div class="tt-row"><span>ดุลเกิด–ตาย (2567):</span><strong>${fmtSigned(d.natural_increase_2567)} คน</strong></div>
          <div class="tt-row"><span>ดุลย้ายถิ่น 10 ปี:</span><strong>${fmtSigned(d.cum_net_migration_10yr)} คน</strong></div>
        `;
        tooltip.hidden = false;
        positionTooltip(event, wrap, tooltip);
      })
      .on('mousemove', (event) => positionTooltip(event, wrap, tooltip))
      .on('mouseleave', () => {
        tooltip.hidden = true;
        // Keep selected district border raised on top
        g.selectAll('path.selected').raise();
      })
      .on('click', (_, f) => selectDistrict(f.properties.dcode, { scrollToCard: false }))
      .on('keydown', (event, f) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          selectDistrict(f.properties.dcode, { scrollToCard: false });
        }
      });

    g.selectAll('path.selected').raise();
    updateMapLegendAndCitation();
  }

  function positionTooltip(event, container, tooltip) {
    const rect = container.getBoundingClientRect();
    let x = event.clientX - rect.left + 14;
    let y = event.clientY - rect.top - 12;
    const tw = tooltip.offsetWidth || 230;
    const th = tooltip.offsetHeight || 110;
    if (x + tw > rect.width - 8) x = event.clientX - rect.left - tw - 14;
    if (y + th > rect.height - 8) y = rect.height - th - 8;
    if (y < 8) y = 8;
    if (x < 8) x = 8;
    tooltip.style.left = `${x}px`;
    tooltip.style.top = `${y}px`;
  }

  function updateMapLegendAndCitation() {
    const p = pal();
    const titleEl = document.getElementById('legend-title');
    const scaleEl = document.getElementById('legend-scale');
    const labelsEl = document.getElementById('legend-labels');
    const citeEl = document.getElementById('map-layer-citation');

    let colors, labels, title, cite;
    colors = p.monoRamp;
    if (STATE.activeLayer === 'aging') {
      title = 'สัดส่วนผู้สูงอายุ 60+ ปี (พ.ศ. 2567)';
      labels = ['น้อย (9.9%)', 'ปานกลาง (18%)', 'มาก (26.7%)'];
      cite = 'ที่มา: ขอบเขต 50 เขต กทม. (BMA Open Data GeoJSON) ผสานข้อมูลโครงสร้างอายุ พ.ศ. 2567 — กรมการปกครอง (DOPA) & สยป. กทม.';
    } else if (STATE.activeLayer === 'vital') {
      title = 'ดุลเกิด–ตายรายเขต ปี พ.ศ. 2567 (คน)';
      labels = ['น้อย (-1,250)', '0', 'มาก (+2,035*)'];
      cite = 'ที่มา: ขอบเขต 50 เขต กทม. (BMA Open Data GeoJSON) ผสานสถิติการเกิด–ตาย ปี พ.ศ. 2567 — สยป. กทม. (ตารางที่ 3-8, 3-9) *3 เขต รพ.ใหญ่มีผลต่อยอดเกิด';
    } else {
      title = 'ดุลย้ายถิ่นสุทธิทะเบียนราษฎร 10 ปี (พ.ศ. 2552–2561)';
      labels = ['น้อย (-85k)', '0', 'มาก (+49k)'];
      cite = 'ที่มา: ขอบเขต 50 เขต กทม. (BMA Open Data GeoJSON) ผสานสถิติย้ายเข้า–ย้ายออกทะเบียนราษฎร 10 ปี (พ.ศ. 2552–2561) — กรมการปกครอง & สยป. กทม.';
    }

    titleEl.textContent = title;
    scaleEl.innerHTML = colors.map((c) => `<span style="background:${c}"></span>`).join('');
    labelsEl.innerHTML = labels.map((l) => `<span>${l}</span>`).join('');
    citeEl.textContent = cite;
  }

  // =========================================================================
  // 4. Act 2 Right: District Report Card (2 Tabs + Diagnosis + Case Studies)
  // =========================================================================
  function selectDistrict(dcode, { scrollToCard = false, updateUrl = true } = {}) {
    if (!STATE.districtMap.has(dcode)) return;
    STATE.selectedDcode = dcode;
    const d = STATE.districtMap.get(dcode);

    if (updateUrl) {
      const url = new URL(window.location.href);
      url.searchParams.set('district', d.district_th);
      window.history.replaceState({}, '', url);
    }

    // Update map highlight without recreating SVG
    d3.selectAll('#bkk-map-svg .district-path')
      .classed('selected', (f) => f.properties.dcode === dcode)
      .classed('dimmed', (f) => !matchesFilters(STATE.districtMap.get(f.properties.dcode)));
    d3.select('#bkk-map-svg .district-path.selected').raise();

    // Sync highlights on diverging bars, scatter dots, and table rows
    d3.selectAll('#diverging-bar-svg .div-bar-row').classed('is-selected', (row) => row.dcode === dcode);
    d3.selectAll('#quadrant-scatter-svg .scatter-dot')
      .attr('r', (row) => (row.dcode === dcode ? 9 : 5.5))
      .attr('stroke-width', (row) => (row.dcode === dcode ? 2.8 : 1.2))
      .attr('stroke', (row) => (row.dcode === dcode ? '#111827' : '#FFFFFF'));
    d3.select('#quadrant-scatter-svg .scatter-dot').filter((row) => row.dcode === dcode).raise();

    document.querySelectorAll('#districts-tbody tr').forEach((tr) => {
      tr.classList.toggle('selected-row', Number(tr.dataset.dcode) === dcode);
    });

    renderReportCard();

    if (scrollToCard) {
      document.getElementById('district-report-card').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function renderReportCard() {
    const d = STATE.districtMap.get(STATE.selectedDcode);
    const sb = STATE.data.scoreboard;
    if (!d) return;

    document.getElementById('rc-zone-pill').textContent = d.zone_bma;
    document.getElementById('rc-title').innerHTML = `เขต${d.district_th} <span class="rc-en">(${d.district_en})</span>`;
    document.getElementById('rc-meta').textContent =
      `รหัสเขต ${d.dcode} · ประชากร ${fmtInt(d.pop_total_2567)} คน · พื้นที่ ${fmtDec(d.area_km2, 2)} ตร.กม. · ความหนาแน่น ${fmtInt(d.pop_density_km2)} คน/ตร.กม.`;

    // --- Tab 1: Overview Numbers ---
    const bkkAvgEld = sb.aging_2567.pct_60_plus_weighted;
    const eldBarPct = Math.min(100, (d.pct_elderly_60_plus / 30) * 100);
    const eldMarkPct = Math.min(100, (bkkAvgEld / 30) * 100);
    const oadrBarPct = Math.min(100, (d.oadr_60_to_15_59 / 50) * 100);
    const oadrMarkPct = Math.min(100, (sb.aging_2567.oadr_weighted / 50) * 100);

    document.getElementById('rc-kpi-grid').innerHTML = `
      <div class="rc-kpi">
        <div class="rc-kpi-label">สัดส่วนผู้สูงอายุ 60+ (อันดับ ${d.rank_elderly_desc}/50)</div>
        <div class="rc-kpi-val ${d.pct_elderly_60_plus >= 20 ? 'warm-text' : 'ink-text'}">${fmtDec(d.pct_elderly_60_plus)}%</div>
        <div class="rc-kpi-sub">OADR ${fmtDec(d.oadr_60_to_15_59, 1)} (ค่าเฉลี่ย กทม. ${fmtDec(bkkAvgEld)}%)</div>
        <div class="bench-track" title="เส้นดำ = ค่าเฉลี่ย กทม. ${fmtDec(bkkAvgEld)}%">
          <div class="bench-fill" style="width:${eldBarPct}%;background:var(--accent-warm)"></div>
          <div class="bench-marker" style="left:${eldMarkPct}%"></div>
        </div>
      </div>
      <div class="rc-kpi">
        <div class="rc-kpi-label">เกิด vs ตาย ปี พ.ศ. 2567</div>
        <div class="rc-kpi-val ${d.natural_increase_2567 < 0 ? 'warm-text' : 'cool-text'}">${fmtSigned(d.natural_increase_2567)} คน</div>
        <div class="rc-kpi-sub">เกิด ${fmtInt(d.births_2567)} · ตาย ${fmtInt(d.deaths_2567)} (อันดับ ${d.rank_natural_asc}/50)</div>
        <div class="bench-track" title="ภาระพึ่งพิงผู้สูงอายุ OADR เทียบค่าเฉลี่ย กทม.">
          <div class="bench-fill" style="width:${oadrBarPct}%;background:var(--accent-amber)"></div>
          <div class="bench-marker" style="left:${oadrMarkPct}%"></div>
        </div>
      </div>
      <div class="rc-kpi">
        <div class="rc-kpi-label">ดุลย้ายถิ่นสุทธิสะสม 10 ปี</div>
        <div class="rc-kpi-val ${d.cum_net_migration_10yr < 0 ? 'warm-text' : 'cool-text'}">${fmtSigned(d.cum_net_migration_10yr)} คน</div>
        <div class="rc-kpi-sub">เข้า ${fmtInt(d.cum_movein_10yr)} · ออก ${fmtInt(d.cum_moveout_10yr)} (พ.ศ. 2552–2561)</div>
      </div>
      <div class="rc-kpi">
        <div class="rc-kpi-label">อันดับความหนาแน่น &amp; ดุลย้ายปี 2561</div>
        <div class="rc-kpi-val ink-text">#${d.rank_density_desc} / 50</div>
        <div class="rc-kpi-sub">ดุลย้ายปี 2561: ${fmtSigned(d.net_migration_2561)} คน (${fmtDec(d.net_migration_rate_2561, 1)}‰)</div>
      </div>
    `;

    document.getElementById('rc-aging-index-note').textContent = `ดัชนีสูงวัย (Aging Index): ${fmtDec(d.aging_index, 1)}`;
    document.getElementById('rc-age-bar').innerHTML = `
      <div class="age-seg age-youth" style="width:${d.pct_youth_0_14}%" title="เด็ก 0–14 ปี: ${d.pct_youth_0_14}%">${d.pct_youth_0_14 >= 10 ? d.pct_youth_0_14.toFixed(1) + '%' : ''}</div>
      <div class="age-seg age-work" style="width:${d.pct_working_15_59}%" title="วัยแรงงาน 15–59 ปี: ${d.pct_working_15_59}%">${d.pct_working_15_59.toFixed(1)}%</div>
      <div class="age-seg age-old" style="width:${d.pct_elderly_60_plus}%" title="ผู้สูงอายุ 60+ ปี: ${d.pct_elderly_60_plus}%">${d.pct_elderly_60_plus >= 10 ? d.pct_elderly_60_plus.toFixed(1) + '%' : ''}</div>
    `;
    document.getElementById('rc-age-legend').innerHTML = `
      <span><i class="sw" style="background:var(--accent-cool)"></i> เด็ก 0–14 ปี: <strong>${fmtDec(d.pct_youth_0_14)}%</strong> (${fmtInt(d.pop_0_14)})</span>
      <span><i class="sw" style="background:#64748B"></i> วัยแรงงาน 15–59 ปี: <strong>${fmtDec(d.pct_working_15_59)}%</strong></span>
      <span><i class="sw" style="background:var(--accent-warm)"></i> สูงวัย 60+ ปี: <strong>${fmtDec(d.pct_elderly_60_plus)}%</strong> (${fmtInt(d.pop_60_plus)})</span>
    `;
    renderAgeSparkline(d);

    // --- Tab 2: Diagnosis & Global Solutions ---
    document.getElementById('rc-problem-badges').innerHTML = d.problem_tags
      .map((t) => `<span class="p-badge ${TAG_CLASS[t] || ''}">${t}</span>`)
      .join('');

    document.getElementById('rc-diagnosis-copy').innerHTML = buildDynamicDiagnosis(d);

    const hospEl = document.getElementById('rc-hospital-note');
    if (d.is_hospital_hub) {
      hospEl.hidden = false;
      hospEl.innerHTML = `<strong>ข้อสังเกตพิเศษ (เขตโรงพยาบาลขนาดใหญ่):</strong> เขต${d.district_th} เป็น 1 ใน 3 เขตโรงเรียนแพทย์ที่กวาดยอดจดทะเบียนเกิดถึง 27.53% ของทั้ง กทม. (เกิด ${fmtInt(d.births_2567)} คน) เพราะแม่จากเขตอื่นมาคลอดที่นี่ ไม่ได้แปลว่ามีครอบครัวอาศัยอยู่หนาแน่นจริง`;
    } else {
      hospEl.hidden = true;
    }

    const casesHtml = d.matched_case_ids.map((cid) => {
      const cs = STATE.caseMap.get(cid);
      if (!cs) return '';
      const refsHtml = cs.references
        .map((r) => `<a href="${r.url}" target="_blank" rel="noopener noreferrer">↗ ${r.label}</a>`)
        .join('');
      return `
        <div class="case-card">
          <div class="case-card-head">
            <h5 class="case-title">${cs.title}</h5>
          </div>
          <span class="case-metric">${cs.metric}</span>
          <p class="case-summary">${cs.summary}</p>
          <p class="case-limit"><strong>ข้อจำกัดใน กทม.:</strong> ${cs.bkk_limitation}</p>
          <div class="case-refs">${refsHtml}</div>
        </div>
      `;
    }).join('');
    document.getElementById('rc-cases-list').innerHTML = casesHtml;
  }

  function buildDynamicDiagnosis(d) {
    const sb = STATE.data.scoreboard;
    const parts = [];
    if (d.pct_elderly_60_plus >= 20) {
      parts.push(`เขต<strong>${d.district_th}</strong>เข้าสู่<em>สังคมสูงวัยสมบูรณ์</em>แล้ว โดยมีผู้สูงอายุ 60+ สูงถึง <strong>${fmtDec(d.pct_elderly_60_plus)}%</strong> (อันดับ ${d.rank_elderly_desc}/50, OADR ${fmtDec(d.oadr_60_to_15_59, 1)}) สูงกว่าค่าเฉลี่ย กทม. (${fmtDec(sb.aging_2567.pct_60_plus_weighted)}%)`);
    } else if (d.pct_elderly_60_plus > sb.aging_2567.median_pct_60_plus) {
      parts.push(`เขต<strong>${d.district_th}</strong>มีสัดส่วนผู้สูงอายุ <strong>${fmtDec(d.pct_elderly_60_plus)}%</strong> (OADR ${fmtDec(d.oadr_60_to_15_59, 1)}) สูงกว่าค่ามัธยฐาน 50 เขต กทม. (${fmtDec(sb.aging_2567.median_pct_60_plus)}%)`);
    } else {
      parts.push(`เขต<strong>${d.district_th}</strong>ยังเป็นเขตรอบนอกที่โครงสร้างประชากรค่อนข้างอ่อนวัย (ผู้สูงอายุ <strong>${fmtDec(d.pct_elderly_60_plus)}%</strong>, เด็ก 0–14 ปี <strong>${fmtDec(d.pct_youth_0_14)}%</strong>)`);
    }

    if (d.cum_net_migration_10yr < 0) {
      parts.push(`ด้านทะเบียนราษฎร 10 ปี มีคนย้ายออกสุทธิ <strong>${fmtSigned(d.cum_net_migration_10yr)} คน</strong>`);
    } else {
      parts.push(`ด้านทะเบียนราษฎร 10 ปี มีคนย้ายเข้าสุทธิ <strong>${fmtSigned(d.cum_net_migration_10yr)} คน</strong> สะท้อนการรองรับครอบครัวที่ย้ายออกจากใจกลางเมือง แต่ยังเสี่ยงต่อภาวะเมืองนอนและภาระการเดินทาง`);
    }

    if (d.natural_increase_2567 < 0) {
      parts.push(`และในปี 2567 ยอดเสียชีวิต (${fmtInt(d.deaths_2567)} คน) แซงการเกิด (${fmtInt(d.births_2567)} คน) สุทธิ <strong>${fmtSigned(d.natural_increase_2567)} คน</strong>`);
    } else {
      parts.push(`ขณะที่สถิติชีพปี 2567 มียอดจดทะเบียนเกิด ${fmtInt(d.births_2567)} คน เทียบกับเสียชีวิต ${fmtInt(d.deaths_2567)} คน (${fmtSigned(d.natural_increase_2567)} คน)`);
    }
    return parts.join(' ');
  }

  function renderAgeSparkline(d) {
    const svg = d3.select('#rc-age-sparkline');
    svg.selectAll('*').remove();
    const W = 420, H = 120, m = { t: 14, r: 16, b: 24, l: 34 };
    const x = d3.scaleLinear().domain([0, 16]).range([m.l, W - m.r]);
    const maxV = Math.max(12, d3.max(d.age_17_pct), d3.max(STATE.bkkAgeAvg));
    const y = d3.scaleLinear().domain([0, maxV]).range([H - m.b, m.t]);

    // 60+ shaded zone (index 12..16)
    svg.append('rect')
      .attr('x', x(11.5)).attr('y', m.t)
      .attr('width', x(16) - x(11.5)).attr('height', H - m.b - m.t)
      .attr('fill', 'rgba(217, 72, 38, 0.08)');

    // Grid & axes
    [0, 5, 10].forEach((v) => {
      svg.append('line')
        .attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(v)).attr('y2', y(v))
        .attr('stroke', '#E2E6ED').attr('stroke-dasharray', '3,3');
      svg.append('text')
        .attr('x', m.l - 5).attr('y', y(v) + 3).attr('text-anchor', 'end')
        .attr('font-size', 9).attr('fill', '#6B7280').text(`${v}%`);
    });

    [0, 4, 8, 12, 16].forEach((idx) => {
      svg.append('text')
        .attr('x', x(idx)).attr('y', H - 6).attr('text-anchor', 'middle')
        .attr('font-size', 9).attr('fill', '#6B7280').text(STATE.data.meta.age_labels[idx]);
    });

    const line = d3.line().x((_, i) => x(i)).y((v) => y(v)).curve(d3.curveMonotoneX);

    // BKK average dashed gray line
    svg.append('path')
      .datum(STATE.bkkAgeAvg)
      .attr('fill', 'none').attr('stroke', '#94A3B8').attr('stroke-width', 1.8).attr('stroke-dasharray', '4,3')
      .attr('d', line);

    // District solid line
    svg.append('path')
      .datum(d.age_17_pct)
      .attr('fill', 'none').attr('stroke', pal().warm).attr('stroke-width', 2.6)
      .attr('d', line);

    svg.append('text')
      .attr('x', x(16)).attr('y', m.t + 10).attr('text-anchor', 'end')
      .attr('font-size', 9).attr('font-weight', 700).attr('fill', pal().warm)
      .text('60+ ปี');
  }

  // =========================================================================
  // 5. Act 3 Charts: Diverging Bar, Quadrant Scatter, Reasons & Household
  // =========================================================================
  function renderDivergingBars() {
    const svg = d3.select('#diverging-bar-svg');
    svg.selectAll('*').remove();

    const sorted = [...STATE.data.districts].sort((a, b) => a.cum_net_migration_10yr - b.cum_net_migration_10yr);
    const rowH = 22, m = { t: 24, r: 58, b: 22, l: 178 };
    const nameX = 114;
    const W = 640, H = m.t + m.b + sorted.length * rowH;
    svg.attr('viewBox', `0 0 ${W} ${H}`);

    const maxAbs = d3.max(sorted, (d) => Math.abs(d.cum_net_migration_10yr));
    const x = d3.scaleLinear().domain([-maxAbs, maxAbs]).range([m.l, W - m.r]);
    const p = pal();

    // Zero axis
    svg.append('line')
      .attr('x1', x(0)).attr('x2', x(0)).attr('y1', m.t - 6).attr('y2', H - m.b)
      .attr('stroke', '#111827').attr('stroke-width', 1.2);

    svg.append('text').attr('x', x(-maxAbs * 0.55)).attr('y', 13).attr('text-anchor', 'middle')
      .attr('font-size', 10.5).attr('font-weight', 700).attr('fill', p.warmDark).text('← ย้ายออกสุทธิ (คน)');
    svg.append('text').attr('x', x(maxAbs * 0.55)).attr('y', 13).attr('text-anchor', 'middle')
      .attr('font-size', 10.5).attr('font-weight', 700).attr('fill', p.coolDark).text('ย้ายเข้าสุทธิ (คน) →');

    const rows = svg.selectAll('g.div-bar-row')
      .data(sorted)
      .join('g')
      .attr('class', (d) => `div-bar-row ${d.dcode === STATE.selectedDcode ? 'is-selected' : ''}`)
      .attr('transform', (_, i) => `translate(0, ${m.t + i * rowH})`)
      .style('cursor', 'pointer')
      .on('click', (_, d) => selectDistrict(d.dcode, { scrollToCard: true }));

    rows.append('rect')
      .attr('x', 0).attr('y', 0).attr('width', W).attr('height', rowH)
      .attr('fill', (d) => (d.dcode === STATE.selectedDcode ? 'rgba(29, 78, 216, 0.10)' : 'transparent'));

    rows.append('text')
      .attr('x', nameX).attr('y', rowH / 2 + 4).attr('text-anchor', 'end')
      .attr('font-size', 10.5).attr('font-weight', (d) => (d.dcode === STATE.selectedDcode ? 700 : 500))
      .attr('fill', '#111827')
      .text((d) => d.district_th);

    rows.append('rect')
      .attr('x', (d) => (d.cum_net_migration_10yr < 0 ? x(d.cum_net_migration_10yr) : x(0)))
      .attr('y', 4)
      .attr('width', (d) => Math.max(2, Math.abs(x(d.cum_net_migration_10yr) - x(0))))
      .attr('height', rowH - 8)
      .attr('rx', 2.5)
      .attr('fill', (d) => (d.cum_net_migration_10yr < 0 ? p.warm : p.cool));

    rows.append('text')
      .attr('x', (d) => (d.cum_net_migration_10yr < 0 ? x(d.cum_net_migration_10yr) - 4 : x(d.cum_net_migration_10yr) + 4))
      .attr('y', rowH / 2 + 3.5)
      .attr('text-anchor', (d) => (d.cum_net_migration_10yr < 0 ? 'end' : 'start'))
      .attr('font-size', 9.5).attr('font-weight', 600)
      .attr('fill', (d) => (d.cum_net_migration_10yr < 0 ? p.warmDark : p.coolDark))
      .text((d) => `${d.cum_net_migration_10yr > 0 ? '+' : ''}${(d.cum_net_migration_10yr / 1000).toFixed(1)}k`);
  }

  function renderQuadrantScatter() {
    const svg = d3.select('#quadrant-scatter-svg');
    svg.selectAll('*').remove();

    const W = 620, H = 480, m = { t: 32, r: 28, b: 54, l: 64 };
    svg.attr('viewBox', `0 0 ${W} ${H}`);

    const districts = STATE.data.districts;
    const medOadr = STATE.data.scoreboard.aging_2567.median_oadr;
    const x = d3.scaleLinear().domain([12, 46]).range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain([-95000, 62000]).range([H - m.b, m.t]);
    const p = pal();

    // Quadrant fills
    svg.append('rect').attr('x', x(medOadr)).attr('y', y(0)).attr('width', W - m.r - x(medOadr)).attr('height', H - m.b - y(0))
      .attr('fill', 'rgba(217, 72, 38, 0.08)');
    svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', x(medOadr) - m.l).attr('height', y(0) - m.t)
      .attr('fill', 'rgba(29, 78, 216, 0.07)');

    // Axes & Reference lines
    svg.append('g').attr('transform', `translate(0, ${H - m.b})`)
      .call(d3.axisBottom(x).ticks(7).tickSizeOuter(0))
      .selectAll('text').attr('font-size', 10.5);
    svg.append('g').attr('transform', `translate(${m.l}, 0)`)
      .call(d3.axisLeft(y).ticks(6).tickFormat((v) => `${v > 0 ? '+' : ''}${v / 1000}k`).tickSizeOuter(0))
      .selectAll('text').attr('font-size', 10.5);

    svg.append('line').attr('x1', x(medOadr)).attr('x2', x(medOadr)).attr('y1', m.t).attr('y2', H - m.b)
      .attr('stroke', '#64748B').attr('stroke-dasharray', '5,4').attr('stroke-width', 1.4);
    svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(0)).attr('y2', y(0))
      .attr('stroke', '#111827').attr('stroke-dasharray', '5,4').attr('stroke-width', 1.4);

    // Axis Titles
    svg.append('text').attr('x', (m.l + W - m.r) / 2).attr('y', H - 12).attr('text-anchor', 'middle')
      .attr('font-size', 11.5).attr('font-weight', 700).attr('fill', '#111827')
      .text('อัตราส่วนพึ่งพิงวัยสูงอายุ OADR (ผู้สูงอายุ 60+ ต่อวัยแรงงาน 100 คน)');
    svg.append('text').attr('transform', 'rotate(-90)').attr('x', -(m.t + H - m.b) / 2).attr('y', 16).attr('text-anchor', 'middle')
      .attr('font-size', 11.5).attr('font-weight', 700).attr('fill', '#111827')
      .text('ดุลย้ายถิ่นสุทธิ 10 ปี (คน)');

    // 4 Quadrant Labels
    svg.append('text').attr('x', m.l + 8).attr('y', m.t + 16).attr('font-size', 10.5).attr('font-weight', 800).attr('fill', p.coolDark)
      .text('ชานเมืองวัยแรงงานขยายตัว (OADR ต่ำ · ย้ายเข้าสุทธิ)');
    svg.append('text').attr('x', W - m.r - 8).attr('y', H - m.b - 10).attr('text-anchor', 'end').attr('font-size', 10.5).attr('font-weight', 800).attr('fill', p.warmDark)
      .text('ใจกลางเมืองวิกฤต (OADR สูง · คนรุ่นใหม่ไหลออก)');
    svg.append('text').attr('x', m.l + 8).attr('y', H - m.b - 10).attr('font-size', 10).attr('font-weight', 600).attr('fill', '#64748B')
      .text('เขตเปลี่ยนผ่าน (OADR ต่ำ · ย้ายออก)');
    svg.append('text').attr('x', W - m.r - 8).attr('y', m.t + 16).attr('text-anchor', 'end').attr('font-size', 10).attr('font-weight', 600).attr('fill', '#64748B')
      .text('สูงวัยแต่รับย้ายเข้า');

    // Dots
    svg.selectAll('circle.scatter-dot')
      .data(districts)
      .join('circle')
      .attr('class', 'scatter-dot')
      .attr('cx', (d) => x(d.oadr_60_to_15_59))
      .attr('cy', (d) => y(d.cum_net_migration_10yr))
      .attr('r', (d) => (d.dcode === STATE.selectedDcode ? 9 : 5.5))
      .attr('fill', (d) => (d.cum_net_migration_10yr < 0 ? p.warm : p.cool))
      .attr('fill-opacity', 0.86)
      .attr('stroke', (d) => (d.dcode === STATE.selectedDcode ? '#111827' : '#FFFFFF'))
      .attr('stroke-width', (d) => (d.dcode === STATE.selectedDcode ? 2.8 : 1.2))
      .style('cursor', 'pointer')
      .on('click', (_, d) => selectDistrict(d.dcode, { scrollToCard: true }))
      .append('title')
      .text((d) => `เขต${d.district_th}: OADR ${d.oadr_60_to_15_59}, ดุลย้ายถิ่น 10 ปี ${fmtSigned(d.cum_net_migration_10yr)} คน`);

    // Direct labels for key anchor districts
    const anchors = {
      'สัมพันธวงศ์': [-6, -10, 'end'],
      'บางรัก': [-6, 14, 'end'],
      'ป้อมปราบศัตรูพ่าย': [0, -10, 'middle'],
      'พระนคร': [-8, 4, 'end'],
      'ราชเทวี': [8, 4, 'start'],
      'ปทุมวัน': [8, -6, 'start'],
      'คลองสามวา': [8, 12, 'start'],
      'หนองจอก': [8, 4, 'start'],
      'ลาดกระบัง': [8, 4, 'start'],
      'สายไหม': [8, -4, 'start'],
      'บางกะปิ': [8, 4, 'start'],
    };
    districts.filter((d) => anchors[d.district_th]).forEach((d) => {
      const [dx, dy, anc] = anchors[d.district_th];
      svg.append('text')
        .attr('x', x(d.oadr_60_to_15_59) + dx)
        .attr('y', y(d.cum_net_migration_10yr) + dy)
        .attr('text-anchor', anc)
        .attr('font-size', 10)
        .attr('font-weight', 700)
        .attr('fill', '#111827')
        .attr('paint-order', 'stroke')
        .attr('stroke', '#FFFFFF')
        .attr('stroke-width', 3)
        .text(d.district_th);
    });
  }

  function renderReasonsChart() {
    const svg = d3.select('#reasons-chart-svg');
    svg.selectAll('*').remove();

    const rows = STATE.data.migration_reasons.filter((r) => r.bkk_share_pct > 0 || r.thailand_share_pct >= 8);
    const W = 600, rowH = 38, m = { t: 28, r: 54, b: 26, l: 190 };
    const H = m.t + m.b + rows.length * rowH;
    svg.attr('viewBox', `0 0 ${W} ${H}`);

    const x = d3.scaleLinear().domain([0, 40]).range([m.l, W - m.r]);
    const p = pal();

    // Legend top
    svg.append('rect').attr('x', m.l).attr('y', 6).attr('width', 12).attr('height', 10).attr('rx', 2).attr('fill', p.warm);
    svg.append('text').attr('x', m.l + 17).attr('y', 15).attr('font-size', 10.5).attr('font-weight', 700).attr('fill', '#111827').text('กรุงเทพมหานคร (%)');
    svg.append('rect').attr('x', m.l + 150).attr('y', 6).attr('width', 12).attr('height', 10).attr('rx', 2).attr('fill', '#94A3B8');
    svg.append('text').attr('x', m.l + 167).attr('y', 15).attr('font-size', 10.5).attr('font-weight', 600).attr('fill', '#4B5563').text('ค่าเฉลี่ยทั่วประเทศ (%)');

    rows.forEach((r, i) => {
      const gy = m.t + i * rowH;
      const shortLbl = r.reason_th.replace(/\s*\(.*?\)/g, '');
      svg.append('text').attr('x', m.l - 10).attr('y', gy + 17).attr('text-anchor', 'end')
        .attr('font-size', 11).attr('font-weight', 600).attr('fill', '#111827').text(shortLbl);

      // BKK bar
      svg.append('rect').attr('x', m.l).attr('y', gy + 3)
        .attr('width', Math.max(2, x(r.bkk_share_pct) - m.l)).attr('height', 12).attr('rx', 3).attr('fill', p.warm);
      svg.append('text').attr('x', x(r.bkk_share_pct) + 5).attr('y', gy + 13)
        .attr('font-size', 10).attr('font-weight', 700).attr('fill', p.warmDark).text(`${r.bkk_share_pct.toFixed(1)}%`);

      // Thailand bar
      svg.append('rect').attr('x', m.l).attr('y', gy + 17)
        .attr('width', Math.max(2, x(r.thailand_share_pct) - m.l)).attr('height', 10).attr('rx', 3).attr('fill', '#94A3B8');
      svg.append('text').attr('x', x(r.thailand_share_pct) + 5).attr('y', gy + 26)
        .attr('font-size', 9.5).attr('font-weight', 600).attr('fill', '#6B7280').text(`${r.thailand_share_pct.toFixed(1)}%`);
    });
  }

  function renderHouseholdChart() {
    const svg = d3.select('#household-chart-svg');
    svg.selectAll('*').remove();

    const rows = STATE.data.household_patterns;
    const W = 580, rowH = 54, m = { t: 28, r: 58, b: 14, l: 175 };
    const H = m.t + m.b + rows.length * rowH;
    svg.attr('viewBox', `0 0 ${W} ${H}`);

    const x = d3.scaleLinear().domain([0, 75]).range([m.l, W - m.r]);
    const p = pal();

    svg.append('rect').attr('x', m.l).attr('y', 6).attr('width', 12).attr('height', 10).attr('rx', 2).attr('fill', p.cool);
    svg.append('text').attr('x', m.l + 17).attr('y', 15).attr('font-size', 10.5).attr('font-weight', 700).attr('fill', '#111827').text('กรุงเทพมหานคร (%)');
    svg.append('rect').attr('x', m.l + 150).attr('y', 6).attr('width', 12).attr('height', 10).attr('rx', 2).attr('fill', '#CBD5E1');
    svg.append('text').attr('x', m.l + 167).attr('y', 15).attr('font-size', 10.5).attr('font-weight', 600).attr('fill', '#4B5563').text('ทั่วประเทศ (%)');

    rows.forEach((r, i) => {
      const gy = m.t + i * rowH;
      const shortLbl = r.pattern.replace(/\s*\(.*?\)/g, '');
      svg.append('text').attr('x', m.l - 10).attr('y', gy + 24).attr('text-anchor', 'end')
        .attr('font-size', 11).attr('font-weight', 700).attr('fill', '#111827').text(shortLbl);

      const barColor = i === 0 ? p.warm : p.cool;
      svg.append('rect').attr('x', m.l).attr('y', gy + 6)
        .attr('width', Math.max(2, x(r.bkk_pct) - m.l)).attr('height', 16).attr('rx', 4).attr('fill', barColor);
      svg.append('text').attr('x', x(r.bkk_pct) + 6).attr('y', gy + 18)
        .attr('font-size', 11).attr('font-weight', 800).attr('fill', barColor).text(`${r.bkk_pct.toFixed(2)}%`);

      svg.append('rect').attr('x', m.l).attr('y', gy + 25)
        .attr('width', Math.max(2, x(r.thailand_pct) - m.l)).attr('height', 12).attr('rx', 3).attr('fill', '#CBD5E1');
      svg.append('text').attr('x', x(r.thailand_pct) + 6).attr('y', gy + 35)
        .attr('font-size', 10).attr('font-weight', 600).attr('fill', '#6B7280').text(`${r.thailand_pct.toFixed(2)}%`);
    });
  }

  // =========================================================================
  // 6. Act 4: Modern Web Guidance Sortable & Filterable 50-District Table
  // =========================================================================
  const collator = new Intl.Collator('th', { numeric: true, sensitivity: 'base' });

  function renderDataTable() {
    const tbody = document.getElementById('districts-tbody');
    tbody.innerHTML = '';

    // Default initial sort: pct_elderly_60_plus descending
    const initialRows = [...STATE.data.districts].sort((a, b) => b.pct_elderly_60_plus - a.pct_elderly_60_plus);

    const frag = document.createDocumentFragment();
    initialRows.forEach((d) => {
      const tr = document.createElement('tr');
      tr.dataset.dcode = String(d.dcode);
      tr.dataset.zone = d.zone_bma;
      tr.dataset.search = `${d.district_th} ${d.district_en} ${d.zone_bma} ${d.problem_tags.join(' ')}`.toLowerCase();
      if (d.dcode === STATE.selectedDcode) tr.classList.add('selected-row');

      tr.innerHTML = `
        <th scope="row" data-value="${d.district_th}">
          ${d.district_th}<span class="td-sub-en">${d.district_en}</span>
        </th>
        <td data-value="${d.zone_bma}">${d.zone_bma}</td>
        <td class="num-col" data-value="${d.pop_total_2567}">${fmtInt(d.pop_total_2567)}</td>
        <td class="num-col ${d.pct_elderly_60_plus >= 20 ? 'num-neg' : ''}" data-value="${d.pct_elderly_60_plus}">${fmtDec(d.pct_elderly_60_plus)}%</td>
        <td class="num-col" data-value="${d.oadr_60_to_15_59}">${fmtDec(d.oadr_60_to_15_59, 1)}</td>
        <td class="num-col" data-value="${d.births_2567}">${fmtInt(d.births_2567)}</td>
        <td class="num-col" data-value="${d.deaths_2567}">${fmtInt(d.deaths_2567)}</td>
        <td class="num-col ${d.natural_increase_2567 < 0 ? 'num-neg' : 'num-pos'}" data-value="${d.natural_increase_2567}">${fmtSigned(d.natural_increase_2567)}</td>
        <td class="num-col ${d.cum_net_migration_10yr < 0 ? 'num-neg' : 'num-pos'}" data-value="${d.cum_net_migration_10yr}">${fmtSigned(d.cum_net_migration_10yr)}</td>
        <td>${d.problem_tags.map((t) => `<span class="p-badge ${TAG_CLASS[t] || ''}">${t}</span>`).join(' ')}</td>
      `;
      tr.addEventListener('click', () => selectDistrict(d.dcode, { scrollToCard: true }));
      frag.appendChild(tr);
    });
    tbody.appendChild(frag);
  }

  function sortTableByButton(button) {
    const table = document.getElementById('districts-table');
    const tbody = document.getElementById('districts-tbody');
    const status = document.getElementById('table-sort-status');
    const th = button.closest('th');
    const direction = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';

    for (const header of table.tHead.rows[0].cells) header.removeAttribute('aria-sort');
    th.setAttribute('aria-sort', direction);

    const idx = th.cellIndex;
    const type = th.dataset.type;
    const factor = direction === 'ascending' ? 1 : -1;

    const rows = [...tbody.rows];
    const getVal = (row) => row.cells[idx].dataset.value ?? row.cells[idx].textContent.trim();
    rows.sort((a, b) =>
      factor * (type === 'number' ? Number(getVal(a)) - Number(getVal(b)) : collator.compare(getVal(a), getVal(b)))
    );

    // Move existing DOM nodes (Modern Web Guidance: preserve row identity & focus)
    for (const row of rows) {
      if (typeof tbody.moveBefore === 'function') {
        tbody.moveBefore(row, null);
      } else {
        tbody.appendChild(row);
      }
    }
    status.textContent = `เรียงลำดับตาม ${button.textContent.trim()} (${direction}) จำนวน ${rows.length} เขต`;
  }

  function filterDataTable() {
    const q = document.getElementById('table-search').value.trim().toLowerCase();
    const z = document.getElementById('table-zone-select').value;
    let visible = 0;
    document.querySelectorAll('#districts-tbody tr').forEach((tr) => {
      const matchZone = z === 'ALL' || tr.dataset.zone === z;
      const matchQuery = !q || tr.dataset.search.includes(q);
      const show = matchZone && matchQuery;
      tr.hidden = !show;
      if (show) visible++;
    });
    document.getElementById('table-row-count').textContent = `แสดง ${visible} / 50 เขต`;
  }

  function renderGlobalReferences() {
    const list = document.getElementById('global-references-list');
    const items = [];
    STATE.data.case_studies.forEach((cs) => {
      cs.references.forEach((ref) => {
        items.push(`<li><strong>${cs.country}:</strong> <a href="${ref.url}" target="_blank" rel="noopener noreferrer">${ref.label}</a></li>`);
      });
    });
    list.innerHTML = items.join('');
  }

  // =========================================================================
  // 7. Compare 2 Districts Modal (<dialog>)
  // =========================================================================
  function openCompareModal() {
    const dialog = document.getElementById('compare-dialog');
    const selA = document.getElementById('cmp-select-a');
    const selB = document.getElementById('cmp-select-b');

    if (!selA.options.length) {
      const sorted = [...STATE.data.districts].sort((a, b) => collator.compare(a.district_th, b.district_th));
      sorted.forEach((d) => {
        selA.add(new Option(`${d.district_th} (${d.zone_bma})`, d.dcode));
        selB.add(new Option(`${d.district_th} (${d.zone_bma})`, d.dcode));
      });
    }

    const cur = STATE.districtMap.get(STATE.selectedDcode);
    selA.value = String(cur.dcode);
    // Default comparison: opposite pole (Khlong Sam Wa vs Samphanthawong)
    const opp = cur.cum_net_migration_10yr < 0
      ? STATE.data.districts.find((d) => d.district_th === 'คลองสามวา')
      : STATE.data.districts.find((d) => d.district_th === 'สัมพันธวงศ์');
    selB.value = String((opp && opp.dcode !== cur.dcode) ? opp.dcode : STATE.data.districts[0].dcode);

    renderCompareBody();
    dialog.showModal();
  }

  function renderCompareBody() {
    const a = STATE.districtMap.get(Number(document.getElementById('cmp-select-a').value));
    const b = STATE.districtMap.get(Number(document.getElementById('cmp-select-b').value));
    if (!a || !b) return;

    document.getElementById('compare-content').innerHTML = `
      <table class="cmp-grid-table">
        <thead>
          <tr>
            <th>ตัวชี้วัด</th>
            <th style="text-align:center;color:var(--accent-warm-dark)">เขต${a.district_th}</th>
            <th style="text-align:center;color:var(--accent-cool-dark)">เขต${b.district_th}</th>
          </tr>
        </thead>
        <tbody>
          <tr><td>กลุ่มเขต กทม.</td><td class="cmp-val">${a.zone_bma}</td><td class="cmp-val">${b.zone_bma}</td></tr>
          <tr><td>ประชากรรวม (พ.ศ. 2567)</td><td class="cmp-val">${fmtInt(a.pop_total_2567)} คน</td><td class="cmp-val">${fmtInt(b.pop_total_2567)} คน</td></tr>
          <tr><td>ความหนาแน่น</td><td class="cmp-val">${fmtInt(a.pop_density_km2)} คน/ตร.กม.</td><td class="cmp-val">${fmtInt(b.pop_density_km2)} คน/ตร.กม.</td></tr>
          <tr><td>ผู้สูงอายุ 60+ ปี (%)</td><td class="cmp-val">${fmtDec(a.pct_elderly_60_plus)}% (#${a.rank_elderly_desc})</td><td class="cmp-val">${fmtDec(b.pct_elderly_60_plus)}% (#${b.rank_elderly_desc})</td></tr>
          <tr><td>OADR (60+ / 15–59)</td><td class="cmp-val">${fmtDec(a.oadr_60_to_15_59, 1)}</td><td class="cmp-val">${fmtDec(b.oadr_60_to_15_59, 1)}</td></tr>
          <tr><td>เกิด / ตาย (พ.ศ. 2567)</td><td class="cmp-val">${fmtInt(a.births_2567)} / ${fmtInt(a.deaths_2567)} (${fmtSigned(a.natural_increase_2567)})</td><td class="cmp-val">${fmtInt(b.births_2567)} / ${fmtInt(b.deaths_2567)} (${fmtSigned(b.natural_increase_2567)})</td></tr>
          <tr><td>ดุลย้ายถิ่นสุทธิ 10 ปี</td><td class="cmp-val">${fmtSigned(a.cum_net_migration_10yr)} คน</td><td class="cmp-val">${fmtSigned(b.cum_net_migration_10yr)} คน</td></tr>
          <tr><td>แท็กปัญหา</td><td class="cmp-val">${a.problem_tags.join(', ')}</td><td class="cmp-val">${b.problem_tags.join(', ')}</td></tr>
        </tbody>
      </table>
    `;

    // Dual-line 17 age groups comparison
    const svg = d3.select('#compare-age-svg');
    svg.selectAll('*').remove();
    const W = 760, H = 220, m = { t: 24, r: 24, b: 34, l: 42 };
    const x = d3.scaleLinear().domain([0, 16]).range([m.l, W - m.r]);
    const maxV = Math.max(12, d3.max(a.age_17_pct), d3.max(b.age_17_pct));
    const y = d3.scaleLinear().domain([0, maxV]).range([H - m.b, m.t]);
    const p = pal();

    svg.append('rect').attr('x', x(11.5)).attr('y', m.t).attr('width', x(16) - x(11.5)).attr('height', H - m.b - m.t)
      .attr('fill', 'rgba(217, 72, 38, 0.08)');
    svg.append('text').attr('x', (x(11.5) + x(16)) / 2).attr('y', m.t + 13).attr('text-anchor', 'middle')
      .attr('font-size', 10.5).attr('font-weight', 700).attr('fill', p.warmDark).text('โซนสูงวัย 60+ ปี');

    [0, 3, 6, 9, 12].forEach((v) => {
      svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(v)).attr('y2', y(v))
        .attr('stroke', '#E2E6ED').attr('stroke-dasharray', '3,3');
      svg.append('text').attr('x', m.l - 6).attr('y', y(v) + 3.5).attr('text-anchor', 'end')
        .attr('font-size', 10).attr('fill', '#6B7280').text(`${v}%`);
    });
    STATE.data.meta.age_labels.forEach((lbl, idx) => {
      if (idx % 2 === 0 || idx === 16) {
        svg.append('text').attr('x', x(idx)).attr('y', H - 10).attr('text-anchor', 'middle')
          .attr('font-size', 10).attr('fill', '#4B5563').text(lbl);
      }
    });

    const line = d3.line().x((_, i) => x(i)).y((v) => y(v)).curve(d3.curveMonotoneX);
    svg.append('path').datum(a.age_17_pct).attr('fill', 'none').attr('stroke', p.warm).attr('stroke-width', 3).attr('d', line);
    svg.append('path').datum(b.age_17_pct).attr('fill', 'none').attr('stroke', p.cool).attr('stroke-width', 3).attr('d', line);

    // Legend
    svg.append('line').attr('x1', m.l).attr('x2', m.l + 18).attr('y1', 10).attr('y2', 10).attr('stroke', p.warm).attr('stroke-width', 3);
    svg.append('text').attr('x', m.l + 24).attr('y', 14).attr('font-size', 11).attr('font-weight', 700).attr('fill', p.warmDark).text(`เขต${a.district_th}`);
    svg.append('line').attr('x1', m.l + 170).attr('x2', m.l + 188).attr('y1', 10).attr('y2', 10).attr('stroke', p.cool).attr('stroke-width', 3);
    svg.append('text').attr('x', m.l + 194).attr('y', 14).attr('font-size', 11).attr('font-weight', 700).attr('fill', p.coolDark).text(`เขต${b.district_th}`);
  }

  // =========================================================================
  // 8. Event Wiring (Search, Tabs, Layer/Zone/Scoreboard Filters, Share, Export)
  // =========================================================================
  function bindEvents() {
    // Quick Search focus
    document.getElementById('btn-quick-search').addEventListener('click', () => {
      const inp = document.getElementById('district-search-input');
      inp.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => inp.focus(), 250);
    });

    // Share Link button
    document.getElementById('btn-share-page').addEventListener('click', copyDistrictLink);

    // Color Palette Toggle
    document.getElementById('btn-palette-toggle').addEventListener('click', () => {
      STATE.palette = STATE.palette === 'default' ? 'rocket' : 'default';
      document.documentElement.dataset.palette = STATE.palette;
      renderMap();
      renderReportCard();
      renderDivergingBars();
      renderQuadrantScatter();
      renderReasonsChart();
      renderHouseholdChart();
      showToast(
        STATE.palette === 'default'
          ? 'ชุดสี: Default (Color-blind Safe ส้มแดง–น้ำเงิน)'
          : 'ชุดสี: Rocket Media Lab Editorial (แดงกุหลาบ–เขียวอมฟ้า)'
      );
    });

    // Data Notes Modal
    document.getElementById('btn-open-notes').addEventListener('click', () => {
      document.getElementById('notes-dialog').showModal();
    });

    // Scoreboard Proportional Bar Filters
    const filterLabels = {
      'vital-deficit': 'เขตที่คนตายมากกว่าเกิด (30 เขต)',
      'vital-surplus': 'เขตที่คนเกิดมากกว่าตาย (20 เขต)',
      'mig-out': 'เขตที่คนย้ายออกสุทธิ 10 ปี (38 เขต)',
      'mig-in': 'เขตที่คนย้ายเข้าสุทธิ 10 ปี (12 เขต)',
    };
    document.querySelectorAll('[data-sb-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const f = btn.dataset.sbFilter;
        STATE.activeSbFilter = STATE.activeSbFilter === f ? null : f;
        document.querySelectorAll('[data-sb-filter]').forEach((b) =>
          b.classList.toggle('active-sb', b.dataset.sbFilter === STATE.activeSbFilter)
        );
        if (STATE.activeSbFilter) {
          const targetLayer = STATE.activeSbFilter.startsWith('vital') ? 'vital' : 'migration';
          setMapLayer(targetLayer);
          document.getElementById('active-filter-text').textContent = `กำลังกรอง: ${filterLabels[STATE.activeSbFilter]}`;
          document.getElementById('active-filter-banner').hidden = false;
          document.getElementById('act-2').scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          document.getElementById('active-filter-banner').hidden = true;
          renderMap();
        }
      });
    });

    document.getElementById('btn-clear-sb-filter').addEventListener('click', () => {
      STATE.activeSbFilter = null;
      document.querySelectorAll('[data-sb-filter]').forEach((b) => b.classList.remove('active-sb'));
      document.getElementById('active-filter-banner').hidden = true;
      renderMap();
    });

    // Map Layer Toggle Buttons
    document.querySelectorAll('.layer-btn').forEach((btn) => {
      btn.addEventListener('click', () => setMapLayer(btn.dataset.layer));
    });

    // 6-Zone Filter Pills
    document.querySelectorAll('.zone-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.activeZone = btn.dataset.zone;
        document.querySelectorAll('.zone-pill').forEach((b) => b.classList.toggle('active', b === btn));
        renderMap();
      });
    });

    // District Autocomplete Search
    const searchInput = document.getElementById('district-search-input');
    const dropdown = document.getElementById('search-dropdown');

    function updateDropdown() {
      const q = searchInput.value.trim().toLowerCase();
      if (!q) {
        dropdown.hidden = true;
        searchInput.setAttribute('aria-expanded', 'false');
        return;
      }
      const matches = STATE.data.districts.filter(
        (d) => d.district_th.toLowerCase().includes(q) || d.district_en.toLowerCase().includes(q)
      ).slice(0, 10);

      if (!matches.length) {
        dropdown.innerHTML = '<li><button type="button" disabled>ไม่พบชื่อเขตที่ค้นหา</button></li>';
      } else {
        dropdown.innerHTML = matches.map((d) => `
          <li>
            <button type="button" data-dcode="${d.dcode}">
              <span><strong>${d.district_th}</strong> (${d.district_en})</span>
              <span class="sd-zone">${d.zone_bma}</span>
            </button>
          </li>
        `).join('');
        dropdown.querySelectorAll('button[data-dcode]').forEach((b) => {
          b.addEventListener('click', () => {
            selectDistrict(Number(b.dataset.dcode));
            searchInput.value = STATE.districtMap.get(Number(b.dataset.dcode)).district_th;
            dropdown.hidden = true;
            searchInput.setAttribute('aria-expanded', 'false');
          });
        });
      }
      dropdown.hidden = false;
      searchInput.setAttribute('aria-expanded', 'true');
    }

    searchInput.addEventListener('input', updateDropdown);
    searchInput.addEventListener('focus', updateDropdown);
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        dropdown.hidden = true;
        searchInput.setAttribute('aria-expanded', 'false');
      } else if (e.key === 'Enter') {
        const first = dropdown.querySelector('button[data-dcode]');
        if (first) {
          e.preventDefault();
          first.click();
        }
      }
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.search-box')) {
        dropdown.hidden = true;
        searchInput.setAttribute('aria-expanded', 'false');
      }
    });

    // Quick Jump Chips
    document.querySelectorAll('.chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = STATE.data.districts.find((d) => d.district_th === btn.dataset.jump);
        if (found) {
          selectDistrict(found.dcode);
          searchInput.value = found.district_th;
        }
      });
    });

    // Accessible 2-Tab Switching (Report Card)
    const tabOverview = document.getElementById('tab-overview');
    const tabDiagnosis = document.getElementById('tab-diagnosis');
    const panelOverview = document.getElementById('panel-overview');
    const panelDiagnosis = document.getElementById('panel-diagnosis');

    function activateTab(which) {
      const isOv = which === 'overview';
      tabOverview.setAttribute('aria-selected', String(isOv));
      tabDiagnosis.setAttribute('aria-selected', String(!isOv));
      panelOverview.hidden = !isOv;
      panelDiagnosis.hidden = isOv;
      panelOverview.tabIndex = isOv ? 0 : -1;
      panelDiagnosis.tabIndex = !isOv ? 0 : -1;
    }

    tabOverview.addEventListener('click', () => activateTab('overview'));
    tabDiagnosis.addEventListener('click', () => activateTab('diagnosis'));
    [tabOverview, tabDiagnosis].forEach((tab) => {
      tab.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const next = tab === tabOverview ? tabDiagnosis : tabOverview;
          next.focus();
          activateTab(next === tabOverview ? 'overview' : 'diagnosis');
        }
      });
    });

    // Compare Modal
    document.getElementById('btn-compare-district').addEventListener('click', openCompareModal);
    document.getElementById('cmp-select-a').addEventListener('change', renderCompareBody);
    document.getElementById('cmp-select-b').addEventListener('change', renderCompareBody);

    // Export Report Card PNG + Copy Link
    document.getElementById('btn-export-card').addEventListener('click', exportReportCardPng);

    // Table Search, Zone Filter & Modern Web Guidance Sortable Command + Fallback
    document.getElementById('table-search').addEventListener('input', filterDataTable);
    document.getElementById('table-zone-select').addEventListener('change', filterDataTable);

    const table = document.getElementById('districts-table');
    table.addEventListener('command', (event) => {
      if (event.command === '--sort') sortTableByButton(event.source);
    });
    if (!('commandForElement' in HTMLButtonElement.prototype)) {
      for (const button of table.tHead.querySelectorAll('button[command="--sort"]')) {
        button.addEventListener('click', () => sortTableByButton(button));
      }
    }
  }

  function setMapLayer(layer) {
    STATE.activeLayer = layer;
    document.querySelectorAll('.layer-btn').forEach((b) => {
      const act = b.dataset.layer === layer;
      b.classList.toggle('active', act);
      b.setAttribute('aria-pressed', String(act));
    });
    renderMap();
  }

  async function copyDistrictLink() {
    const d = STATE.districtMap.get(STATE.selectedDcode);
    const url = new URL(window.location.href);
    if (d) url.searchParams.set('district', d.district_th);
    try {
      await navigator.clipboard.writeText(url.toString());
      showToast(`คัดลอกลิงก์เขต${d ? d.district_th : ''}เรียบร้อยแล้ว`);
    } catch {
      showToast(`ลิงก์พร้อมแชร์: ?district=${d ? d.district_th : ''}`);
    }
  }

  async function exportReportCardPng() {
    const d = STATE.districtMap.get(STATE.selectedDcode);
    const card = document.getElementById('district-report-card');
    await copyDistrictLink();
    if (typeof window.html2canvas !== 'function') {
      showToast(`คัดลอกลิงก์เขต${d.district_th}แล้ว (ไม่สามารถโหลด html2canvas)`);
      return;
    }
    try {
      showToast(`กำลังบันทึกการ์ดเขต${d.district_th} เป็นภาพ PNG...`);
      const canvas = await window.html2canvas(card, { scale: 2, backgroundColor: '#FFFFFF', useCORS: true });
      const link = document.createElement('a');
      link.download = `BKK_DATA_INVESTIGATION_${d.district_en.replace(/\s+/g, '_')}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      showToast(`บันทึกภาพ PNG เขต${d.district_th} และคัดลอกลิงก์แล้ว!`);
    } catch (err) {
      console.error('Export PNG failed:', err);
      showToast('คัดลอกลิงก์แล้ว (การส่งออกภาพ PNG ติดข้อจำกัดเบราว์เซอร์)');
    }
  }

  // Bottom Sticky 4-Act Scroll-Spy
  function setupScrollSpy() {
    const sections = document.querySelectorAll('section[data-act]');
    const links = document.querySelectorAll('[data-act-link]');
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const act = entry.target.dataset.act;
            links.forEach((a) => a.classList.toggle('active', a.dataset.actLink === act));
          }
        });
      },
      { rootMargin: '-25% 0px -55% 0px', threshold: 0 }
    );
    sections.forEach((s) => io.observe(s));
  }

  // Modern Web Guidance light-dismiss fallback where <dialog closedby="any"> is missing
  function setupDialogClosedByFallback() {
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e, dialog) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
        let pressedOutside = false;
        dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, dialog); });
        dialog.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e, dialog)) dialog.close(); });
      }
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
