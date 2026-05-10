/**
 * AGC Sales Pulse — app.js
 * ============================================================
 * All application logic, separated from markup and styles.
 *
 * Sections:
 *   1. Configuration
 *   2. Application state
 *   3. Bootstrap
 *   4. Data fetching (JSONP to Google Apps Script)
 *   5. Month bar
 *   6. Dashboard rendering
 *   7. Card builder
 *   8. Utility helpers
 * ============================================================
 */


/* ── 1. Configuration ─────────────────────────────────────── */

/**
 * @const {string} GAS_URL
 * ⚠️  Replace this with your deployed Google Apps Script Web App URL.
 *    Deploy settings: Execute as → Me, Who has access → Anyone
 */
const GAS_URL =
  'https://script.google.com/macros/s/AKfycbwAe7iELza1O9C2GtUju5QTRahZPekzUAFFNO5A7bIIRMpHPaVtoNr_XVgjGWNoiF5ZCw/exec';

/**
 * Metric name fragments that are "lower is better" (e.g. return rate).
 * Any metric whose name contains one of these strings is treated as inverse.
 * @const {string[]}
 */
const INVERSE_METRICS = ['return rate', 'return'];

/**
 * Threshold (%) above which an inverse metric is considered a breach.
 * E.g. a return rate > 5 % of target = LIMIT EXCEEDED.
 * @const {number}
 */
const RETURN_RATE_LIMIT = 5;


/* ── 2. Application state ─────────────────────────────────── */

/** @type {Object} Full dataset keyed by month name */
let allData = {};

/** @type {string[]} Ordered list of month keys returned by the API */
let allMonths = [];


/* ── 3. Bootstrap ─────────────────────────────────────────── */

document.addEventListener('DOMContentLoaded', () => {
  // Wire up the refresh button
  document.getElementById('refreshBtn').addEventListener('click', fetchData);

  // Initial data load
  fetchData();
});


/* ── 4. Data fetching ─────────────────────────────────────── */

/**
 * Fetches performance data from the Google Apps Script endpoint via JSONP
 * (required because GAS does not support CORS for browser fetch).
 * On success, populates allData / allMonths and renders the dashboard.
 */
function fetchData() {
  showState('loading');

  const btn = document.getElementById('refreshBtn');
  btn.classList.add('spinning');

  // Unique callback name prevents collisions on rapid re-fetches
  const cbName = 'kpi_' + Date.now();
  const tag    = document.createElement('script');

  /**
   * JSONP callback — invoked by the GAS response script
   * @param {Object} res  { success, data, months, error }
   */
  window[cbName] = function (res) {
    // Clean up JSONP artefacts
    delete window[cbName];
    tag.remove();
    btn.classList.remove('spinning');

    if (!res.success) {
      showState('error', res.error || 'Server error.');
      return;
    }

    allData   = res.data   || {};
    allMonths = res.months || [];

    if (!allMonths.length) {
      showState('error', 'Sheet is empty — add data first.');
      return;
    }

    // Render UI
    buildMonthPills();
    selectMonth(allMonths[allMonths.length - 1]); // default to most recent month

    document.getElementById('dashboard').style.display  = 'block';
    document.getElementById('stateLoading').style.display = 'none';

    // Stamp last-updated time in header
    const now     = new Date();
    const dateStr = now.toLocaleDateString('en-IN',  { day: '2-digit', month: 'short', year: 'numeric' });
    const timeStr = now.toLocaleTimeString('en-IN',  { hour: '2-digit', minute: '2-digit' });

    document.getElementById('lastUpdatedTime').textContent = dateStr + ', ' + timeStr;
    document.getElementById('lastUpdatedBadge').style.display = 'flex';

    // Footer sync label
    document.getElementById('footer').textContent = 'Last synced · ' + timeStr;
  };

  tag.onerror = () => {
    delete window[cbName];
    tag.remove();
    btn.classList.remove('spinning');
    showState(
      'error',
      'Cannot reach server.\n\n' +
      '1. Make sure GAS_URL is set correctly in js/app.js.\n' +
      '2. Redeploy with "Who has access: Anyone".'
    );
  };

  // Append cache-busting timestamp to avoid stale CDN/browser cache
  tag.src = `${GAS_URL}?callback=${cbName}&t=${Date.now()}`;
  document.head.appendChild(tag);
}


