// EGX Risk Lab PRO — trade journal with localStorage persistence,
// real exit prices, and drawdown-adjusted position sizing.

const STORAGE_KEY = 'egxRiskLabPro.v1';

let trades = [];
let totalCapital = 100000;
let baseRisk = 2;
let maxDrawdownLimit = 10; // % of drawdown at which risk scales to zero

// ---------- Persistence ----------
function saveState() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ trades, totalCapital, baseRisk }));
    } catch (e) {
        // Storage full or unavailable (private mode): keep running in-memory.
    }
}

function loadState() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        const data = JSON.parse(raw);
        if (Array.isArray(data.trades)) trades = data.trades;
        if (typeof data.totalCapital === 'number' && data.totalCapital > 0) totalCapital = data.totalCapital;
        if (typeof data.baseRisk === 'number' && data.baseRisk > 0) baseRisk = data.baseRisk;
    } catch (e) {
        // Corrupted saved data: start fresh rather than crash.
    }
}

// ---------- Calculations ----------
function isClosed(trade) {
    return trade.exit !== null && trade.exit !== undefined && trade.exit !== '';
}

// Realised profit/loss from the ACTUAL exit price. Open trades have no P/L yet.
function tradeProfitLoss(trade) {
    if (!isClosed(trade)) return null;
    const dir = trade.type === 'Short' ? -1 : 1;
    return dir * (trade.exit - trade.entry) * trade.shares;
}

// Planned reward:risk at entry, direction-aware.
function plannedRR(trade) {
    const riskPerShare = trade.type === 'Short' ? (trade.stop - trade.entry) : (trade.entry - trade.stop);
    const rewardPerShare = trade.type === 'Short' ? (trade.entry - trade.target) : (trade.target - trade.entry);
    if (riskPerShare <= 0) return null;
    return rewardPerShare / riskPerShare;
}

function closedTrades() {
    return trades.filter(isClosed);
}

function currentEquity() {
    return closedTrades().reduce((sum, t) => sum + tradeProfitLoss(t), totalCapital);
}

// Peak-to-trough drawdown of the realised equity curve, in %.
function maxDrawdownPct() {
    let equity = totalCapital;
    let peak = totalCapital;
    let maxDd = 0;
    closedTrades().forEach(t => {
        equity += tradeProfitLoss(t);
        if (equity > peak) peak = equity;
        const dd = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
        if (dd > maxDd) maxDd = dd;
    });
    return maxDd;
}

// Drawdown from the equity peak right now, in %.
function currentDrawdownPct() {
    let equity = totalCapital;
    let peak = totalCapital;
    closedTrades().forEach(t => {
        equity += tradeProfitLoss(t);
        if (equity > peak) peak = equity;
    });
    return peak > 0 ? ((peak - equity) / peak) * 100 : 0;
}

// Risk % for the NEXT trade: base risk scaled down as current drawdown
// approaches the limit, so a losing streak automatically sizes down.
function currentRiskPct() {
    const dd = currentDrawdownPct();
    const factor = Math.max(0, 1 - (dd / maxDrawdownLimit));
    return baseRisk * factor;
}

function winRatePct() {
    const closed = closedTrades();
    if (!closed.length) return null;
    const wins = closed.filter(t => tradeProfitLoss(t) > 0).length;
    return (wins / closed.length) * 100;
}

// ---------- DOM ----------
const tradeForm = document.getElementById('trade-form');
const settingsForm = document.getElementById('settings-form');
const tradeTableBody = document.getElementById('trade-table-body');
const totalCapitalEl = document.getElementById('total-capital');
const currentEquityEl = document.getElementById('current-equity');
const maxDrawdownEl = document.getElementById('max-drawdown');
const currentRiskEl = document.getElementById('current-risk');
const openTradesEl = document.getElementById('open-trades');
const winRateEl = document.getElementById('win-rate');

let equityChart = null;
let rrChart = null;

function fmt(n, digits = 2) {
    return Number(n).toFixed(digits);
}

function renderOverview() {
    totalCapitalEl.textContent = fmt(totalCapital);
    currentEquityEl.textContent = fmt(currentEquity());
    maxDrawdownEl.textContent = fmt(maxDrawdownPct());
    currentRiskEl.textContent = fmt(currentRiskPct());
    openTradesEl.textContent = trades.filter(t => !isClosed(t)).length;
    const wr = winRatePct();
    winRateEl.textContent = wr === null ? '—' : fmt(wr) + '%';
}

