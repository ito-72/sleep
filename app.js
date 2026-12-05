// app.js
const IDEAL_DAILY_MINUTES = 7 * 60 + 30; // 7時間30分 = 450分
const WEEKDAYS_JP = ['日', '月', '火', '水', '木', '金', '土'];

// 状態管理
const todayStr = getTodayYMD();
let selectedDateStr = todayStr; // 上部サマリーに表示する選択中の日付
let currentMonthData = null;    // 現在表示中の月データ
let viewYear = Number(todayStr.split('-')[0]);
let viewMonth = Number(todayStr.split('-')[1]);

// DOM要素
const swipeWrapper = document.getElementById('swipe-wrapper');
const tabInput = document.getElementById('tab-input');
const tabView = document.getElementById('tab-view');
const tabIndicator = document.getElementById('tab-indicator');

const inputDate = document.getElementById('input-date');
const mainStart = document.getElementById('main-start');
const mainEnd = document.getElementById('main-end');
const sub1Start = document.getElementById('sub1-start');
const sub1End = document.getElementById('sub1-end');
const sub2Start = document.getElementById('sub2-start');
const sub2End = document.getElementById('sub2-end');

const sub1Container = document.getElementById('sub1-container');
const sub2Container = document.getElementById('sub2-container');
const btnToggleSub1 = document.getElementById('btn-toggle-sub1');
const btnToggleSub2 = document.getElementById('btn-toggle-sub2');
const btnSubmit = document.getElementById('btn-submit');
const resultBanner = document.getElementById('result-banner');

// 初期化
document.addEventListener('DOMContentLoaded', () => {
  inputDate.value = todayStr;
  setupTabsAndSwipe();
  setupFormListeners();
  setupViewListeners();

  // キャッシュがあれば即座に描画（初回はGASから取得）
  const cached = getCachedMonth(viewYear, viewMonth);
  if (cached) {
    renderViewPage(cached);
  } else {
    fetchAndRenderMonth(viewYear, viewMonth, false);
  }
});

// --- タブ＆横スワイプ連動 ---
function setupTabsAndSwipe() {
  tabInput.addEventListener('click', () => goToPage(0));
  tabView.addEventListener('click', () => goToPage(1));

  swipeWrapper.addEventListener('scroll', () => {
    const scrollLeft = swipeWrapper.scrollLeft;
    const width = swipeWrapper.clientWidth;
    const progress = scrollLeft / width;
    tabIndicator.style.transform = `translateX(${progress * 100}%)`;

    if (progress > 0.5) {
      tabInput.classList.remove('active');
      tabView.classList.add('active');
    } else {
      tabInput.classList.add('active');
      tabView.classList.remove('active');
    }
  });
}

function goToPage(pageIndex) {
  const width = swipeWrapper.clientWidth;
  swipeWrapper.scrollTo({ left: width * pageIndex, behavior: 'smooth' });
}

// --- 記入ページ操作 ---
function setupFormListeners() {
  // 追記・再追記の開閉
  btnToggleSub1.addEventListener('click', () => {
    const isHidden = sub1Container.classList.toggle('hidden');
    btnToggleSub1.classList.toggle('active-toggle', !isHidden);
    btnToggleSub1.textContent = isHidden ? '＋ 睡眠を追加' : '− 追記を閉じる';
  });

  btnToggleSub2.addEventListener('click', () => {
    const isHidden = sub2Container.classList.toggle('hidden');
    btnToggleSub2.classList.toggle('active-toggle', !isHidden);
    btnToggleSub2.textContent = isHidden ? '＋ 睡眠をさらに追加' : '− 再追記を閉じる';
  });

  // リアルタイム睡眠時間プレビュー
  const bindPreview = (sEl, eEl, previewId) => {
    const update = () => {
      const mins = calcDurationMinutes(sEl.value, eEl.value);
      document.getElementById(previewId).textContent = mins > 0 ? formatMinutes(mins) : '--:--';
    };
    sEl.addEventListener('change', update);
    eEl.addEventListener('change', update);
  };
  bindPreview(mainStart, mainEnd, 'preview-main');
  bindPreview(sub1Start, sub1End, 'preview-sub1');
  bindPreview(sub2Start, sub2End, 'preview-sub2');

  // 送信ボタン
  btnSubmit.addEventListener('click', () => submitSleepData(false));
}