/* ── 5. Month bar ─────────────────────────────────────────── */

/**
 * Builds the scrollable pill bar from the list of available months.
 * Clears existing pills before rebuilding (safe to call on refresh).
 */
function buildMonthPills() {
  const bar = document.getElementById('monthBar');
  bar.innerHTML = '';

  allMonths.forEach(m => {
    const btn       = document.createElement('button');
    btn.className   = 'month-pill';
    btn.textContent = cap(m);
    btn.dataset.m   = m;
    btn.addEventListener('click', () => selectMonth(m));
    bar.appendChild(btn);
  });
}

/**
 * Activates a month pill and renders the corresponding month's data.
 * @param {string} m  Month key (lowercase, e.g. "april")
 */
function selectMonth(m) {
  // Toggle active class on pills
  document.querySelectorAll('.month-pill').forEach(b =>
    b.classList.toggle('active', b.dataset.m === m)
  );

  // Update the blue month badge in the header
  const badge = document.getElementById('activeMonthBadge');
  if (badge) badge.textContent = cap(m);

  renderMonth(m);
}


/* ── 6. Dashboard rendering ───────────────────────────────── */

/**
 * Computes summary totals (company sales, van+other, collection)
 * from the raw people object for a given month.
 *
 * Rules:
 *  - companySales : all non-collection roles with a "sales" metric (excl. van/other)
 *  - vanOther     : coordinators' van + other metrics
 *  - collection   : coordinators' collection metric only
 *
 * @param  {Object} people  month's data keyed by person name
 * @returns {{ companySales: number, vanOther: number, collection: number }}
 */
function computeSummary(people) {
  let companySales = 0;
  let vanOther     = 0;
  let collection   = 0;

  Object.values(people).forEach(person => {
    const role      = (person.role || '').toLowerCase();
    const isCoord   = role.includes('coordinator');
    const isCollect = role.includes('collection');

    (person.metrics || []).forEach(m => {
      const nm  = (m.metric || '').toLowerCase();
      const val = m.achieved || 0;

      if (!isCollect && nm.includes('sales') && !nm.includes('van') && !nm.includes('other')) {
        companySales += val;
      }
      if (isCoord && (nm.includes('van') || nm.includes('other'))) {
        vanOther += val;
      }
      if (isCoord && nm.includes('collection')) {
        collection += val;
      }
    });
  });

  return { companySales, vanOther, collection };
}

/**
 * Renders all cards for the selected month and updates the summary bar.
 * @param {string} month  Month key
 */
function renderMonth(month) {
  const grid   = document.getElementById('teamGrid');
  const empty  = document.getElementById('stateEmpty');
  const label  = document.getElementById('sectionLabel');
  const mcount = document.getElementById('memberCount');

  label.textContent = cap(month) + ' · Team Performance';
  grid.innerHTML    = '';

  const people = allData[month];

  if (!people || !Object.keys(people).length) {
    empty.style.display = 'flex';
    clearSummary();
    return;
  }

  empty.style.display = 'none';

  // Update summary totals
  const s = computeSummary(people);
  document.getElementById('sumCompanySales').textContent = fmt(s.companySales);
  document.getElementById('sumDistribSales').textContent = fmt(s.vanOther);
  document.getElementById('sumCollection').textContent   = fmt(s.collection);

  // Sort descending by overall score, then render cards
  const sorted = Object.entries(people)
    .sort(([, a], [, b]) => (b.overallScore ?? -1) - (a.overallScore ?? -1));

  mcount.textContent = sorted.length + ' members';

  sorted.forEach(([name, p], i) => {
    grid.appendChild(makeCard(name, p, i, i + 1));
  });
}

