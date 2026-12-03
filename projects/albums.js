/* 活動紀錄：讀取相簿清單（支援 [data-albums] 的 data-csv 或預設 CSV，並保留 #albums 備援），
 * 依年份分組（新的在前），畫成卡片，按鈕連到 Google 相簿。可依 Hashtag 分類篩選。
 * 封面圖支援從 Google Apps Script 依「封面圖編號」對應雲端資料夾 EDM 圖片，亦相容直接填寫圖片網址；
 * 若沒有編號或找不到對應圖片，則顯示 assets/img/BeeKids_白底.jpg。
 */
(async () => {
  const DEFAULT_CSV = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vR3P6p5UnGEkOSwMfRDNtmxhiTmpQigTBUe-CEWVKWLJNXDntJLeEE2XA3xpdi-iX_tMZsrdCT0RtAM/pub?gid=2082854569&single=true&output=csv';
  const EDM_MAP_URL = 'https://script.google.com/macros/s/AKfycbzoyroo40vfAyTMhaNPPHpUT1Lq_EVXpTMv8N7crTx6IgBtc7XKgZ6dqNpSzdeDtTwM/exec';
  const COVER_CACHE_KEY = 'beekids_edm_cover_map_v1';
  const COVER_TTL = 10 * 60 * 1000;

  const DEFAULT_COVER = (() => {
    const scriptEl = document.currentScript || document.querySelector('script[src*="albums.js"]');
    if (scriptEl && scriptEl.src) {
      const urlObj = new URL(scriptEl.src);
      // 若 script 位於 /assets/albums.js，往上一層到專案根目錄再接 assets/img/BeeKids_白底.jpg
      if (/\/assets\/[^/]+$/i.test(urlObj.pathname)) {
        return new URL('../assets/img/BeeKids_白底.jpg', urlObj.href).href;
      }
      return new URL('assets/img/BeeKids_白底.jpg', urlObj.href).href;
    }
    return 'assets/img/BeeKids_白底.jpg';
  })();

  const box = document.querySelector('[data-albums]');
  const src = document.getElementById('albums');
  if (!box) return;

  const WD = '日一二三四五六';
  const pad = n => String(n).padStart(2, '0');
  const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const url = s => /^https?:\/\//i.test(s || '') ? s : '';
  const isDirectImg = s => /^(https?:\/\/|\.{0,2}\/|[\w-])/.test(s || '') && /\.(jpe?g|png|webp|gif|avif)(\?.*)?$/i.test(s);
  const key = t => String(t || '').toLowerCase();

  async function loadCoverMap() {
    if (!EDM_MAP_URL) return {};
    try {
      const cached = JSON.parse(sessionStorage.getItem(COVER_CACHE_KEY) || 'null');
      if (cached && Date.now() - cached.t < COVER_TTL && cached.map) {
        return cached.map;
      }
    } catch (e) {}

    try {
      const res = await fetch(EDM_MAP_URL, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const map = data && typeof data === 'object' ? data : {};
      try {
        sessionStorage.setItem(COVER_CACHE_KEY, JSON.stringify({ t: Date.now(), map }));
      } catch (e) {}
      return map;
    } catch (err) {
      console.warn('EDM 封面圖對照表讀取失敗，改用預設封面：', err);
      return {};
    }
  }

  function resolveCover(rawCover, coverMap) {
    const val = String(rawCover || '').trim();
    if (!val) return DEFAULT_COVER;
    if (isDirectImg(val)) return val;
    if (coverMap) {
      if (coverMap[val]) return coverMap[val];
      const numKey = /^\d+$/.test(val) ? String(Number(val)) : '';
      if (numKey && coverMap[numKey]) return coverMap[numKey];}
    return DEFAULT_COVER;}

  function parseCsvRows(text) {
    const rows = [];
    let row = [], field = '', inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field);
        field = '';
        rows.push(row);
        row = [];
      } else {
        field += ch;
      }
    }
    if (field !== '' || row.length) {
      row.push(field);
      rows.push(row);
    }
    return rows.filter(r => r.some(cell => String(cell || '').trim() !== ''));
  }

  function csvToLines(csvText, coverMap) {
    const rows = parseCsvRows(csvText);
    if (!rows.length) return [];
    const headers = rows[0].map(h => String(h || '').trim());
    const hasHeader = headers.some(h => /日期|活動|名稱|相簿|網址|封面|簡介|標籤|date|title|url|link|tag/i.test(h));
    const findCol = (patterns, fallback) => {
      if (!hasHeader) return fallback;
      const idx = headers.findIndex(h => patterns.some(p => p.test(h)));
      return idx >= 0 ? idx : fallback;
    };

    const iDate = findCol([/日期/, /^date$/i], 0);
    const iTitle = findCol([/活動/, /名稱/, /標題/, /title/i, /name/i], 1);
    const iLink = findCol([/相簿/, /網址/, /連結/, /url/i, /link/i], 2);
    const iCover = findCol([/封面/, /圖片/, /cover/i, /image/i], 3);
    const iNote = findCol([/簡介/, /說明/, /備註/, /note/i, /desc/i], 4);
    const iTags = findCol([/標籤/, /分類/, /tag/i], 5);

    const dataRows = hasHeader ? rows.slice(1) : rows;
    return dataRows.map(r => {
      const dateStr = String(r[iDate] || '').trim();
      const titleStr = String(r[iTitle] || '').trim();
      const linkStr = String(r[iLink] || '').trim();
      const coverResolved = resolveCover(r[iCover], coverMap);
      const noteStr = String(r[iNote] || '').trim();
      const tagsStr = String(r[iTags] || '').trim();

      if (!dateStr && !titleStr) return '';
      return [dateStr, titleStr, linkStr, coverResolved, noteStr, tagsStr].join(' | ');
    }).filter(Boolean);
  }

  const coverMap = await loadCoverMap();

  async function loadSourceLines() {
    const csvUrl = (box.getAttribute('data-csv') || '').trim() || DEFAULT_CSV;
    if (csvUrl) {
      try {
        const res = await fetch(csvUrl, { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const lines = csvToLines(await res.text(), coverMap);
        if (lines.length) return lines;
      } catch (err) {
        console.warn('活動紀錄 CSV 讀取失敗，改用頁面 #albums 清單：', err);
      }
    }
    return src
      ? src.textContent.split('\n').map(l => {
          const f = l.split('|').map(x => x.trim());
          if (!f.length || f[0].startsWith('#')) return '';
          f[3] = resolveCover(f[3], coverMap);
          return f.join(' | ');
        }).filter(Boolean)
      : [];
  }

  const lines = await loadSourceLines();

  const al = lines.map(l => {
    const f = l.split('|').map(x => x.trim());
    const m = (f[0] || '').match(/^(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})(?:\s*[-–~]\s*(?:(\d{1,2})[\/.\-])?(\d{1,2}))?$/);
    if (!m || !f[1]) return null;
    const y = +m[1], mo = +m[2], d1 = +m[3], d = new Date(y, mo - 1, d1);
    const em = m[4] ? +m[4] : mo, d2 = m[5] ? +m[5] : d1;
    const date = `${y}/${pad(mo)}/${pad(d1)}` + ((em !== mo || d2 !== d1) ? `–${em !== mo ? pad(em) + '/' : ''}${pad(d2)}` : `（${WD[d.getDay()]}）`);
    const rest = f.slice(3);
    const tags = rest.filter(x => x[0] === '#').flatMap(x => x.split(/[\s,，、]+/)).map(t => t.replace(/^#+/, '')).filter(Boolean);
    const plain = rest.filter(x => x[0] !== '#');
    const seen = new Set(), uniq = tags.filter(t => !seen.has(key(t)) && seen.add(key(t)));
    const coverVal = plain[0] || DEFAULT_COVER;
    const validCover = isDirectImg(coverVal) || /^https?:\/\//i.test(coverVal) ? coverVal : DEFAULT_COVER;
    return { d, y, date, title: f[1], link: url(f[2]), cover: validCover, note: plain[1] || '', tags: uniq };
  }).filter(Boolean).sort((a, b) => b.d - a.d);

  const stat = new Map();
  al.forEach(a => a.tags.forEach(t => { const s = stat.get(key(t)) || { label: t, n: 0 }; s.n++; stat.set(key(t), s); }));
  const tagList = [...stat.entries()].sort((a, b) => b[1].n - a[1].n);

  const card = a => {
    const thumb = a.cover || DEFAULT_COVER;
    return `<article class="al-card" data-tags="${esc(a.tags.map(key).join('|'))}">
    ${a.link ? `<a class="al-cover" href="${esc(a.link)}" target="_blank" rel="noopener" aria-label="開啟「${esc(a.title)}」相簿">` : '<div class="al-cover">'}
      <img src="${esc(thumb)}" alt="${esc(a.title)}" loading="lazy" onerror="this.onerror=null;this.src='${esc(DEFAULT_COVER)}';">
    ${a.link ? '</a>' : '</div>'}
    <div class="al-body">
      <p class="al-date">${esc(a.date)}</p>
      <h3>${esc(a.title)}</h3>
      ${a.note ? `<p class="al-note">${esc(a.note)}</p>` : ''}
      ${a.tags.length ? `<ul class="al-tags">${a.tags.map(t => `<li><button type="button" class="al-tag" data-tag="${esc(key(t))}">#${esc(t)}</button></li>`).join('')}</ul>` : ''}
      ${a.link ? `<a class="btn solid" href="${esc(a.link)}" target="_blank" rel="noopener">活動相簿</a>` : '<span class="al-soon"></span>'}
    </div>
  </article>`;
  };

  const years = [...new Set(al.map(a => a.y))];
  const bar = tagList.length ? `<div class="al-filter" role="group" aria-label="依分類篩選">
    <button type="button" data-tag="" aria-pressed="true">全部<small>${al.length}</small></button>
    ${tagList.map(([k, s]) => `<button type="button" data-tag="${esc(k)}" aria-pressed="false">#${esc(s.label)}<small>${s.n}</small></button>`).join('')}
  </div>` : '';
  box.innerHTML = years.length
    ? bar + years.map(y => `<section class="al-year"><h2>${y} 年</h2><div class="al-grid">${al.filter(a => a.y === y).map(card).join('')}</div></section>`).join('')
    : '<p class="callout">目前還沒有活動紀錄。</p>';

  let cur = '';
  const apply = k => {
    cur = k;
    box.querySelectorAll('.al-filter button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tag === k)));
    box.querySelectorAll('.al-card').forEach(c => { c.hidden = !!k && !c.dataset.tags.split('|').includes(k); });
    box.querySelectorAll('.al-year').forEach(s => { s.hidden = ![...s.querySelectorAll('.al-card')].some(c => !c.hidden); });
    const label = k && stat.get(k) ? stat.get(k).label : '';
    history.replaceState(null, '', label ? '#' + encodeURIComponent(label) : location.pathname + location.search);
  };
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-tag]'); if (!b) return;
    const k = b.dataset.tag;
    apply(k === cur ? '' : k);
    if (b.classList.contains('al-tag')) box.querySelector('.al-filter')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  const h = decodeURIComponent(location.hash.slice(1)).toLowerCase();
  if (h && stat.has(h)) apply(h);
})();