async function submitSleepData(forceOverwrite) {
  const dateVal = inputDate.value;
  if (!dateVal) {
    alert('日付を選択してください');
    return;
  }

  const main = getPairValue(mainStart.value, mainEnd.value, '本眠');
  if (main === 'invalid') return;

  const sub1 = !sub1Container.classList.contains('hidden')
    ? getPairValue(sub1Start.value, sub1End.value, '追記')
    : null;
  if (sub1 === 'invalid') return;

  const sub2 = !sub2Container.classList.contains('hidden')
    ? getPairValue(sub2Start.value, sub2End.value, '再追記')
    : null;
  if (sub2 === 'invalid') return;

  if (!main && !sub1 && !sub2) {
    alert('少なくとも1つの睡眠時間（寝た時間と起きた時間）を入力してください');
    return;
  }

  showLoading(forceOverwrite ? '上書き保存中...' : '送信中...');

  try {
    const res = await fetch('/api/sleep', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save',
        dateStr: dateVal,
        main,
        sub1,
        sub2,
        force: forceOverwrite,
      }),
    });

    const data = await res.json();
    hideLoading();

    if (data.status === 'confirm') {
      if (confirm(data.message)) {
        await submitSleepData(true);
      }
      return;
    }

    if (data.status === 'success') {
      resultBanner.textContent = `${formatDateShort(dateVal)} は合計「${data.totalFormatted}」寝ました！記録完了`;
      resultBanner.classList.remove('hidden');

      // 送信した日を選択状態にしてサマリーも更新
      selectedDateStr = dateVal;

      if (data.monthData) {
        setCachedMonth(data.monthData.year, data.monthData.month, data.monthData);
        if (data.monthData.year === viewYear && data.monthData.month === viewMonth) {
          renderViewPage(data.monthData);
        }
      }
    } else {
      alert('エラー: ' + (data.message || '保存に失敗しました'));
    }
  } catch (err) {
    hideLoading();
    alert('通信エラーが発生しました: ' + err.message);
  }
}

function getPairValue(start, end, label) {
  if (!start && !end) return null;
  if (!start || !end) {
    alert(`${label}の「寝た時間」と「起きた時間」を両方入力してください`);
    return 'invalid';
  }
  return { start, end };
}

// --- 記録をみるページ操作 ---
function setupViewListeners() {
  document.getElementById('btn-refresh').addEventListener('click', () => {
    fetchAndRenderMonth(viewYear, viewMonth, true);
  });

  document.getElementById('btn-prev-month').addEventListener('click', () => {
    viewMonth--;
    if (viewMonth < 1) {
      viewMonth = 12;
      viewYear--;
    }
    loadMonthView();
  });

  document.getElementById('btn-next-month').addEventListener('click', () => {
    viewMonth++;
    if (viewMonth > 12) {
      viewMonth = 1;
      viewYear++;
    }
    loadMonthView();
  });
}

function loadMonthView() {
  const cached = getCachedMonth(viewYear, viewMonth);
  if (cached) {
    renderViewPage(cached);
  } else {
    fetchAndRenderMonth(viewYear, viewMonth, true);
  }
}

async function fetchAndRenderMonth(year, month, showOverlay = true) {
  if (showOverlay) showLoading('データを読み込み中...');
  try {
    const res = await fetch('/api/sleep', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'getMonth', year, month }),
    });
    const data = await res.json();
    if (showOverlay) hideLoading();

    if (data.records) {
      setCachedMonth(year, month, data);
      renderViewPage(data);
    }
  } catch (err) {
    if (showOverlay) hideLoading();
    console.error(err);
  }
}

// 上部サマリーカードを選択日付の内容で描画する
function renderSummaryCard(targetDateStr) {
  const records = (currentMonthData && currentMonthData.records) || {};
  const targetCache = getCachedMonth(Number(targetDateStr.split('-')[0]), Number(targetDateStr.split('-')[1]));
  const rec = records[targetDateStr] || (targetCache && targetCache.records && targetCache.records[targetDateStr]);

  const dObj = parseDateStr(targetDateStr);
  const wLabel = WEEKDAYS_JP[dObj.getDay()];
  const prefix = targetDateStr === todayStr ? '今日' : '選択日';

  document.getElementById('today-summary-date').textContent =
    `${prefix}（${formatDateShort(targetDateStr)} ${wLabel}）の睡眠`;

  if (rec && rec.totalMinutes > 0) {
    document.getElementById('today-total-time').textContent = rec.total;
    const parts = [];
    if (rec.mainStart) parts.push(`本眠: ${rec.mainStart}〜${rec.mainEnd}`);
    if (rec.sub1Start) parts.push(`追記: ${rec.sub1Start}〜${rec.sub1End}`);
    if (rec.sub2Start) parts.push(`再追記: ${rec.sub2Start}〜${rec.sub2End}`);
    document.getElementById('today-time-details').textContent = parts.join(' / ');
  } else {
    document.getElementById('today-total-time').textContent = '--:--';
    document.getElementById('today-time-details').textContent = '記録がありません';
  }
}