/**
 * Resets the summary bar to placeholder dashes (used when no data exists).
 */
function clearSummary() {
  ['sumCompanySales', 'sumDistribSales', 'sumCollection'].forEach(id => {
    document.getElementById(id).textContent = '—';
  });
}


/* ── 7. Card builder ──────────────────────────────────────── */

/**
 * Creates and returns a person card DOM element.
 *
 * @param {string} name    Person's full name
 * @param {Object} person  { role, region, overallScore, metrics[] }
 * @param {number} idx     Zero-based position (for staggered animation delay)
 * @param {number} rank    One-based rank (medals for top 3)
 * @returns {HTMLElement}
 */
function makeCard(name, person, idx, rank) {
  const el       = document.createElement('div');
  el.className   = 'person-card';
  if (rank <= 3) el.classList.add('rank-' + rank);

  // Stagger entrance animation
  el.style.animationDelay = (idx * 0.06) + 's';

  // Avatar colour variant based on role
  const roleLow = (person.role || '').toLowerCase();
  const avClass = roleLow.includes('coordinator') ? 'coord'
                : roleLow.includes('collection')  ? 'coll' : '';

  const sc      = person.overallScore;
  const scClass = grade(sc);

  // Rank display: medal emoji for top 3, numeric badge for rest
  const rankHtml = rank <= 3
    ? `<div class="rank-medal">${['🥇', '🥈', '🥉'][rank - 1]}</div>`
    : `<div class="rank-badge">#${rank}</div>`;

  // Overall score block (omitted if null/undefined)
  const scoreHtml = sc !== null && sc !== undefined
    ? `<div class="score-num ${scClass}">${sc}<span class="score-unit">%</span></div>
       <div class="score-lbl">Overall</div>`
    : '';

  // Build metric rows
  const metricsHtml = (person.metrics || []).map(m => buildMetricRow(m, idx)).join('');

  el.innerHTML = `
    <div class="card-head">
      <div class="avatar ${avClass}">${initials(name)}</div>
      <div class="card-info">
        <div class="card-name">${name}</div>
        <div class="card-role">${person.role || ''}</div>
        ${person.region ? `<div class="card-region">${person.region}</div>` : ''}
      </div>
      <div class="overall-score">
        ${scoreHtml}
      </div>
      ${rankHtml}
    </div>
    <div class="metrics">${metricsHtml}</div>
  `;

  // Animate progress bars after paint (rAF ensures layout is settled)
  requestAnimationFrame(() => {
    el.querySelectorAll('.prog-fill[data-width]').forEach(bar => {
      setTimeout(() => {
        bar.style.width = bar.dataset.width;
      }, 100 + idx * 55);
    });
  });

  return el;
}

/**
 * Returns the HTML string for a single metric row.
 * Handles both normal (higher = better) and inverse (lower = better) metrics.
 *
 * @param {Object} m    Metric object { metric, achieved, target, weightage, pct }
 * @param {number} idx  Card index (used for progress bar animation stagger)
 * @returns {string}
 */
