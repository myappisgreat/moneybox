import { firebaseConfig } from './firebase-config.js';

const FIREBASE_VER = '10.12.2';
const DEPOSIT = 10;
const BANKS = [
  { id: 'liu', name: '劉朔齊的存錢筒', theme: 'blue' },
  { id: 'su',  name: '蘇怡恩的存錢筒', theme: 'pink' },
];
const nameOf = id => (BANKS.find(b => b.id === id) || {}).name || id;

// ---------------- UI helpers ----------------
const $ = s => document.querySelector(s);
const fmt = n => Number(n || 0).toLocaleString('zh-TW');

function setStatus(kind, text) {
  $('#statusDot').className = 'dot ' + kind;
  $('#statusText').textContent = text;
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

const PIG_SVG = `
<svg viewBox="0 0 150 120" aria-hidden="true">
  <rect x="62" y="14" width="26" height="6" rx="3" fill="#3b2f33" opacity=".75"/>
  <ellipse cx="75" cy="68" rx="58" ry="42" fill="var(--c)"/>
  <path d="M40 34 L48 14 L60 30 Z" fill="var(--cd)"/>
  <rect x="36" y="98" width="14" height="16" rx="5" fill="var(--cd)"/>
  <rect x="98" y="98" width="14" height="16" rx="5" fill="var(--cd)"/>
  <ellipse cx="128" cy="68" rx="12" ry="14" fill="var(--cd)"/>
  <circle cx="125" cy="64" r="2.6" fill="#3b2f33"/>
  <circle cx="131" cy="72" r="2.6" fill="#3b2f33"/>
  <circle cx="104" cy="52" r="5" fill="#3b2f33"/>
  <circle cx="105.5" cy="50.5" r="1.6" fill="#fff"/>
  <path d="M18 66 q-12 -6 -6 -16" stroke="var(--cd)" stroke-width="4" fill="none" stroke-linecap="round"/>
</svg>`;

function renderBanks() {
  $('#banks').innerHTML = BANKS.map(b => `
    <article class="bank" data-theme="${b.theme}" data-id="${b.id}">
      <h2>${b.name}</h2>
      <div class="pig">${PIG_SVG}</div>
      <div class="balance"><span data-bal>0</span><small>元</small></div>
      <div class="count" data-count>共 0 枚 10 元硬幣</div>
      <div class="actions">
        <button class="btn-save" data-act="save">存入 10 元</button>
        <button class="btn-take" data-act="take">提領</button>
      </div>
    </article>`).join('');
}

const balances = {};
function showBalances(map) {
  for (const b of BANKS) {
    const v = Number(map?.[b.id] || 0);
    balances[b.id] = v;
    const card = document.querySelector(`.bank[data-id="${b.id}"]`);
    card.querySelector('[data-bal]').textContent = fmt(v);
    card.querySelector('[data-count]').textContent = `共 ${fmt(Math.floor(v / 10))} 枚 10 元硬幣`;
    card.querySelector('[data-act="take"]').disabled = v <= 0;
  }
}

function showHistory(list) {
  const ul = $('#history');
  if (!list.length) { ul.innerHTML = '<li class="empty">還沒有紀錄</li>'; return; }
  ul.innerHTML = list.map(h => {
    const d = new Date(h.ts || Date.now());
    const when = d.toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const isIn = h.type === 'deposit';
    return `<li>
      <div><div>${nameOf(h.bank)} · ${isIn ? '存入' : '提領'}</div><div class="when">${when}</div></div>
      <div class="amt ${isIn ? 'in' : 'out'}">${isIn ? '+' : '−'}${fmt(h.amount)}</div>
    </li>`;
  }).join('');
}

function dropCoin(id) {
  const pig = document.querySelector(`.bank[data-id="${id}"] .pig`);
  const c = document.createElement('div');
  c.className = 'coin';
  c.textContent = '10';
  pig.appendChild(c);
  c.addEventListener('animationend', () => c.remove());
}

// ---------------- Stores ----------------
// Firebase Realtime Database: 資料在雲端，所有裝置即時同步
async function createFirebaseStore() {
  const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VER}`;
  const { initializeApp } = await import(`${base}/firebase-app.js`);
  const db_ = await import(`${base}/firebase-database.js`);
  const { getDatabase, ref, onValue, runTransaction, push, query, orderByKey, limitToLast, serverTimestamp } = db_;

  const app = initializeApp(firebaseConfig);
  const db = getDatabase(app);

  return {
    mode: 'cloud',
    onConnection(cb) { onValue(ref(db, '.info/connected'), s => cb(s.val() === true)); },
    onBalances(cb, onErr) {
      onValue(ref(db, 'balances'), s => cb(s.val() || {}), onErr);
    },
    onHistory(cb) {
      onValue(query(ref(db, 'history'), orderByKey(), limitToLast(20)), s => {
        const out = [];
        s.forEach(c => { out.push(c.val()); });
        cb(out.reverse());
      });
    },
    async deposit(id) {
      await runTransaction(ref(db, `balances/${id}`), cur => (cur || 0) + DEPOSIT);
      await push(ref(db, 'history'), { bank: id, type: 'deposit', amount: DEPOSIT, ts: serverTimestamp() });
    },
    async withdraw(id, amount) {
      const r = await runTransaction(ref(db, `balances/${id}`), cur => {
        if ((cur || 0) < amount) return; // 餘額不足 → 取消
        return cur - amount;
      });
      if (!r.committed) throw new Error('餘額不足');
      await push(ref(db, 'history'), { bank: id, type: 'withdraw', amount, ts: serverTimestamp() });
    },
  };
}

// 本機示範模式：沒有設定 Firebase 時使用，只存在這台裝置
function createLocalStore() {
  const KEY = 'moneybox-v1';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || { balances: {}, history: [] }; } catch { return { balances: {}, history: [] }; } };
  const save = s => { localStorage.setItem(KEY, JSON.stringify(s)); emit(); };
  const subs = { bal: [], hist: [] };
  const emit = () => { const s = load(); subs.bal.forEach(f => f(s.balances)); subs.hist.forEach(f => f(s.history.slice(0, 20))); };
  addEventListener('storage', e => { if (e.key === KEY) emit(); });
  return {
    mode: 'local',
    onConnection(cb) { cb(true); },
    onBalances(cb) { subs.bal.push(cb); cb(load().balances); },
    onHistory(cb) { subs.hist.push(cb); cb(load().history.slice(0, 20)); },
    async deposit(id) {
      const s = load();
      s.balances[id] = (s.balances[id] || 0) + DEPOSIT;
      s.history.unshift({ bank: id, type: 'deposit', amount: DEPOSIT, ts: Date.now() });
      s.history = s.history.slice(0, 200);
      save(s);
    },
    async withdraw(id, amount) {
      const s = load();
      if ((s.balances[id] || 0) < amount) throw new Error('餘額不足');
      s.balances[id] -= amount;
      s.history.unshift({ bank: id, type: 'withdraw', amount, ts: Date.now() });
      s.history = s.history.slice(0, 200);
      save(s);
    },
  };
}

// ---------------- Withdraw dialog ----------------
let wdBank = null;
function openWithdraw(id) {
  wdBank = id;
  $('#wdTitle').textContent = `從「${nameOf(id)}」提領`;
  $('#wdBalance').textContent = `目前餘額：${fmt(balances[id])} 元（以 10 元為單位）`;
  $('#wdAmount').value = '';
  $('#wdErr').textContent = '';
  $('#withdrawDlg').showModal();
  $('#wdAmount').focus();
}

// ---------------- Boot ----------------
async function main() {
  renderBanks();

  const configured = firebaseConfig && firebaseConfig.apiKey && firebaseConfig.databaseURL;
  let store;
  if (configured) {
    try {
      store = await createFirebaseStore();
    } catch (e) {
      console.error(e);
      setStatus('bad', '無法載入雲端');
      toast('無法連到 Firebase，請檢查網路或設定');
      return;
    }
  } else {
    store = createLocalStore();
    $('#demoNote').hidden = false;
  }

  store.onConnection(ok => {
    if (store.mode === 'local') setStatus('warn', '本機示範模式');
    else setStatus(ok ? 'ok' : 'warn', ok ? '已同步雲端' : '離線中，恢復後自動同步');
  });
  store.onBalances(showBalances, err => {
    console.error(err);
    setStatus('bad', '沒有讀取權限');
    toast('讀取失敗：請檢查 Firebase 資料庫規則');
  });
  store.onHistory(showHistory);

  $('#banks').addEventListener('click', async e => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const id = btn.closest('.bank').dataset.id;
    if (btn.dataset.act === 'save') {
      dropCoin(id);
      navigator.vibrate?.(30);
      try { await store.deposit(id); }
      catch (err) { console.error(err); toast('存入失敗：' + err.message); }
    } else {
      openWithdraw(id);
    }
  });

  document.querySelectorAll('.quick button').forEach(b => b.addEventListener('click', () => {
    const q = b.dataset.q;
    $('#wdAmount').value = q === 'all' ? balances[wdBank] : q;
    $('#wdErr').textContent = '';
  }));
  $('#wdCancel').addEventListener('click', () => $('#withdrawDlg').close());

  $('#withdrawForm').addEventListener('submit', async e => {
    e.preventDefault();
    const amt = Number($('#wdAmount').value);
    const err = $('#wdErr');
    if (!Number.isInteger(amt) || amt <= 0) { err.textContent = '請輸入正整數金額'; return; }
    if (amt % 10 !== 0) { err.textContent = '請以 10 元為單位提領'; return; }
    if (amt > (balances[wdBank] || 0)) { err.textContent = '餘額不足'; return; }
    const okBtn = $('#wdOk');
    okBtn.disabled = true;
    try {
      await store.withdraw(wdBank, amt);
      $('#withdrawDlg').close();
      toast(`已從${nameOf(wdBank)}提領 ${fmt(amt)} 元`);
    } catch (ex) {
      err.textContent = ex.message === '餘額不足' ? '餘額不足' : '提領失敗：' + ex.message;
    } finally {
      okBtn.disabled = false;
    }
  });
}

main();

if ('serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(console.error));
}