function renderViewPage(monthData) {
  currentMonthData = monthData;
  document.getElementById('current-month-label').textContent = `${monthData.year}年 ${monthData.month}月`;
  const records = monthData.records || {};

  // 1. 上部サマリーカードの更新
  renderSummaryCard(selectedDateStr);

  // 2. 週間ブロックごとのテーブル生成（月曜〜日曜）
  const container = document.getElementById('weeks-container');
  container.innerHTML = '';

  let cursor = parseDateStr(monthData.rangeStart);
  const endDate = parseDateStr(monthData.rangeEnd);

  while (cursor <= endDate) {
    const weekDays = [];
    for (let i = 0; i < 7; i++) {
      weekDays.push(new Date(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }

    const weekStartStr = formatDateYMD(weekDays[0]);
    const weekEndStr = formatDateYMD(weekDays[6]);

    const block = document.createElement('div');
    block.className = 'week-block';

    let cumActualMinutes = 0;
    let cumIdealMinutes = 0;
    let rowsHtml = '';

    weekDays.forEach((dObj) => {
      const dStr = formatDateYMD(dObj);
      const dayOfWeek = dObj.getDay();
      const wLabel = WEEKDAYS_JP[dayOfWeek];
      const rec = records[dStr];

      const isToday = dStr === todayStr;
      const isSelected = dStr === selectedDateStr;
      const isFuture = dStr > todayStr;
      const isOtherMonth = (dObj.getMonth() + 1) !== monthData.month;

      let rowClass = [];
      if (isToday) rowClass.push('is-today');
      if (isSelected) rowClass.push('is-selected');
      if (isOtherMonth) rowClass.push('is-other-month');

      let wClass = '';
      if (dayOfWeek === 0) wClass = 'sun';
      if (dayOfWeek === 6) wClass = 'sat';

      const timeRange = rec && rec.mainStart ? `${rec.mainStart}-${rec.mainEnd}` : '-';
      const hasSub = rec && (rec.sub1Start || rec.sub2Start) ? ' +' : '';
      const totalDisp = rec && rec.total ? `${rec.total}${hasSub}` : '-';

      let diffHtml = '-';
      if (!isFuture) {
        const actual = rec ? rec.totalMinutes : 0;
        cumActualMinutes += actual;
        cumIdealMinutes += IDEAL_DAILY_MINUTES;

        const diff = cumActualMinutes - cumIdealMinutes;
        if (diff >= 0) {
          diffHtml = `<span class="diff-plus">+${formatMinutes(diff)}</span>`;
        } else {
          diffHtml = `<span class="diff-minus">-${formatMinutes(Math.abs(diff))}</span>`;
        }
      }

      rowsHtml += `
        <tr class="${rowClass.join(' ')}" data-date="${dStr}">
          <td class="col-date">${dObj.getMonth() + 1}/${dObj.getDate()}(<span class="${wClass}">${wLabel}</span>)</td>
          <td>${timeRange}</td>
          <td><strong>${totalDisp}</strong></td>
          <td>${diffHtml}</td>
        </tr>
      `;
    });

    block.innerHTML = `
      <div class="week-block-header">
        <span>${formatDateShort(weekStartStr)} 〜 ${formatDateShort(weekEndStr)}</span>
        <span>週計: ${formatMinutes(cumActualMinutes)}</span>
      </div>
      <table class="sleep-table">
        <thead>
          <tr>
            <th class="col-date">日付</th>
            <th>本眠</th>
            <th>合計</th>
            <th>累計過不足</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    `;

    // 行タップ時のイベント登録（ハイライト移動＆上部サマリー切替）
    block.querySelectorAll('tbody tr').forEach((tr) => {
      tr.addEventListener('click', () => {
        const clickedDate = tr.dataset.date;
        selectedDateStr = clickedDate;

        // 選択ハイライトの切り替え
        container.querySelectorAll('tbody tr.is-selected').forEach((el) => {
          el.classList.remove('is-selected');
        });
        tr.classList.add('is-selected');

        // 上部サマリーカードを更新
        renderSummaryCard(clickedDate);
      });
    });

    container.appendChild(block);
  }
}

// --- キャッシュ管理 ---
function getCachedMonth(year, month) {
  try {
    const raw = localStorage.getItem(`sleep_cache_${year}_${month}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function setCachedMonth(year, month, data) {
  try {
    localStorage.setItem(`sleep_cache_${year}_${month}`, JSON.stringify(data));
  } catch (e) {
    console.warn('Cache save failed', e);
  }
}

// --- ユーティリティ ---
function calcDurationMinutes(startStr, endStr) {
  if (!startStr || !endStr) return 0;
  const [sh, sm] = startStr.split(':').map(Number);
  const [eh, em] = endStr.split(':').map(Number);
  let s = sh * 60 + sm;
  let e = eh * 60 + em;
  if (e <= s) e += 24 * 60;
  return e - s;
}

function formatMinutes(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

function getTodayYMD() {
  const now = new Date();
  return formatDateYMD(now);
}

function formatDateYMD(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateStr(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function formatDateShort(ymd) {
  const [, m, d] = ymd.split('-').map(Number);
  return `${m}/${d}`;
}

function showLoading(text) {
  document.getElementById('loading-text').textContent = text;
  document.getElementById('loading-overlay').classList.remove('hidden');
}

function hideLoading() {
  document.getElementById('loading-overlay').classList.add('hidden');
}