function buildMetricRow(m, idx) {
  const isInverse = INVERSE_METRICS.some(kw => (m.metric || '').toLowerCase().includes(kw));
  const ach = m.achieved  !== null && m.achieved  !== undefined ? fmt(m.achieved)  : '—';
  const tgt = m.target    !== null && m.target    !== undefined ? fmt(m.target)    : '—';
  const wgt = m.weightage !== null && m.weightage !== undefined
    ? `<span class="metric-weight">${m.weightage}%</span>` : '';

  if (isInverse) {
    // Inverse metric: flag breach if achieved rate exceeds RETURN_RATE_LIMIT
    const rawPct   = m.pct;
    const isBreach = rawPct !== null && rawPct !== undefined && rawPct > RETURN_RATE_LIMIT;

    const badgeHtml = isBreach
      ? `<span class="breach-badge">LIMIT EXCEEDED</span>`
      : `<span class="metric-pct-badge great">${rawPct !== null ? rawPct + '%' : '—'}</span>`;

    const barClass = isBreach ? 'breach' : 'great';
    const rowClass = isBreach ? 'metric-row inverse-breach' : 'metric-row';

    // Bar fills proportionally up to the limit (capped at 100 %)
    const fillPct = rawPct !== null
      ? Math.min((rawPct / RETURN_RATE_LIMIT) * 100, 100)
      : 0;

    return `
      <div class="${rowClass}">
        <div class="metric-top">
          <div class="metric-name-wrap">
            <span class="metric-name">${m.metric}</span>${wgt}
          </div>
          <div class="metric-right">
            <span class="metric-numbers"><strong>${ach}</strong> / ${tgt}</span>
            ${badgeHtml}
          </div>
        </div>
        <div class="prog-track">
          <div class="prog-fill ${barClass}" style="width:0%" data-width="${fillPct.toFixed(1)}%"></div>
        </div>
      </div>`;
  }

  // Normal metric: higher achievement % = better grade
  const g    = grade(m.pct);
  const pct  = m.pct !== null ? m.pct + '%' : '—';
  const fill = m.pct !== null ? Math.min(m.pct, 100) + '%' : '0%';

  return `
    <div class="metric-row">
      <div class="metric-top">
        <div class="metric-name-wrap">
          <span class="metric-name">${m.metric}</span>${wgt}
        </div>
        <div class="metric-right">
          <span class="metric-numbers"><strong>${ach}</strong> / ${tgt}</span>
          <span class="metric-pct-badge ${g}">${pct}</span>
        </div>
      </div>
      <div class="prog-track">
        <div class="prog-fill ${g}" style="width:0%" data-width="${fill}"></div>
      </div>
    </div>`;
}


/* ── 8. Utility helpers ───────────────────────────────────── */

/**
 * Maps a percentage value to a CSS grade class.
 * Normal metrics: ≥80 = great, ≥50 = good, else poor.
 * @param {number|null} pct
 * @returns {'great'|'good'|'poor'|'na'}
 */
function grade(pct) {
  if (pct === null || pct === undefined) return 'na';
  if (pct >= 80) return 'great';
  if (pct >= 50) return 'good';
  return 'poor';
}

/**
 * Generates up to 2-character initials from a full name.
 * @param {string} name
 * @returns {string}
 */
function initials(name) {
  return name.trim()
    .split(/\s+/)
    .map(w => w[0] || '')
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

/**
 * Capitalises the first character of a string.
 * @param {string} s
 * @returns {string}
 */
function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Formats a number for Indian locale display:
 *   ≥1 Cr  → "X.XXCr"
 *   ≥1 L   → "X.XXL"
 *   ≥1 K   → "X.XK"
 *   else   → locale string (en-IN)
 *
 * @param {number|null} n
 * @returns {string}
 */
function fmt(n) {
  if (n === null || n === undefined) return '—';
  if (n >= 10_000_000) return (n / 10_000_000).toFixed(2) + 'Cr';
  if (n >= 100_000)    return (n / 100_000).toFixed(2)    + 'L';
  if (n >= 1_000)      return (n / 1_000).toFixed(1)      + 'K';
  return n.toLocaleString('en-IN');
}

/**
 * Shows or hides global UI state screens (loading / error).
 * Hides the dashboard while a state screen is active.
 *
 * @param {'loading'|'error'} type
 * @param {string} [msg]  Error message for the error state
 */
function showState(type, msg) {
  document.getElementById('stateLoading').style.display = type === 'loading' ? 'flex' : 'none';
  document.getElementById('stateError').style.display   = type === 'error'   ? 'flex' : 'none';

  if (type !== 'loading') {
    document.getElementById('dashboard').style.display = 'none';
  }

  if (msg) {
    document.getElementById('errMsg').textContent = msg;
  }
}
