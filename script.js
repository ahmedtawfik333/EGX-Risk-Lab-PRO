// Basic JS for EGX Risk Lab PRO
let trades = [];
let totalCapital = 100000;
let currentEquity = 100000;
let baseRisk = 2;
let maxDrawdown = 10;

const tradeForm = document.getElementById('trade-form');
const tradeTableBody = document.getElementById('trade-table-body');
const totalCapitalEl = document.getElementById('total-capital');
const currentEquityEl = document.getElementById('current-equity');
const maxDrawdownEl = document.getElementById('max-drawdown');
const currentRiskEl = document.getElementById('current-risk');

function updateCurrentRisk() {
    let drawdown = ((totalCapital - currentEquity)/totalCapital)*100;
    let adjustmentFactor = 1 - (drawdown / maxDrawdown);
    if(adjustmentFactor < 0) adjustmentFactor = 0;
    let currentRisk = baseRisk * adjustmentFactor;
    currentRiskEl.textContent = currentRisk.toFixed(2);
    maxDrawdownEl.textContent = drawdown.toFixed(2);
    return currentRisk;
}

function addTrade(trade) {
    trades.push(trade);
    renderTrades();
    updateEquity(trade);
}

function renderTrades() {
    tradeTableBody.innerHTML = '';
    trades.forEach(trade => {
        let row = document.createElement('tr');
        row.innerHTML = `<td>${trade.date}</td>
                         <td>${trade.symbol}</td>
                         <td>${trade.type}</td>
                         <td>${trade.entry}</td>
                         <td>${trade.stop}</td>
                         <td>${trade.target}</td>
                         <td>${trade.risk}%</td>
                         <td>${trade.rr}</td>
                         <td>${trade.profitLoss}</td>`;
        tradeTableBody.appendChild(row);
    });
}

function updateEquity(trade) {
    currentEquity += trade.profitLoss;
    totalCapitalEl.textContent = totalCapital;
    currentEquityEl.textContent = currentEquity.toFixed(2);
    updateCurrentRisk();
    updateCharts();
}

tradeForm.addEventListener('submit', function(e){
    e.preventDefault();
    let symbol = document.getElementById('stock-symbol').value;
    let entry = parseFloat(document.getElementById('entry-price').value);
    let stop = parseFloat(document.getElementById('stop-loss').value);
    let target = parseFloat(document.getElementById('target-price').value);
    let risk = updateCurrentRisk();
    let riskAmount = totalCapital * (risk/100);
    let shares = riskAmount / (entry - stop);
    let rr = (target - entry)/(entry - stop);
    let profitLoss = (target - entry)*shares;

    addTrade({
        date: new Date().toLocaleDateString(),
        symbol: symbol,
        type: 'Long',
        entry: entry,
        stop: stop,
        target: target,
        risk: risk.toFixed(2),
        rr: rr.toFixed(2),
        profitLoss: profitLoss.toFixed(2)
    });

    tradeForm.reset();
});

// Chart.js placeholders
let equityChart = new Chart(document.getElementById('equity-chart'), {
    type: 'line',
    data: {
        labels: [],
        datasets: [{label: 'Equity', data: [], borderColor: '#00FF7F', fill: false}]
    },
    options: {responsive: true}
});

function updateCharts(){
    equityChart.data.labels = trades.map(t => t.date);
    equityChart.data.datasets[0].data = trades.map(t => totalCapital + trades.slice(0, trades.indexOf(t)+1).reduce((a,b)=>a+parseFloat(b.profitLoss),0));
    equityChart.update();
}
