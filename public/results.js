'use strict';

const $ = id => document.getElementById(id);

let currentData = null;
let sortKey = 'timestamp';
let sortAsc = true;

async function tryLoadResults() {
  const res = await fetch('/api/admin/results');
  if (res.status === 401) return null;
  return res.json();
}

async function login(password) {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  return res.ok;
}

async function logout() {
  await fetch('/api/admin/logout', { method: 'POST' });
  $('results-content').classList.add('hidden');
  $('login-overlay').classList.remove('hidden');
  $('password-input').value = '';
  $('login-error').textContent = '';
}

function renderBarChart(container, tally, cssClass, totalVoters) {
  container.innerHTML = '';
  const entries = Object.entries(tally).sort((a, b) => b[1] - a[1]);

  if (entries.length === 0) {
    container.innerHTML = '<p style="color:var(--text-dim);font-style:italic">No votes yet.</p>';
    return;
  }

  const max = entries[0][1];
  entries.forEach(([name, count]) => {
    const pct = max > 0 ? (count / max) * 100 : 0;
    const row = document.createElement('div');
    row.className = `bar-row${count === 0 ? ' bar-zero' : ''}`;
    row.innerHTML = `
      <div class="bar-label" title="${name}">${name}</div>
      <div class="bar-track">
        <div class="bar-fill ${cssClass}" style="width:${pct}%"></div>
      </div>
      <div class="bar-count">${count}</div>
    `;
    container.appendChild(row);
  });
}

function formatTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function renderBreakdown(breakdown) {
  const tbody = $('breakdown-body');
  tbody.innerHTML = '';

  const sorted = [...breakdown].sort((a, b) => {
    const va = a[sortKey] || '';
    const vb = b[sortKey] || '';
    const cmp = va < vb ? -1 : va > vb ? 1 : 0;
    return sortAsc ? cmp : -cmp;
  });

  sorted.forEach(row => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${row.voter}</td>
      <td class="td-murderer">${row.murderer}</td>
      <td class="td-hunters">${row.hunters.join(', ')}</td>
      <td class="td-time">${formatTime(row.timestamp)}</td>
    `;
    tbody.appendChild(tr);
  });
}

function renderResults(data) {
  currentData = data;
  $('summary-bar').innerHTML = `<strong>${data.totalVoters}</strong> of <strong>${data.totalPlayers}</strong> players have voted`;

  renderBarChart($('murderer-chart'), data.murdererTally, 'murderer', data.totalVoters);
  renderBarChart($('hunter-chart'), data.hunterTally, 'hunter', data.totalVoters);
  renderBreakdown(data.breakdown);
}

function setupSortHeaders() {
  document.querySelectorAll('th[data-sort]').forEach(th => {
    th.addEventListener('click', () => {
      const key = th.dataset.sort;
      if (sortKey === key) {
        sortAsc = !sortAsc;
      } else {
        sortKey = key;
        sortAsc = true;
      }
      document.querySelectorAll('th[data-sort]').forEach(t => t.classList.remove('sorted'));
      th.classList.add('sorted');
      th.querySelector('.sort-arrow').textContent = sortAsc ? '↑' : '↓';
      if (currentData) renderBreakdown(currentData.breakdown);
    });
  });
}

async function init() {
  setupSortHeaders();

  const data = await tryLoadResults();
  if (data) {
    $('login-overlay').classList.add('hidden');
    $('results-content').classList.remove('hidden');
    renderResults(data);
  }

  $('password-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') $('login-btn').click();
  });

  $('login-btn').addEventListener('click', async () => {
    const pw = $('password-input').value;
    $('login-error').textContent = '';
    $('login-btn').disabled = true;
    const ok = await login(pw);
    $('login-btn').disabled = false;
    if (!ok) {
      $('login-error').textContent = 'Incorrect password.';
      return;
    }
    const result = await tryLoadResults();
    if (result) {
      $('login-overlay').classList.add('hidden');
      $('results-content').classList.remove('hidden');
      renderResults(result);
    }
  });

  $('refresh-btn').addEventListener('click', async () => {
    $('refresh-btn').textContent = '↻ Loading…';
    const result = await tryLoadResults();
    $('refresh-btn').textContent = '↻ Refresh';
    if (result) renderResults(result);
  });

  $('reset-btn').addEventListener('click', async () => {
    if (!confirm('Reset ALL votes? This cannot be undone.')) return;
    const res = await fetch('/api/admin/reset', { method: 'POST' });
    if (res.ok) {
      const result = await tryLoadResults();
      if (result) renderResults(result);
    }
  });

  $('logout-btn').addEventListener('click', logout);
}

init();