function renderTrades() {
    tradeTableBody.innerHTML = '';
    trades.forEach((trade, idx) => {
        const pl = tradeProfitLoss(trade);
        const rr = plannedRR(trade);
        const row = document.createElement('tr');
        row.innerHTML = `<td>${trade.date}</td>
                         <td>${trade.symbol}</td>
                         <td>${trade.type}</td>
                         <td>${trade.entry}</td>
                         <td>${trade.stop}</td>
                         <td>${trade.target}</td>
                         <td>${isClosed(trade) ? trade.exit : '—'}</td>
                         <td>${isClosed(trade) ? 'Closed' : 'Open'}</td>
                         <td>${Math.floor(trade.shares)}</td>
                         <td>${trade.risk}%</td>
                         <td>${rr === null ? '—' : fmt(rr)}</td>
                         <td>${pl === null ? '—' : fmt(pl)}</td>`;
        const actions = document.createElement('td');
        if (!isClosed(trade)) {
            const closeBtn = document.createElement('button');
            closeBtn.type = 'button';
            closeBtn.textContent = 'Close';
            closeBtn.addEventListener('click', () => closeTrade(idx));
            actions.appendChild(closeBtn);
        }
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', () => deleteTrade(idx));
        actions.appendChild(delBtn);
        row.appendChild(actions);
        tradeTableBody.appendChild(row);
    });
}

function renderCharts() {
    const closed = closedTrades();
    let running = totalCapital;
    const equityPoints = closed.map(t => { running += tradeProfitLoss(t); return fmt(running); });

    if (!equityChart) {
        equityChart = new Chart(document.getElementById('equity-chart'), {
            type: 'line',
            data: { labels: [], datasets: [{ label: 'Equity', data: [], borderColor: '#00FF7F', fill: false }] },
            options: { responsive: true }
        });
    }
    equityChart.data.labels = closed.map(t => t.date);
    equityChart.data.datasets[0].data = equityPoints;
    equityChart.update();

    if (!rrChart) {
        rrChart = new Chart(document.getElementById('rr-chart'), {
            type: 'bar',
            data: { labels: [], datasets: [{ label: 'Planned R:R per trade', data: [], backgroundColor: '#FFD700' }] },
            options: { responsive: true }
        });
    }
    rrChart.data.labels = trades.map(t => t.symbol);
    rrChart.data.datasets[0].data = trades.map(t => { const rr = plannedRR(t); return rr === null ? 0 : fmt(rr); });
    rrChart.update();
}

function renderAll() {
    renderOverview();
    renderTrades();
    renderCharts();
}

// ---------- Actions ----------
function closeTrade(idx) {
    const input = prompt('Actual exit price for ' + trades[idx].symbol + ':');
    if (input === null) return;
    const exit = parseFloat(input);
    if (isNaN(exit) || exit <= 0) { alert('Please enter a valid exit price.'); return; }
    trades[idx].exit = exit;
    saveState();
    renderAll();
}

function deleteTrade(idx) {
    trades.splice(idx, 1);
    saveState();
    renderAll();
}

tradeForm.addEventListener('submit', function (e) {
    e.preventDefault();
    const symbol = document.getElementById('stock-symbol').value.trim().toUpperCase();
    const type = document.getElementById('trade-type').value;
    const entry = parseFloat(document.getElementById('entry-price').value);
    const stop = parseFloat(document.getElementById('stop-loss').value);
    const target = parseFloat(document.getElementById('target-price').value);
    const exitRaw = document.getElementById('exit-price').value;
    const exit = exitRaw === '' ? null : parseFloat(exitRaw);

    const riskPerShare = type === 'Short' ? (stop - entry) : (entry - stop);
    if (riskPerShare <= 0) {
        alert(type === 'Short'
            ? 'For a Short trade the stop loss must be above the entry price.'
            : 'For a Long trade the stop loss must be below the entry price.');
        return;
    }

    const risk = currentRiskPct();
    const riskAmount = totalCapital * (risk / 100);
    const shares = riskAmount / riskPerShare;

    trades.push({
        date: new Date().toLocaleDateString(),
        symbol, type, entry, stop, target, exit,
        shares, risk: fmt(risk)
    });
    saveState();
    renderAll();
    tradeForm.reset();
});

settingsForm.addEventListener('submit', function (e) {
    e.preventDefault();
    const cap = parseFloat(document.getElementById('capital-input').value);
    const risk = parseFloat(document.getElementById('risk-input').value);
    if (!isNaN(cap) && cap > 0) totalCapital = cap;
    if (!isNaN(risk) && risk > 0 && risk <= 100) baseRisk = risk;
    saveState();
    renderAll();
});

document.getElementById('clear-all').addEventListener('click', function () {
    if (!trades.length) return;
    if (!confirm('Delete ALL trades? This cannot be undone.')) return;
    trades = [];
    saveState();
    renderAll();
});

// ---------- Init ----------
loadState();
document.getElementById('capital-input').value = totalCapital;
document.getElementById('risk-input').value = baseRisk;
renderAll();
