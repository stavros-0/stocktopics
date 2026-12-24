import { chartColor, chartColors, darkChartDefaults, greenLineDataset, loadJson } from './lib/chartDefaults.js';

function withDarkChartDefaults(options = {}) {
    const scales = Object.entries(options.scales || {}).reduce((mergedScales, [scaleName, scaleOptions]) => {
        const defaultScale = darkChartDefaults.scales[scaleName] || darkChartDefaults.scales.y;

        return {
            ...mergedScales,
            [scaleName]: {
                ...defaultScale,
                ...scaleOptions,
                ticks: {
                    ...defaultScale.ticks,
                    ...scaleOptions.ticks
                },
                grid: {
                    ...defaultScale.grid,
                    ...scaleOptions.grid
                }
            }
        };
    }, darkChartDefaults.scales);

    return {
        ...darkChartDefaults,
        ...options,
        plugins: {
            ...darkChartDefaults.plugins,
            ...options.plugins,
            legend: {
                ...darkChartDefaults.plugins.legend,
                ...options.plugins?.legend,
                labels: {
                    ...darkChartDefaults.plugins.legend.labels,
                    ...options.plugins?.legend?.labels
                }
            }
        },
        scales
    };
}

function getChartContext(id) {
    const canvas = document.getElementById(id);
    return canvas ? canvas.getContext('2d') : null;
}

function setupChartContainers() {
    document.querySelectorAll('.dashboard-view .card > canvas').forEach(canvas => {
        const container = document.createElement('div');
        container.className = 'chart-container';
        canvas.removeAttribute('width');
        canvas.removeAttribute('height');
        canvas.before(container);
        container.append(canvas);
    });
}

const periodChartIds = new Set([
    'equityAssets',
    'cryptoAssets',
    'cryptoRevenueAssets',
    'optionsAssets',
    'aucBreakdown',
    'revenueChart',
    'expenseMix',
    'expenseMixPercentage',
    'transactionRevenueBreakdown',
    'transactionRevenueMixPercentage',
    'revenueMix',
    'starbucksRevenueBreakdown',
    'revenueMixPercentage',
    'nikeProductMix',
    'nikeProductMixPercentage',
    'nikeChannelMix',
    'nikeChannelMixPercentage',
    'nikeExpenseMix',
    'nikeExpenseMixPercentage',
    'nikeRevenueVsExpenses',
    'netInterestBreakdown',
    'netInterestMixPercentage',
    'revenuePlatformAssets',
    'platformAssetsPerCustomer',
    'goldSubscribers',
    'goldShare',
    'creditCardProvisions',
    'dilutedShares',
    'starbucksDilutedShares',
    'starbucksMarginsPerShare',
    'starbucksCostMix'
]);

const chartPeriods = {};
let activeRenderChartId = null;
let cachedDashboardData = null;
let metaDataPromise = null;
let coreweaveDataPromise = null;
let coreweaveCashDebtPromise = null;
let c3aiDataPromise = null;
let c3aiQ4PerSharePromise = null;
let fiservDataPromise = null;
let dynamicCharts = [];
const chartInstances = {};
let selectedCompany = 'Robinhood';
let activeView = 'home';
let robinhoodLayout = null;
let cachedRotheraSnapshot = null;
let activeRotheraFilter = 'All';
const chainMetricPromises = new Map();
let activeChainRange = 30;

const chainMetrics = [
    { key: 'txcount', chartId: 'chainTransactions', label: 'Transactions', color: '#A7C9A4', currency: false },
    { key: 'daa', chartId: 'chainAddresses', label: 'Active addresses', color: '#92A8BF', currency: false },
    { key: 'tvl', chartId: 'chainValueSecured', label: 'Value secured', color: '#C8B29B', currency: true },
    { key: 'fees', chartId: 'chainRevenue', label: 'Chain revenue', color: '#A7C9A4', currency: true },
    { key: 'rent_paid', chartId: 'chainL1Costs', label: 'L1 costs', color: '#92A8BF', currency: true },
    { key: 'profit', chartId: 'chainProfit', label: 'Estimated chain profit', color: '#C8B29B', currency: true }
];

const rotheraProductNames = {
    NFLGAME: 'NFL games', NFLSPREAD: 'NFL spreads', NFLTOTAL: 'NFL totals', NFL: 'NFL season futures',
    MLBGAME: 'MLB games', MLBSPREAD: 'MLB spreads', MLBTOTAL: 'MLB totals',
    NBAGAME: 'NBA games', NBASPREAD: 'NBA spreads', NBATOTAL: 'NBA totals', NBA: 'NBA season futures',
    NHLGAME: 'NHL games', NHLSPREAD: 'NHL spreads', NHLTOTAL: 'NHL totals',
    SENRACE: 'Senate races', GOVRACE: 'Governor races', HOURACE: 'House races',
    CNTRLHOU: 'House control', CNTRLSEN: 'Senate control', CNTRLCONG: 'Congress control',
    ECUSFED: 'Fed rate decision', ECUNEMP: 'Unemployment claims', ECPCE: 'PCE inflation'
};

const robinhoodSections = [
    {
        id: 'robinhood-overview',
        title: 'Overview',
        preview: { field: 'Revenue', label: 'Revenue', divisor: 1000, decimals: 2, suffix: 'B', prefix: '$' },
        chartIds: ['revenueChart', 'fundedCustomers', 'platformAssets', 'netDeposits', 'velocityChart', 'goldSubscribers', 'goldShare', 'growthChart']
    },
    {
        id: 'robinhood-assets',
        title: 'Customers & assets',
        preview: { field: 'TotalCustomers', label: 'Funded customers', divisor: 1000, decimals: 1, suffix: 'M', prefix: '' },
        chartIds: ['aucBreakdown', 'revenuePlatformAssets', 'cryptoRevenueAssets', 'equityAssets', 'cryptoAssets', 'optionsAssets', 'platformAssetsPerCustomer']
    },
    {
        id: 'robinhood-trading',
        title: 'Transaction Volumes',
        preview: { kind: 'transactionVolumes' },
        chartIds: ['equities', 'crypto', 'options']
    },
    {
        id: 'robinhood-breakdowns',
        title: 'Breakdowns & mix',
        preview: { field: 'TransactionRevenue', label: 'Transaction revenue', divisor: 1, decimals: 0, suffix: 'M', prefix: '$' },
        chartIds: ['revenueMix', 'revenueMixPercentage', 'transactionRevenueBreakdown', 'transactionRevenueMixPercentage', 'expenseMix', 'expenseMixPercentage', 'netInterestBreakdown', 'netInterestMixPercentage']
    },
    {
        id: 'robinhood-banking',
        title: 'Banking & credit',
        preview: { field: 'CashSweepRevenue', label: 'Cash sweep revenue', divisor: 1, decimals: 0, suffix: 'M', prefix: '$' },
        chartIds: ['bankingChart', 'bankingAUM', 'margin', 'cashSweep', 'creditCardProvisions', 'creditCardBalanceSheet', 'creditCardBalanceSheetPercentage', 'creditCardFICO']
    }
];

function setupRobinhoodSections() {
    const dashboard = document.querySelector('[data-app-view="dashboard"]');
    const dashboardGrid = dashboard.querySelector('.grid');
    const originalCards = [...dashboardGrid.children];
    const cardsByChartId = new Map(originalCards.map(card => [card.querySelector('canvas')?.id, card]));
    const groupCards = document.createElement('div');
    const backButton = document.createElement('button');
    const sectionContainer = document.createElement('div');
    const rotheraSection = dashboard.querySelector('#robinhood-rothera');
    const chainSection = dashboard.querySelector('#robinhood-chain');

    groupCards.className = 'robinhood-group-grid is-hidden';
    backButton.type = 'button';
    backButton.className = 'robinhood-detail-back is-hidden';
    backButton.textContent = '← All Robinhood topics';
    sectionContainer.className = 'robinhood-sections is-hidden';

    const groups = robinhoodSections.map(section => {
        const button = document.createElement('button');
        const isTransactionVolumes = section.preview.kind === 'transactionVolumes';
        const title = document.createElement('span');
        const metric = document.createElement('span');
        const metricLabel = document.createElement('span');
        const metricValue = document.createElement('strong');
        const metricQuarter = document.createElement('small');
        const sparkline = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        const sparklineLine = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
        const arrow = document.createElement('span');
        const sectionElement = document.createElement('section');
        const heading = document.createElement('h2');
        const grid = document.createElement('div');

        button.type = 'button';
        button.className = 'robinhood-group-card';
        title.className = 'robinhood-group-card__title';
        title.textContent = section.title;
        metric.className = 'robinhood-group-card__metric';
        const breakdownValues = {};
        if (isTransactionVolumes) {
            metric.classList.add('robinhood-group-card__metric--breakdown');
            [['Equities', 'equities'], ['Crypto', 'crypto'], ['Options', 'options']].forEach(([label, key]) => {
                const item = document.createElement('span');
                const itemLabel = document.createElement('span');
                const itemValue = document.createElement('strong');
                item.className = 'robinhood-group-card__breakdown-item';
                itemLabel.textContent = label;
                itemValue.textContent = '—';
                item.append(itemLabel, itemValue);
                metric.append(item);
                breakdownValues[key] = itemValue;
            });
            metric.append(metricQuarter);
        } else {
            metricLabel.textContent = section.preview.label;
            metricValue.textContent = '—';
            metric.append(metricLabel, metricValue, metricQuarter);
        }
        sparkline.classList.add('robinhood-group-card__sparkline');
        sparkline.setAttribute('viewBox', '0 0 280 68');
        sparkline.setAttribute('preserveAspectRatio', 'none');
        sparkline.setAttribute('aria-hidden', 'true');
        sparkline.append(sparklineLine);
        arrow.className = 'robinhood-group-card__arrow';
        arrow.textContent = '↗';
        arrow.setAttribute('aria-hidden', 'true');
        button.append(title, metric);
        if (!isTransactionVolumes) button.append(sparkline);
        button.append(arrow);
        groupCards.append(button);

        sectionElement.id = section.id;
        sectionElement.className = 'robinhood-section is-hidden';
        heading.textContent = section.title;
        grid.className = 'grid';
        sectionElement.append(heading, grid);
        sectionContainer.append(sectionElement);

        button.addEventListener('click', () => {
            showRobinhoodGroup(section.id);
            window.scrollTo(0, 0);
            loadChartData().catch(showDashboardError);
        });

        return { sectionElement, grid, cards: section.chartIds.map(chartId => cardsByChartId.get(chartId)), metricValue, metricQuarter, sparklineLine, breakdownValues };
    });

    groupCards.append(document.querySelector('#robinhood-additional-topics').content.cloneNode(true));
    sectionContainer.append(rotheraSection);
    sectionContainer.append(chainSection);

    groupCards.querySelector('[data-rothera-card]').addEventListener('click', () => {
        showRobinhoodGroup('robinhood-rothera');
        window.scrollTo(0, 0);
        loadRotheraDashboard().catch(showDashboardError);
    });
    groupCards.querySelector('[data-chain-card]').addEventListener('click', () => {
        showRobinhoodGroup('robinhood-chain');
        window.scrollTo(0, 0);
        loadChainDashboard();
    });

    chainSection.querySelector('.chain-dashboard__toolbar').addEventListener('click', event => {
        const button = event.target.closest('[data-chain-range]');
        if (!button) return;
        activeChainRange = button.dataset.chainRange === 'all' ? 'all' : Number(button.dataset.chainRange);
        chainSection.querySelectorAll('[data-chain-range]').forEach(rangeButton => {
            const selected = rangeButton === button;
            rangeButton.classList.toggle('is-active', selected);
            rangeButton.setAttribute('aria-pressed', String(selected));
        });
        loadChainDashboard();
    });

    rotheraSection.querySelector('.rothera-filters').addEventListener('click', event => {
        const button = event.target.closest('[data-rothera-filter]');
        if (!button || !cachedRotheraSnapshot) {
            return;
        }

        activeRotheraFilter = button.dataset.rotheraFilter;
        rotheraSection.querySelectorAll('[data-rothera-filter]').forEach(filterButton => {
            const isActive = filterButton === button;
            filterButton.classList.toggle('is-active', isActive);
            filterButton.setAttribute('aria-pressed', String(isActive));
        });
        renderRotheraProducts(cachedRotheraSnapshot);
    });

    backButton.addEventListener('click', () => {
        clearDynamicCharts();
        showRobinhoodGroup(null);
        window.scrollTo(0, 0);
    });

    dashboard.prepend(groupCards, backButton, sectionContainer);
    robinhoodLayout = { dashboardGrid, originalCards, groupCards, backButton, sectionContainer, rotheraSection, chainSection, groups, isGrouped: false };
}

function showRobinhoodGroup(sectionId) {
    const { groupCards, backButton, sectionContainer, rotheraSection, chainSection, groups } = robinhoodLayout;
    const isDetail = Boolean(sectionId);

    groupCards.classList.toggle('is-hidden', isDetail);
    backButton.classList.toggle('is-hidden', !isDetail);
    sectionContainer.classList.toggle('is-hidden', !isDetail);
    groups.forEach(({ sectionElement }) => {
        sectionElement.classList.toggle('is-hidden', sectionElement.id !== sectionId);
    });
    rotheraSection.classList.toggle('is-hidden', rotheraSection.id !== sectionId);
    chainSection.classList.toggle('is-hidden', chainSection.id !== sectionId);
}

function updateRobinhoodSections() {
    const isRobinhood = selectedCompany === 'Robinhood';
    const { dashboardGrid, originalCards, groupCards, backButton, sectionContainer, groups } = robinhoodLayout;

    if (robinhoodLayout.isGrouped === isRobinhood) {
        if (isRobinhood) {
            clearDynamicCharts();
            showRobinhoodGroup(null);
        }
        return;
    }

    clearDynamicCharts();
    if (isRobinhood) {
        groups.forEach(({ grid, cards }) => grid.append(...cards));
    } else {
        dashboardGrid.replaceChildren(...originalCards);
    }

    dashboardGrid.classList.toggle('is-hidden', isRobinhood);
    groupCards.classList.toggle('is-hidden', !isRobinhood);
    backButton.classList.add('is-hidden');
    sectionContainer.classList.add('is-hidden');
    robinhoodLayout.isGrouped = isRobinhood;
}

function sparklinePoints(values) {
    const minimum = Math.min(...values);
    const range = Math.max(...values) - minimum || 1;

    return values.map((value, index) => {
        const horizontal = values.length === 1 ? 140 : 4 + index * 272 / (values.length - 1);
        const vertical = 62 - (value - minimum) / range * 56;
        return `${horizontal},${vertical}`;
    }).join(' ');
}

function loadTransactionVolumePreview(monthlyMetrics) {
    const latest = monthlyMetrics.at(-1);
    if (!latest) return;
    const index = robinhoodSections.findIndex(section => section.preview.kind === 'transactionVolumes');
    const { breakdownValues, metricQuarter } = robinhoodLayout.groups[index];
    breakdownValues.equities.textContent = `$${latest.Equities.toFixed(1)}B`;
    breakdownValues.crypto.textContent = `$${latest.Crypto.toFixed(1)}B`;
    breakdownValues.options.textContent = `${latest.Options.toFixed(1)}M`;
    const [month, year] = latest.Month.split('/').map(Number);
    metricQuarter.textContent = new Date(2000 + year, month - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

function loadRobinhoodGroupPreviews(financials) {
    robinhoodSections.forEach((section, index) => {
        if (section.preview.kind === 'transactionVolumes') return;

        const rows = financials.filter(row => typeof row[section.preview.field] === 'number');
        const latestRow = rows.at(-1);

        if (!latestRow) {
            return;
        }

        const { metricValue, metricQuarter, sparklineLine } = robinhoodLayout.groups[index];
        const { field, divisor, decimals, suffix, prefix } = section.preview;
        metricValue.textContent = `${prefix}${(latestRow[field] / divisor).toFixed(decimals)}${suffix}`;
        metricQuarter.textContent = `Q${latestRow.Quarter.slice(1, 2)} 20${latestRow.Quarter.slice(2)}`;
        sparklineLine.setAttribute('points', sparklinePoints(rows.slice(-8).map(row => row[field])));
    });
}

function formatRotheraVolume(volume) {
    return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(volume);
}

async function loadRotheraSnapshot() {
    if (!cachedRotheraSnapshot) {
        cachedRotheraSnapshot = await loadJson('./data/rothera_snapshot.json');
    }

    document.querySelector('[data-rothera-card-volume]').textContent = formatRotheraVolume(cachedRotheraSnapshot.totalVolume);
    document.querySelector('[data-rothera-card-date]').textContent = cachedRotheraSnapshot.date;
    return cachedRotheraSnapshot;
}

function renderRotheraProducts(snapshot) {
    const list = robinhoodLayout.rotheraSection.querySelector('[data-rothera-products]');
    const products = snapshot.products.filter(product =>
        product.volume > 0 && (activeRotheraFilter === 'All' || product.category === activeRotheraFilter)
    ).slice(0, 8);

    list.replaceChildren();
    if (!products.length) {
        const empty = document.createElement('li');
        empty.className = 'rothera-products__empty';
        empty.textContent = 'No volume in this topic on this date.';
        list.append(empty);
        return;
    }

    const highestVolume = products[0].volume;
    products.forEach((product, index) => {
        const item = document.createElement('li');
        const name = document.createElement('span');
        const code = document.createElement('small');
        const volume = document.createElement('strong');
        const track = document.createElement('span');
        const bar = document.createElement('span');

        item.className = 'rothera-products__item';
        name.className = 'rothera-products__name';
        name.textContent = `${String(index + 1).padStart(2, '0')}  ${rotheraProductNames[product.code] || product.code}`;
        code.textContent = product.code;
        volume.textContent = formatRotheraVolume(product.volume);
        volume.title = `${product.volume.toLocaleString()} contracts`;
        track.className = 'rothera-products__track';
        bar.style.width = `${product.volume / highestVolume * 100}%`;
        track.append(bar);
        item.append(name, code, volume, track);
        list.append(item);
    });
}

async function loadRotheraDashboard() {
    const snapshot = await loadRotheraSnapshot();
    if (robinhoodLayout.rotheraSection.classList.contains('is-hidden')) {
        return;
    }

    const dashboard = robinhoodLayout.rotheraSection;
    const date = dashboard.querySelector('[data-rothera-date]');
    date.dateTime = snapshot.date;
    date.textContent = new Date(`${snapshot.date}T00:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    dashboard.querySelector('[data-rothera-stat="total"]').textContent = formatRotheraVolume(snapshot.totalVolume);
    snapshot.categories.forEach(category => {
        const stat = [...dashboard.querySelectorAll('[data-rothera-stat]')].find(element => element.dataset.rotheraStat === category.name);
        if (stat) {
            stat.textContent = formatRotheraVolume(category.volume);
            stat.title = `${category.volume.toLocaleString()} contracts`;
        }
    });

    const categories = snapshot.categories.filter(category => category.volume > 0);
    createChart(getChartContext('rotheraCategoryVolume'), {
        type: 'bar',
        data: {
            labels: categories.map(category => category.name),
            datasets: [{
                label: 'Contracts',
                data: categories.map(category => category.volume),
                backgroundColor: ['#A7C9A4', '#C8B29B', '#92A8BF', '#B79AB0', '#A3AAA0']
            }]
        },
        options: withDarkChartDefaults({
            indexAxis: 'y',
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: context => `${context.parsed.x.toLocaleString()} contracts` } }
            },
            scales: {
                x: { ticks: { callback: value => formatRotheraVolume(value) } },
                y: { grid: { display: false } }
            }
        })
    });
    renderRotheraProducts(snapshot);
}

function chainSeries(payload, metric) {
    const daily = payload?.details?.timeseries?.daily;
    const timeIndex = daily?.types?.indexOf('unix');
    const valueIndex = daily?.types?.indexOf(metric.currency ? 'usd' : 'value');
    if (!Number.isInteger(timeIndex) || timeIndex < 0 || !Number.isInteger(valueIndex) || valueIndex < 0 || !Array.isArray(daily?.data)) {
        throw new Error(`Invalid ${metric.label.toLowerCase()} data`);
    }
    const points = daily.data
        .map(row => ({ date: row[timeIndex], value: row[valueIndex] }))
        .filter(point => Number.isFinite(point.date) && Number.isFinite(point.value));
    if (!points.length) throw new Error(`No ${metric.label.toLowerCase()} data available`);
    return points;
}

function formatChainValue(value, currency = false) {
    return `${currency ? '$' : ''}${new Intl.NumberFormat('en-US', {
        notation: 'compact', maximumFractionDigits: 2
    }).format(value)}`;
}

function formatChainDate(timestamp) {
    return new Date(timestamp).toLocaleDateString('en-US', {
        timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric'
    });
}

function loadChainMetric(metric) {
    if (!chainMetricPromises.has(metric.key)) {
        const request = (async () => {
            const url = `https://api.growthepie.com/v1/metrics/chains/robinhood/${metric.key}.json`;
            const response = await fetch(url);
            if (!response.ok) throw new Error(`Network data request failed (${response.status})`);
            return chainSeries(await response.json(), metric);
        })().catch(error => {
            chainMetricPromises.delete(metric.key);
            throw error;
        });
        chainMetricPromises.set(metric.key, request);
    }
    return chainMetricPromises.get(metric.key);
}

async function loadChainData() {
    const entries = await Promise.all(chainMetrics.map(async metric => [metric.key, await loadChainMetric(metric)]));
    return Object.fromEntries(entries);
}

async function loadChainPreview() {
    try {
        const latest = (await loadChainMetric(chainMetrics[0])).at(-1);
        document.querySelector('[data-chain-card-transactions]').textContent = formatChainValue(latest.value);
        document.querySelector('[data-chain-card-date]').textContent = formatChainDate(latest.date);
    } catch (error) {
        document.querySelector('[data-chain-card-date]').textContent = 'Data unavailable';
    }
}

function renderChainAggregates(data, dashboard) {
    const revenue = new Map(data.fees.map(point => [point.date, point.value]));
    const costs = new Map(data.rent_paid.map(point => [point.date, point.value]));
    const matched = data.profit.filter(point => revenue.has(point.date) && costs.has(point.date));
    const body = dashboard.querySelector('[data-chain-aggregates]');
    const note = dashboard.querySelector('[data-chain-aggregate-note]');
    body.replaceChildren();
    if (!matched.length) {
        note.textContent = 'No dates have all three economics series available.';
        return;
    }

    const latestDate = matched.at(-1).date;
    const dayMs = 24 * 60 * 60 * 1000;
    const periods = [
        { label: 'Last 7 days', days: 7 },
        { label: 'Last 30 days', days: 30 },
        { label: 'All available data', days: null }
    ];
    const dollar = value => new Intl.NumberFormat('en-US', {
        style: 'currency', currency: 'USD', maximumFractionDigits: 0
    }).format(value);

    periods.forEach(period => {
        const start = period.days ? latestDate - (period.days - 1) * dayMs : matched[0].date;
        const points = matched.filter(point => point.date >= start && point.date <= latestDate);
        const totals = points.reduce((sum, point) => ({
            fees: sum.fees + revenue.get(point.date),
            rent_paid: sum.rent_paid + costs.get(point.date),
            profit: sum.profit + point.value
        }), { fees: 0, rent_paid: 0, profit: 0 });
        const row = document.createElement('tr');
        const periodCell = document.createElement('th');
        const periodLabel = document.createElement('span');
        const periodDates = document.createElement('small');
        periodCell.scope = 'row';
        periodLabel.textContent = period.label;
        periodDates.textContent = `${formatChainDate(start)} – ${formatChainDate(latestDate)} · ${points.length}${period.days ? `/${period.days}` : ''} days`;
        periodCell.append(periodLabel, periodDates);
        row.append(periodCell);
        ['fees', 'rent_paid', 'profit'].forEach(key => {
            const cell = document.createElement('td');
            cell.textContent = dollar(totals[key]);
            row.append(cell);
        });
        body.append(row);
    });
    note.textContent = 'Totals include only UTC dates with revenue, L1 cost, and profit values available. They exclude partner sharing and other Robinhood expenses.';
}

async function loadChainDashboard() {
    const dashboard = robinhoodLayout.chainSection;
    const status = dashboard.querySelector('[data-chain-status]');
    status.textContent = 'Loading network data…';
    try {
        const data = await loadChainData();
        if (dashboard.classList.contains('is-hidden')) return;

        chainMetrics.forEach(metric => {
            const points = data[metric.key];
            const latest = points.at(-1);
            const value = dashboard.querySelector(`[data-chain-stat="${metric.key}"]`);
            value.textContent = formatChainValue(latest.value, metric.currency);
            value.title = `${metric.currency ? '$' : ''}${latest.value.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
            dashboard.querySelector(`[data-chain-stat-date="${metric.key}"]`).textContent = formatChainDate(latest.date);

            const visible = activeChainRange === 'all' ? points : points.slice(-activeChainRange);
            createChart(getChartContext(metric.chartId), {
                type: 'line',
                data: {
                    labels: visible.map(point => formatChainDate(point.date)),
                    datasets: [{
                        label: metric.label,
                        data: visible.map(point => point.value),
                        borderColor: metric.color,
                        backgroundColor: metric.color,
                        borderWidth: 2,
                        pointRadius: 0,
                        pointHoverRadius: 4,
                        tension: 0.15
                    }]
                },
                options: withDarkChartDefaults({
                    maintainAspectRatio: false,
                    interaction: { intersect: false, mode: 'index' },
                    plugins: {
                        legend: { display: false },
                        tooltip: { callbacks: { label: context => `${metric.label}: ${metric.currency ? '$' : ''}${context.parsed.y.toLocaleString('en-US', { maximumFractionDigits: 0 })}` } }
                    },
                    scales: {
                        x: { ticks: { maxTicksLimit: 7, maxRotation: 0 } },
                        y: { ticks: { callback: value => formatChainValue(value, metric.currency) } }
                    }
                })
            });
        });
        renderChainAggregates(data, dashboard);
        const latestDate = data.txcount.at(-1).date;
        const date = dashboard.querySelector('[data-chain-date]');
        date.dateTime = new Date(latestDate).toISOString().slice(0, 10);
        date.textContent = formatChainDate(latestDate);
        status.textContent = '';
    } catch (error) {
        if (!dashboard.classList.contains('is-hidden')) status.textContent = `Network data could not load: ${error.message}`;
    }
}

async function loadHomeCompanyCards() {
    try {
        const companies = await loadJson('./data/financials.json');

        loadRobinhoodGroupPreviews(companies.find(company => company.Company === 'Robinhood').Financials);

        companies.forEach(({ Company: company, Financials: financials }) => {
            const revenueRows = financials.filter(row => typeof row.Revenue === 'number');
            const latestRow = revenueRows.at(-1);
            const revenueElement = document.querySelector(`[data-home-revenue="${company}"]`);
            const quarterElement = document.querySelector(`[data-home-quarter="${company}"]`);
            const sparkline = document.querySelector(`[data-home-sparkline="${company}"]`);

            if (!latestRow || !revenueElement || !quarterElement || !sparkline) {
                return;
            }

            revenueElement.textContent = `$${(latestRow.Revenue / 1000).toFixed(2)}B`;
            quarterElement.textContent = `Q${latestRow.Quarter.slice(1, 2)} 20${latestRow.Quarter.slice(2)}`;

            sparkline.setAttribute('points', sparklinePoints(revenueRows.slice(-8).map(row => row.Revenue)));
        });

        const meta = await getMetaData();
        const latestMeta = meta.financials.at(-1);
        document.querySelector('[data-home-revenue="Meta"]').textContent = `$${(latestMeta.Revenue / 1000).toFixed(2)}B`;
        document.querySelector('[data-home-quarter="Meta"]').textContent = latestMeta.Quarter;
        document.querySelector('[data-home-sparkline="Meta"]').setAttribute('points', sparklinePoints(meta.financials.map(row => row.Revenue)));

        const fiserv = await getFiservData();
        const latestFiserv = fiserv.periods.at(-1);
        document.querySelector('[data-home-revenue="Fiserv"]').textContent = `$${(latestFiserv.revenue / 1000).toFixed(2)}B`;
        document.querySelector('[data-home-quarter="Fiserv"]').textContent = latestFiserv.quarter;
        document.querySelector('[data-home-sparkline="Fiserv"]').setAttribute('points', sparklinePoints(fiserv.periods.map(period => period.revenue)));

    } catch (error) {
        console.warn('Could not load home company financials', error);
    }
}

async function loadSafeBulkersHomeCard() {
    try {
        const { periods } = await loadJson('./data/safe_bulkers.json');
        const latest = periods.at(-1);
        if (!latest) return;

        document.querySelector('[data-home-revenue="Safe Bulkers"]').textContent = `$${latest.revenue.toFixed(2)}M`;
        document.querySelector('[data-home-quarter="Safe Bulkers"]').textContent = latest.quarter;
        document.querySelector('[data-home-sparkline="Safe Bulkers"]').setAttribute('points', sparklinePoints(periods.map(period => period.revenue)));
    } catch (error) {
        console.warn('Could not load Safe Bulkers home card', error);
    }
}

function renderSafeBulkersCapital(page, capital) {
    if (!capital) throw new Error('Missing Safe Bulkers capital activity');
    const money = value => '$' + Math.abs(value).toFixed(1) + 'M';
    const sum = entries => entries.reduce((total, entry) => total + entry.amount, 0);
    const totalIn = sum(capital.inflows);
    const nonDebtInflows = capital.inflows.filter(entry => entry.kind !== 'debt');
    const debtInflows = capital.inflows.filter(entry => entry.kind === 'debt');
    const totalOut = sum(capital.outflows);
    const closingCash = capital.openingCashRestricted + totalIn - totalOut + capital.foreignExchangeEffect;
    if (Math.abs(closingCash - capital.closingCashRestricted) > 0.0001) throw new Error('Safe Bulkers cash bridge does not reconcile');
    const sheetNumber = value => value.toFixed(1);
    const makeSheetRow = (label, amount, detail = '', kind = '') => {
        const row = document.createElement('tr');
        if (kind) row.className = 'sb-sheet-row--' + kind;
        const name = document.createElement('th');
        name.scope = 'row';
        name.textContent = label;
        if (detail) {
            const note = document.createElement('small');
            note.textContent = detail;
            name.append(note);
        }
        const amountCell = document.createElement('td');
        amountCell.textContent = sheetNumber(amount);
        row.append(name, amountCell);
        return row;
    };
    const makeSectionRow = label => {
        const row = document.createElement('tr');
        row.className = 'sb-sheet-row--section';
        const heading = document.createElement('th');
        heading.colSpan = 2;
        heading.textContent = label;
        row.append(heading);
        return row;
    };
    page.querySelector('[data-sb-capital-in-ledger]').replaceChildren(
        ...nonDebtInflows.map(entry => makeSheetRow(entry.label, entry.amount, entry.detail)),
        makeSheetRow('Non-debt cash subtotal', sum(nonDebtInflows), '', 'subtotal'),
        makeSectionRow('Debt financing'),
        ...debtInflows.map(entry => makeSheetRow(entry.label, entry.amount, entry.detail)),
        makeSheetRow('Debt financing subtotal', sum(debtInflows), '', 'subtotal'),
        makeSheetRow('Total cash in', totalIn, '', 'total')
    );
    page.querySelector('[data-sb-capital-out-ledger]').replaceChildren(
        ...capital.outflows.map(entry => makeSheetRow(entry.label, entry.amount, entry.detail)),
        makeSheetRow('Total cash out / transferred', totalOut, '', 'total')
    );
    const makeBalanceRow = (label, value, kind = '', showSign = false) => {
        const row = document.createElement('tr');
        if (kind) row.className = 'sb-sheet-row--' + kind;
        const name = document.createElement('th');
        name.scope = 'row';
        name.textContent = label;
        const amount = document.createElement('td');
        amount.textContent = (value < 0 ? '−' : showSign ? '+' : '') + sheetNumber(Math.abs(value));
        row.append(name, amount);
        return row;
    };
    page.querySelector('[data-sb-capital-balance]').replaceChildren(
        makeBalanceRow('Opening balance · Jan 1', capital.openingCashRestricted),
        makeBalanceRow('Cash in', totalIn, '', true),
        makeBalanceRow('Cash out / transferred', -totalOut, '', true),
        makeBalanceRow('Foreign exchange effect', capital.foreignExchangeEffect, '', true),
        makeBalanceRow('Closing balance · Sep 30', capital.closingCashRestricted, 'total')
    );
    page.querySelector('[data-sb-capital-liquidity]').replaceChildren(
        makeBalanceRow('Sep 30, 2026', capital.cashDepositsRestrictedSep30),
        makeBalanceRow('Nov 20, 2026', capital.cashDepositsRestrictedNov20, 'latest')
    );
    const commitments = capital.remainingNewbuildCommitmentsNov20;
    const commitmentTotal = sum(commitments);
    page.querySelector('[data-sb-capital-commitment-total]').textContent = money(commitmentTotal);
    page.querySelector('[data-sb-capital-commitments]').replaceChildren(...commitments.map(entry => {
        const item = document.createElement('div');
        item.className = 'sb-capital-commitment';
        const heading = document.createElement('div');
        const year = document.createElement('span');
        year.textContent = entry.year;
        const value = document.createElement('strong');
        value.textContent = money(entry.amount);
        heading.append(year, value);
        item.append(heading);
        return item;
    }));
}

function renderSafeBulkersNewbuildValues(page, comparison) {
    if (!comparison?.vesselsThroughSeptember?.length || !comparison.vesselCostTransfersIncludingOtherUpgrades || !comparison.kamsarmaxPromptResaleMarketPrice) {
        throw new Error('Missing Safe Bulkers newbuild comparison data');
    }
    const count = comparison.vesselsThroughSeptember.length;
    const accountingCeiling = comparison.vesselCostTransfersIncludingOtherUpgrades;
    const marketIndication = comparison.kamsarmaxPromptResaleMarketPrice * count;
    const money = amount => '$' + amount.toFixed(1) + 'M';
    const makeRow = (label, value, detail, kind) => {
        const row = document.createElement('div');
        row.className = 'sb-newbuild-values-row sb-newbuild-values-row--' + kind;
        const heading = document.createElement('div');
        heading.className = 'sb-capital-row-heading';
        const title = document.createElement('span');
        title.textContent = label;
        const amount = document.createElement('strong');
        amount.textContent = (kind === 'cost' ? '≤' : '') + money(value);
        heading.append(title, amount);
        const caption = document.createElement('small');
        caption.textContent = detail;
        row.append(heading, caption);
        return row;
    };
    page.querySelector('[data-sb-newbuild-vessels]').textContent = count + ' Japanese-built Kamsarmaxes delivered by September: ' + comparison.vesselsThroughSeptember.join(', ') + '.';
    page.querySelector('[data-sb-newbuild-values]').replaceChildren(
        makeRow('SB reported vessel-cost transfer ceiling', accountingCeiling, 'Includes upgrades to other vessels · at most $' + (Math.ceil(accountingCeiling / count * 10) / 10).toFixed(1) + 'M per newbuild', 'cost'),
        makeRow('Comparable prompt resale indication', marketIndication, money(comparison.kamsarmaxPromptResaleMarketPrice) + ' per Kamsarmax · ' + comparison.marketPriceDate, 'market')
    );
    page.querySelector('[data-sb-newbuild-cost-source]').href = comparison.costSource;
    page.querySelector('[data-sb-newbuild-market-source]').href = comparison.marketSource;
}

function renderSafeBulkersDebt(page, debt) {
    if (debt?.balancesBeforeDeferredCosts?.length !== 3) throw new Error('Missing Safe Bulkers debt balances');
    const [opening, september, november] = debt.balancesBeforeDeferredCosts;
    const money = value => '$' + Math.abs(value).toFixed(1) + 'M';
    const makeBalance = (entry, latest) => {
        const row = document.createElement('div');
        row.className = 'sb-debt-balance' + (latest ? ' sb-debt-balance--latest' : '');
        const label = document.createElement('span');
        label.textContent = entry.label;
        const amount = document.createElement('strong');
        amount.textContent = money(entry.amount);
        row.append(label, amount);
        return row;
    };
    page.querySelector('[data-sb-debt-balances]').replaceChildren(...debt.balancesBeforeDeferredCosts.map((entry, index) => makeBalance(entry, index === 2)));
    const flows = [
        { label: 'Early repayments', amount: debt.nineMonthPrepayments, kind: 'repayment' },
        { label: 'Scheduled repayments', amount: debt.nineMonthScheduledPayments, kind: 'repayment' },
        { label: 'New loan drawdowns', amount: debt.nineMonthDrawdowns, kind: 'borrowing' }
    ];
    const flowHeading = document.createElement('strong');
    flowHeading.textContent = 'Jan–Sep 2026 debt activity';
    page.querySelector('[data-sb-debt-flows]').replaceChildren(flowHeading, ...flows.map(entry => {
        const row = document.createElement('div');
        row.className = 'sb-debt-flow sb-debt-flow--' + entry.kind;
        const label = document.createElement('span');
        label.textContent = entry.label;
        const amount = document.createElement('strong');
        amount.textContent = (entry.kind === 'borrowing' ? '+' : '−') + money(entry.amount);
        row.append(label, amount);
        return row;
    }));
    const makeChange = (before, after, label, prominent) => {
        const difference = after.amount - before.amount;
        const percent = difference / before.amount * 100;
        const item = document.createElement('div');
        item.className = 'sb-debt-change' + (prominent ? ' sb-debt-change--prominent' : '') + (difference > 0 ? ' sb-debt-change--up' : '');
        const value = document.createElement('strong');
        value.textContent = (percent < 0 ? '−' : '+') + Math.abs(percent).toFixed(1) + '%';
        const caption = document.createElement('span');
        caption.textContent = label;
        const dollars = document.createElement('small');
        dollars.textContent = (difference < 0 ? '−' : '+') + money(difference);
        item.append(value, caption, dollars);
        return item;
    };
    page.querySelector('[data-sb-debt-changes]').replaceChildren(
        makeChange(september, november, 'Sep 30 → Nov 20, 2026', true),
        makeChange(opening, september, 'Dec 31, 2025 → Sep 30, 2026', false),
        makeChange(opening, november, 'Dec 31, 2025 → Nov 20, 2026', false)
    );
    page.querySelector('[data-sb-debt-source]').href = debt.source;
}

async function loadSafeBulkersOverview() {
    const page = document.querySelector('[data-app-view="safe-bulkers"]');
    const errorMessage = page.querySelector('[data-sb-error]');
    try {
        const { fleetPeriods, financialPeriods, periods, vesselSales2026 = [], vesselDeliveries2026 = [], fleetSnapshot2026, capitalActivity2026, newbuildCostComparison2026, debtActivity2026 } = await loadJson('./data/safe_bulkers.json');
        if (selectedCompany !== 'Safe Bulkers' || activeView === 'home' || page.querySelector('[data-sb-tab="overview"]').getAttribute('aria-selected') !== 'true') return;
        if (!fleetPeriods?.length || !financialPeriods?.length || !periods?.length) throw new Error('No Safe Bulkers chart data');
        const latest = fleetPeriods.at(-1);
        page.querySelector('[data-sb-source]').href = latest.source;
        page.querySelectorAll('[data-sb-financial-source]').forEach(link => { link.href = financialPeriods.at(-1).source; });
        errorMessage.classList.add('is-hidden');
        renderSafeBulkersCapital(page, capitalActivity2026);
        renderSafeBulkersNewbuildValues(page, newbuildCostComparison2026);
        renderSafeBulkersDebt(page, debtActivity2026);

        const deliveredSales = vesselSales2026.filter(sale => sale.status === 'delivered');
        const deliveredSalesByQuarter = new Map();
        for (const sale of deliveredSales) {
            const quarterSales = deliveredSalesByQuarter.get(sale.deliveryQuarter) || [];
            quarterSales.push(sale);
            deliveredSalesByQuarter.set(sale.deliveryQuarter, quarterSales);
        }
        const newbuildsByQuarter = new Map();
        for (const delivery of vesselDeliveries2026) {
            const quarterDeliveries = newbuildsByQuarter.get(delivery.deliveryQuarter) || [];
            quarterDeliveries.push(delivery);
            newbuildsByQuarter.set(delivery.deliveryQuarter, quarterDeliveries);
        }
        let fleetCount = fleetPeriods.find(period => period.quarter === 'Q1 2026')?.vessels;
        if (fleetCount == null || !fleetSnapshot2026) throw new Error('Missing Safe Bulkers fleet movement baseline');
        const movementPeriods = ['Q2 2026', 'Q3 2026', 'Q4 2026'].map(quarter => {
            const additions = newbuildsByQuarter.get(quarter) || [];
            const sales = deliveredSalesByQuarter.get(quarter) || [];
            fleetCount += additions.length - sales.length;
            const reportedCount = quarter === 'Q4 2026'
                ? fleetSnapshot2026.vessels
                : fleetPeriods.find(period => period.quarter === quarter)?.vessels;
            if (fleetCount !== reportedCount) throw new Error('Safe Bulkers fleet movements do not match reported fleet count');
            return { label: quarter === 'Q4 2026' ? 'Oct 2026' : quarter, additions, sales, agreedSales: [] };
        });
        const agreedSales = vesselSales2026.filter(sale => sale.status === 'agreed');
        if (agreedSales.length) movementPeriods.push({ label: agreedSales[0].deliveryMonth + ' expected', additions: [], sales: [], agreedSales });

        if (document.fonts?.load) await document.fonts.load('12px "IBM Plex Sans"');
        activeRenderChartId = null;
        createChart(getChartContext('sbMovementsChart'), {
            type: 'bar',
            data: {
                labels: movementPeriods.map(period => period.label),
                datasets: [
                    { label: 'Newbuilds added', data: movementPeriods.map(period => period.additions.length), backgroundColor: '#83d6bc', borderRadius: 4, maxBarThickness: 54 },
                    { label: 'Vessels sold', data: movementPeriods.map(period => -period.sales.length), backgroundColor: '#ef8f62', borderRadius: 4, maxBarThickness: 54 },
                    { label: 'Sale agreed', data: movementPeriods.map(period => -period.agreedSales.length), backgroundColor: '#a994de', borderRadius: 4, maxBarThickness: 54 }
                ]
            },
            options: withDarkChartDefaults({
                interaction: { mode: 'nearest', intersect: true },
                plugins: { legend: { display: true }, tooltip: { callbacks: {
                    label: context => context.dataset.label + ': ' + Math.abs(context.parsed.y),
                    afterLabel: context => {
                        const period = movementPeriods[context.dataIndex];
                        const events = [period.additions, period.sales, period.agreedSales][context.datasetIndex];
                        return events.map(event => context.datasetIndex === 0
                            ? event.vessel + ' · delivered ' + event.deliveryMonth
                            : event.vessel + ' · ' + event.class + ' · about ' + (Number(event.deliveryMonth.slice(-4)) - event.builtYear) + ' years old · $' + event.grossSalePrice.toFixed(1) + 'M gross');
                    }
                } } },
                scales: {
                    x: { grid: { display: false } },
                    y: { min: -2.5, max: 2.5, ticks: { stepSize: 1, callback: value => Number.isInteger(value) ? (value > 0 ? '+' : '') + value : '' }, title: { display: true, text: 'Vessels added (+) / sold (−)' } }
                }
            })
        });
        createChart(getChartContext('sbFleetChart'), {
            type: 'bar',
            data: {
                labels: fleetPeriods.map(period => period.quarter),
                datasets: [
                    { label: 'Total vessels', data: fleetPeriods.map(period => period.vessels), yAxisID: 'yVessels', backgroundColor: fleetPeriods.map(period => deliveredSalesByQuarter.has(period.quarter) ? '#ef8f62' : '#60a6d8'), borderRadius: 4, maxBarThickness: 42, order: 2 },
                    { label: 'Vessels, net ($M)', type: 'line', data: fleetPeriods.map(period => period.vesselsNet), yAxisID: 'yValue', borderColor: '#83d6bc', backgroundColor: '#83d6bc', tension: 0.25, pointRadius: 4, borderWidth: 2, order: 1 },
                    { label: 'Average fleet age (years)', type: 'line', data: fleetPeriods.map(period => period.averageAge), yAxisID: 'yAge', borderColor: '#f3bb76', backgroundColor: '#f3bb76', tension: 0.25, pointRadius: 4, borderWidth: 2, order: 1 }
                ]
            },
            options: withDarkChartDefaults({
                interaction: { mode: 'index', intersect: false },
                plugins: { legend: { display: true }, tooltip: { callbacks: {
                    afterBody: items => {
                        const quarter = fleetPeriods[items[0].dataIndex].quarter;
                        return [
                            ...(newbuildsByQuarter.get(quarter) || []).map(delivery => 'Newbuild: ' + delivery.vessel + ' · delivered ' + delivery.deliveryMonth),
                            ...(deliveredSalesByQuarter.get(quarter) || []).map(sale => 'Sold: ' + sale.vessel + ' · about ' + (2026 - sale.builtYear) + ' years old · delivered ' + sale.deliveryMonth)
                        ];
                    }
                } } },
                scales: {
                    y: { display: false },
                    yVessels: { type: 'linear', position: 'left', min: 0, suggestedMax: 50, title: { display: true, text: 'Vessels', color: '#60a6d8' }, ticks: { precision: 0 } },
                    yValue: { type: 'linear', position: 'right', suggestedMin: 1000, suggestedMax: 1200, grid: { drawOnChartArea: false }, title: { display: true, text: 'Vessels, net ($M)', color: '#83d6bc' } },
                    yAge: { type: 'linear', position: 'right', suggestedMin: 9, suggestedMax: 11, grid: { drawOnChartArea: false }, title: { display: true, text: 'Age (years)', color: '#f3bb76' } }
                }
            })
        });

        const dailyCoverage = periods.map(period => {
            const vesselOpexPerAvailableDay = period.vesselOpex * 1e6 / period.availableDays;
            const gnaPerAvailableDay = period.gna * 1e6 / period.availableDays;
            return {
                ...period,
                vesselOpexPerAvailableDay,
                gnaPerAvailableDay
            };
        });
        createChart(getChartContext('sbDailyResults'), {
            type: 'bar',
            data: {
                labels: dailyCoverage.map(period => period.quarter),
                datasets: [
                    { label: 'TCE rate', data: dailyCoverage.map(period => period.tce), backgroundColor: '#60a6d8', stack: 'tce', maxBarThickness: 34 },
                    { label: 'Vessel opex', data: dailyCoverage.map(period => period.vesselOpexPerAvailableDay), backgroundColor: '#f3bb76', stack: 'costs', maxBarThickness: 34 },
                    { label: 'G&A expense', data: dailyCoverage.map(period => period.gnaPerAvailableDay), backgroundColor: '#83d6bc', stack: 'costs', maxBarThickness: 34 }
                ]
            },
            options: withDarkChartDefaults({
                interaction: { mode: 'index', intersect: false },
                plugins: { legend: { display: true }, tooltip: { callbacks: {
                    label: context => `${context.dataset.label}: $${Math.round(context.parsed.y).toLocaleString()}/available day`,
                    footer: items => {
                        const period = dailyCoverage[items[0].dataIndex];
                        return `Vessel opex + G&A: $${Math.round(period.vesselOpexPerAvailableDay + period.gnaPerAvailableDay).toLocaleString()}/available day`;
                    }
                } } },
                scales: {
                    x: { stacked: true },
                    y: { stacked: true, min: 0, title: { display: true, text: 'USD per available day' }, ticks: { callback: value => `$${(value / 1000).toFixed(0)}k` } }
                }
            })
        });

        const vesselValues = new Map(fleetPeriods.map(period => [period.quarter, period.vesselsNet]));
        if (financialPeriods.some(period => !vesselValues.has(period.quarter))) throw new Error('Missing Safe Bulkers vessel balances');
        const shortQuarter = period => period.quarter.replace(/20(\d{2})$/, '’$1');
        const assetParts = [
            { label: 'Cash, deposits & restricted cash', value: period => period.cashDepositsRestricted, color: '#60a6d8' },
            { label: 'Vessels, net', value: period => vesselValues.get(period.quarter), color: '#83d6bc' },
            { label: 'Vessel advances', value: period => period.vesselAdvances, color: '#f3bb76' },
            { label: 'Other assets', value: period => period.totalAssets - period.cashDepositsRestricted - vesselValues.get(period.quarter) - period.vesselAdvances, color: '#a994de' }
        ];
        const fundingParts = [
            { label: 'Debt', value: period => period.totalDebt, color: '#60a6d8' },
            { label: 'Other liabilities', value: period => period.totalAssets - period.totalDebt - period.shareholdersEquity, color: '#f3bb76' },
            { label: 'Shareholders’ equity', value: period => period.shareholdersEquity, color: '#83d6bc' }
        ];
        const financialNumber = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 3 });
        const formatFinancial = value => `${value < 0 ? '−' : ''}$${financialNumber.format(Math.abs(value))}M`;
        const renderMixPair = (breakdownId, mixId, parts) => {
            for (const percentage of [false, true]) {
                createChart(getChartContext(percentage ? mixId : breakdownId), {
                    type: 'bar',
                    data: { labels: financialPeriods.map(shortQuarter), datasets: parts.map(part => ({
                        label: part.label, backgroundColor: part.color, maxBarThickness: 70,
                        data: financialPeriods.map(period => percentage ? part.value(period) / period.totalAssets * 100 : part.value(period))
                    })) },
                    options: withDarkChartDefaults({
                        interaction: { mode: 'index', intersect: false },
                        plugins: { legend: { display: true }, tooltip: { callbacks: { label: context => {
                            const amount = parts[context.datasetIndex].value(financialPeriods[context.dataIndex]);
                            return `${context.dataset.label}: ${percentage ? `${context.parsed.y.toFixed(1)}% (${formatFinancial(amount)})` : formatFinancial(amount)}`;
                        } } } },
                        scales: { x: { stacked: true }, y: { stacked: true, min: 0, max: percentage ? 100 : undefined, title: { display: true, text: percentage ? 'Share of total (%)' : 'USD millions' }, ticks: { callback: value => percentage ? `${value}%` : `$${value}M` } } }
                    })
                });
            }
        };
        renderMixPair('sbAssetsBreakdown', 'sbAssetsMix', assetParts);
        renderMixPair('sbFundingBreakdown', 'sbFundingMix', fundingParts);

        const cashPeriods = financialPeriods.filter(period => period.operatingCashFlow != null);
        const cashParts = [
            { label: 'Operating', key: 'operatingCashFlow', color: '#83d6bc' },
            { label: 'Investing', key: 'investingCashFlow', color: '#60a6d8' },
            { label: 'Financing', key: 'financingCashFlow', color: '#f3bb76' }
        ];
        for (const percentage of [false, true]) {
            createChart(getChartContext(percentage ? 'sbCashFlowMix' : 'sbCashFlows'), {
                type: 'bar',
                data: { labels: cashPeriods.map(shortQuarter), datasets: cashParts.map(part => ({
                    label: part.label, backgroundColor: part.color, maxBarThickness: 70,
                    data: cashPeriods.map(period => percentage
                        ? Math.abs(period[part.key]) / cashParts.reduce((sum, item) => sum + Math.abs(period[item.key]), 0) * 100
                        : period[part.key])
                })) },
                options: withDarkChartDefaults({
                    interaction: { mode: 'index', intersect: false },
                    plugins: { legend: { display: true }, tooltip: { callbacks: { label: context => {
                        const amount = cashPeriods[context.dataIndex][cashParts[context.datasetIndex].key];
                        return `${context.dataset.label}: ${percentage ? `${context.parsed.y.toFixed(1)}% (${formatFinancial(amount)})` : formatFinancial(amount)}`;
                    } } } },
                    scales: { x: { stacked: true }, y: { stacked: true, max: percentage ? 100 : undefined, title: { display: true, text: percentage ? 'Share of absolute flows (%)' : 'USD millions' }, ticks: { callback: value => percentage ? `${value}%` : `$${value}M` } } }
                })
            });
        }
    } catch (error) {
        console.warn('Could not load Safe Bulkers overview', error);
        errorMessage.classList.remove('is-hidden');
    }
}

function getCoreWeaveData() {
    if (!coreweaveDataPromise) coreweaveDataPromise = loadJson('./data/coreweave.json').catch(error => {
        coreweaveDataPromise = null;
        throw error;
    });
    return coreweaveDataPromise;
}

function getFiservData() {
    if (!fiservDataPromise) fiservDataPromise = loadJson('./data/fiserv.json').catch(error => {
        fiservDataPromise = null;
        throw error;
    });
    return fiservDataPromise;
}

async function loadFiservDashboard() {
    const status = document.querySelector('[data-fiserv-status]');
    try {
        const { periods } = await getFiservData();
        if (selectedCompany !== 'Fiserv' || activeView === 'home') return;
        const labels = periods.map(period => period.quarter);
        activeRenderChartId = null;
        clearChart('fiservRevenueIncome');
        createChart(getChartContext('fiservRevenueIncome'), {
            type: 'bar',
            data: { labels, datasets: [
                { label: 'Revenue', data: periods.map(period => period.revenue), backgroundColor: 'hsla(220, 85%, 45%, 0.7)' },
                { label: 'Net Income', data: periods.map(period => period.netIncome), backgroundColor: periods.map(period => period.netIncome < 0 ? 'rgba(255, 107, 107, 0.75)' : 'hsla(120, 65%, 40%, 0.7)') }
            ] },
            options: withDarkChartDefaults({
                plugins: { legend: { display: true } },
                scales: { y: { title: { display: true, text: 'USD millions' } } }
            })
        });

        clearChart('fiservDilutedShares');
        createChart(getChartContext('fiservDilutedShares'), {
            type: 'bar',
            data: { labels, datasets: [
                { label: 'Diluted Shares', data: periods.map(period => period.dilutedShares), backgroundColor: 'hsla(220, 85%, 45%, 0.7)', yAxisID: 'yShares' },
                { label: 'Revenue per Share', type: 'line', data: periods.map(period => period.revenue / period.dilutedShares), borderColor: '#00C805', backgroundColor: '#00C805', fill: false, tension: 0.3, yAxisID: 'yPerShare' },
                { label: 'Net Income per Share', type: 'line', data: periods.map(period => period.netIncome / period.dilutedShares), borderColor: 'rgba(255, 159, 64, 0.9)', backgroundColor: 'rgba(255, 159, 64, 0.9)', fill: false, tension: 0.3, yAxisID: 'yPerShare' }
            ] },
            options: withDarkChartDefaults({
                plugins: { legend: { display: true } },
                scales: {
                    yShares: { type: 'linear', position: 'left', title: { display: true, text: 'Diluted Shares (M)' }, min: 0 },
                    yPerShare: { type: 'linear', position: 'right', title: { display: true, text: 'Per Share ($)' }, grid: { drawOnChartArea: false } }
                }
            })
        });

        const revenueLines = [
            { key: 'processingServicesRevenue', label: 'Processing and services', color: 'hsla(220, 85%, 45%, 0.7)' },
            { key: 'productRevenue', label: 'Product', color: 'hsla(120, 65%, 40%, 0.7)' }
        ];
        clearChart('fiservRevenueMix');
        createChart(getChartContext('fiservRevenueMix'), {
            type: 'bar',
            data: { labels, datasets: revenueLines.map(line => ({
                label: line.label,
                data: periods.map(period => period[line.key]),
                backgroundColor: line.color
            })) },
            options: withDarkChartDefaults({
                plugins: { legend: { display: true } },
                scales: {
                    x: { stacked: true },
                    y: { stacked: true, min: 0, title: { display: true, text: 'Revenue ($M)' } }
                }
            })
        });

        clearChart('fiservRevenueMixPercentage');
        createChart(getChartContext('fiservRevenueMixPercentage'), {
            type: 'bar',
            data: { labels, datasets: revenueLines.map(line => ({
                label: line.label,
                data: periods.map(period => period[line.key] / period.revenue * 100),
                backgroundColor: line.color
            })) },
            options: withDarkChartDefaults({
                plugins: {
                    legend: { display: true },
                    tooltip: { callbacks: { label: context => `${context.dataset.label}: ${context.parsed.y.toFixed(1)}%` } }
                },
                scales: {
                    x: { stacked: true },
                    y: { stacked: true, min: 0, max: 100, title: { display: true, text: 'Revenue Mix (%)' }, ticks: { callback: value => `${value}%` } }
                }
            })
        });
        status.textContent = '';
        document.getElementById('dashboardError')?.remove();
    } catch (error) {
        status.textContent = `Fiserv earnings could not load: ${error.message}`;
    }
}

function getCoreWeaveCashDebtData() {
    if (!coreweaveCashDebtPromise) coreweaveCashDebtPromise = loadJson('./data/coreweave_cash_debt.json').catch(error => {
        coreweaveCashDebtPromise = null;
        throw error;
    });
    return coreweaveCashDebtPromise;
}

function coreweaveValue(period, label) {
    return period.groups['Income statement'].find(metric => metric.label === label)?.value;
}

function renderCoreWeaveGrowthChart(chartId, quarters, comparison, referencePeriods = []) {
    const byPeriod = new Map([...referencePeriods, ...quarters].map(period => [period.period, period]));
    const priorPeriod = period => {
        const [, quarter, year] = period.period.match(/^Q([1-4]) (\d{4})$/);
        return comparison === 'yoy'
            ? byPeriod.get(`Q${quarter} ${Number(year) - 1}`)
            : byPeriod.get(quarter === '1' ? `Q4 ${Number(year) - 1}` : `Q${Number(quarter) - 1} ${year}`);
    };
    const rows = comparison === 'yoy' ? quarters.filter(priorPeriod) : quarters;
    const series = [
        { label: 'Revenue Growth', field: 'Revenue', color: '#2563EB' },
        { label: 'Cost Growth', field: 'Operating Expenses', color: '#16A34A' }
    ];
    clearChart(chartId);
    createChart(getChartContext(chartId), {
        type: 'line',
        data: {
            labels: rows.map(period => period.period),
            datasets: series.map(({ label, field, color }) => ({
                label,
                data: rows.map(period => {
                    const previous = priorPeriod(period);
                    if (!previous) return null;
                    const previousValue = coreweaveValue(previous, field);
                    return previousValue ? (coreweaveValue(period, field) / previousValue - 1) * 100 : null;
                }),
                borderColor: color,
                backgroundColor: color,
                borderWidth: 2,
                pointRadius: 4,
                tension: 0.2,
                spanGaps: false
            }))
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true },
                tooltip: { callbacks: { label: context => `${context.dataset.label}: ${context.parsed.y.toFixed(1)}%` } }
            },
            scales: {
                y: { title: { display: true, text: 'Growth (%)' }, ticks: { callback: value => `${value}%` } }
            }
        })
    });
}

function renderCoreWeaveCashDebtCharts(rows, incomeQuarters) {
    const labels = rows.map(row => row.quarter);
    const formatMillions = value => `${value < 0 ? '-' : ''}$${Math.abs(value).toLocaleString('en-US', { maximumFractionDigits: 1 })}M`;
    const dollarTooltip = { callbacks: { label: context => `${context.dataset.label}: ${formatMillions(context.parsed.y)}` } };
    const millionAxis = { title: { display: true, text: 'USD millions' } };

    clearChart('coreweaveFundingGap');
    createChart(getChartContext('coreweaveFundingGap'), {
        type: 'bar',
        data: { labels, datasets: [
            { label: 'Operating cash flow', data: rows.map(row => row.operatingCashFlow), backgroundColor: '#16A34A' },
            { label: 'PP&E cash purchases', data: rows.map(row => -row.ppePurchases), backgroundColor: '#F97316' },
            { label: 'OCF less PP&E', type: 'line', data: rows.map(row => row.operatingCashFlow - row.ppePurchases), borderColor: '#8B5CF6', backgroundColor: '#8B5CF6', borderWidth: 2, pointRadius: 3, tension: 0.2 }
        ] },
        options: withDarkChartDefaults({ plugins: { legend: { display: true }, tooltip: dollarTooltip }, scales: { y: millionAxis } })
    });

    clearChart('coreweaveDebtFunding');
    createChart(getChartContext('coreweaveDebtFunding'), {
        type: 'bar',
        data: { labels, datasets: [
            { label: 'Debt proceeds', data: rows.map(row => row.debtProceeds), backgroundColor: '#2563EB' },
            { label: 'Debt repayments', data: rows.map(row => -row.debtRepayments), backgroundColor: '#EF4444' },
            { label: 'Net debt proceeds', type: 'line', data: rows.map(row => row.debtProceeds - row.debtRepayments), borderColor: '#16A34A', backgroundColor: '#16A34A', borderWidth: 2, pointRadius: 3, tension: 0.2 }
        ] },
        options: withDarkChartDefaults({ plugins: { legend: { display: true }, tooltip: dollarTooltip }, scales: { y: millionAxis } })
    });

    clearChart('coreweaveDebtBalance');
    createChart(getChartContext('coreweaveDebtBalance'), {
        type: 'bar',
        data: { labels, datasets: [
            { label: 'Debt carrying amount', data: rows.map(row => row.debtBalance), backgroundColor: '#2563EB' },
            { label: 'Cash and equivalents', data: rows.map(row => row.cash), backgroundColor: '#16A34A' }
        ] },
        options: withDarkChartDefaults({ plugins: { legend: { display: true }, tooltip: dollarTooltip }, scales: { y: millionAxis } })
    });

    const splitRows = rows.filter(row => Number.isFinite(row.recourseDebt) && Number.isFinite(row.nonRecourseDebt));
    clearChart('coreweaveDebtRecourse');
    createChart(getChartContext('coreweaveDebtRecourse'), {
        type: 'bar',
        data: { labels: splitRows.map(row => row.quarter), datasets: [
            { label: 'Recourse debt', data: splitRows.map(row => row.recourseDebt), backgroundColor: '#2563EB' },
            { label: 'Non-recourse debt', data: splitRows.map(row => row.nonRecourseDebt), backgroundColor: '#F97316' }
        ] },
        options: withDarkChartDefaults({
            plugins: { legend: { display: true }, tooltip: dollarTooltip },
            scales: { x: { stacked: true }, y: { ...millionAxis, stacked: true } }
        })
    });

    const revenueByQuarter = new Map(incomeQuarters.map(period => [period.period, coreweaveValue(period, 'Revenue')]));
    clearChart('coreweaveInterest');
    createChart(getChartContext('coreweaveInterest'), {
        type: 'bar',
        data: { labels, datasets: [
            { label: 'Interest expense', data: rows.map(row => row.interestExpense), backgroundColor: '#F97316', yAxisID: 'y' },
            { label: 'Interest / revenue', type: 'line', data: rows.map(row => row.interestExpense / revenueByQuarter.get(row.quarter) * 100), borderColor: '#8B5CF6', backgroundColor: '#8B5CF6', borderWidth: 2, pointRadius: 3, tension: 0.2, yAxisID: 'yPercent' }
        ] },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true },
                tooltip: { callbacks: { label: context => context.dataset.yAxisID === 'yPercent'
                    ? `${context.dataset.label}: ${context.parsed.y.toFixed(1)}%`
                    : `${context.dataset.label}: ${formatMillions(context.parsed.y)}` } }
            },
            scales: {
                y: { ...millionAxis, position: 'left' },
                yPercent: { type: 'linear', position: 'right', min: 0, title: { display: true, text: '% of revenue' }, grid: { drawOnChartArea: false }, ticks: { callback: value => `${value}%` } }
            }
        })
    });
}

async function loadCoreWeaveDashboard() {
    const status = document.querySelector('[data-coreweave-status]');
    try {
        const { periods, comparisonPeriods = [] } = await getCoreWeaveData();
        if (selectedCompany !== 'Other' || !document.querySelector('[data-other-company="CoreWeave"]').open) return;
        const quarters = periods.filter(period => period.kind === 'quarter');
        const labels = quarters.map(period => period.period);
        activeRenderChartId = null;
        clearChart('coreweaveRevenueIncome');
        createChart(getChartContext('coreweaveRevenueIncome'), {
            type: 'bar',
            data: {
                labels,
                datasets: [
                    { label: 'Revenue', data: quarters.map(period => coreweaveValue(period, 'Revenue')), backgroundColor: 'hsla(220, 85%, 45%, 0.7)', borderColor: 'hsl(220, 85%, 45%)' },
                    { label: 'Net Income', data: quarters.map(period => coreweaveValue(period, 'Net Loss')), backgroundColor: 'rgba(255, 107, 107, 0.75)', borderColor: '#FF6B6B' }
                ]
            },
            options: withDarkChartDefaults({
                plugins: { legend: { display: true } },
                scales: { y: { title: { display: true, text: 'USD millions' } } }
            })
        });

        clearChart('coreweaveDilutedShares');
        createChart(getChartContext('coreweaveDilutedShares'), {
            type: 'bar',
            data: {
                labels,
                datasets: [
                    { label: 'Diluted Shares', data: quarters.map(period => coreweaveValue(period, 'Shares Diluted')), borderColor: 'hsl(220, 85%, 45%)', backgroundColor: 'hsla(220, 85%, 45%, 0.7)', yAxisID: 'yShares' },
                    { label: 'Revenue per Share', type: 'line', data: quarters.map(period => coreweaveValue(period, 'Revenue') / coreweaveValue(period, 'Shares Diluted')), borderColor: '#00C805', backgroundColor: 'rgba(0, 200, 5, 0.1)', fill: false, tension: 0.3, yAxisID: 'yPerShare' },
                    { label: 'Earnings per Share', type: 'line', data: quarters.map(period => coreweaveValue(period, 'Net Loss') / coreweaveValue(period, 'Shares Diluted')), borderColor: 'rgba(255, 159, 64, 0.9)', backgroundColor: 'rgba(255, 159, 64, 0.1)', fill: false, tension: 0.3, yAxisID: 'yPerShare' }
                ]
            },
            options: withDarkChartDefaults({
                plugins: { legend: { display: true } },
                scales: {
                    yShares: { type: 'linear', position: 'left', title: { display: true, text: 'Diluted Shares (M)' }, min: 0 },
                    yPerShare: { type: 'linear', position: 'right', title: { display: true, text: 'Per Share ($)' }, grid: { drawOnChartArea: false } }
                }
            })
        });

        const costCategories = [
            { label: 'Cost of Revenue', color: '#2563EB' },
            { label: 'Tech & infra', color: '#16A34A' },
            { label: 'SG&A', color: '#F97316' }
        ];
        clearChart('coreweaveCostMix');
        createChart(getChartContext('coreweaveCostMix'), {
            type: 'bar',
            data: {
                labels,
                datasets: costCategories.map(category => ({
                    label: category.label,
                    data: quarters.map(period => {
                        const total = coreweaveValue(period, 'Operating Expenses');
                        return total ? coreweaveValue(period, category.label) / total * 100 : null;
                    }),
                    backgroundColor: category.color,
                    borderColor: category.color
                }))
            },
            options: withDarkChartDefaults({
                plugins: {
                    legend: { display: true },
                    tooltip: { callbacks: { label: context => `${context.dataset.label}: ${context.parsed.y.toFixed(1)}%` } }
                },
                scales: {
                    x: { stacked: true },
                    y: { stacked: true, min: 0, max: 100, title: { display: true, text: 'Operating Expense Mix (%)' }, ticks: { callback: value => `${value}%` } }
                }
            })
        });
        renderCoreWeaveGrowthChart('coreweaveGrowthQoq', quarters, 'qoq');
        renderCoreWeaveGrowthChart('coreweaveGrowthYoy', quarters, 'yoy', comparisonPeriods);
        const cashDebtData = await getCoreWeaveCashDebtData();
        if (selectedCompany !== 'Other' || !document.querySelector('[data-other-company="CoreWeave"]').open) return;
        renderCoreWeaveCashDebtCharts(cashDebtData.periods, quarters);
        status.textContent = '';
    } catch (error) {
        status.textContent = `CoreWeave earnings could not load: ${error.message}`;
    }
}

function getC3AiData() {
    if (!c3aiDataPromise) c3aiDataPromise = loadJson('./data/c3ai_statements.json').catch(error => {
        c3aiDataPromise = null;
        throw error;
    });
    return c3aiDataPromise;
}

function getC3AiQ4PerShare() {
    if (!c3aiQ4PerSharePromise) c3aiQ4PerSharePromise = loadJson('./data/c3ai_q4_per_share.json').catch(error => {
        c3aiQ4PerSharePromise = null;
        throw error;
    });
    return c3aiQ4PerSharePromise;
}

function c3AiValue(rows, ...keys) {
    for (const key of keys) {
        const row = rows.find(item => item.key === key);
        if (row) return row.value;
    }
    return null;
}

function c3AiRevenuePart(period, part) {
    const row = period.incomeStatement.find(item =>
        item.key.startsWith('us-gaap_RevenueFromContractWithCustomerExcludingAssessedTax__') &&
        item.dimension?.toLowerCase().includes(part)
    ) || period.incomeStatement.find(item =>
        item.label.toLowerCase() === part && item.section === 'Revenue'
    );
    return row?.value ?? null;
}

function renderC3AiCharts(periods, q4PerShare) {
    const labels = periods.map(period => `Q${period.fiscalQuarter} ${String(period.fiscalYear).slice(-2)}`);
    const millions = value => value == null ? null : value / 1000;
    const income = (period, ...keys) => c3AiValue(period.incomeStatement, ...keys);
    const cashFlow = (period, ...keys) => c3AiValue(period.cashFlow, ...keys);
    const balance = (period, ...keys) => c3AiValue(period.balanceSheet, ...keys);
    const chart = (id, config) => {
        clearChart(id);
        createChart(getChartContext(id), config);
    };
    const amountAxis = { title: { display: true, text: 'USD millions' } };
    const percentAxis = { min: 0, max: 100, stacked: true, title: { display: true, text: 'Share (%)' }, ticks: { callback: value => `${value}%` } };
    const percentTooltip = { callbacks: { label: context => `${context.dataset.label}: ${context.parsed.y.toFixed(1)}%` } };

    const q4ByPeriod = new Map(q4PerShare.periods.map(period => [period.period, period]));
    const perSharePeriods = periods.filter(period => period.period !== 'FY2021 Q3');
    const shareMillions = period => {
        const q4 = q4ByPeriod.get(period.period);
        if (q4) return q4.dilutedSharesMillions;
        const rows = period.incomeStatement;
        const shareRow = rows.find(row => row.key === 'us-gaap_WeightedAverageNumberOfDilutedSharesOutstanding' ||
            row.key === 'weighted_average_shares_used_in_computing_net_loss_per_share_attributable_to_class_a_and_class_b_common_stockholders_basic_and_diluted');
        if (!shareRow) return null;
        const toMillions = row => row.unit === 'shares' ? row.value / 1e6 : row.value / 1000;
        const classB = period.fiscalYear === 2022 && period.fiscalQuarter < 4
            ? rows.find(row => row.key === 'us-gaap_WeightedAverageNumberOfDilutedSharesOutstanding__3')
            : null;
        return toMillions(shareRow) + (classB ? toMillions(classB) : 0);
    };
    const perShareShares = perSharePeriods.map(shareMillions);
    chart('c3aiPerShare', {
        type: 'bar', data: { labels: perSharePeriods.map(period => `Q${period.fiscalQuarter} ${String(period.fiscalYear).slice(-2)}`), datasets: [
            { label: 'Diluted shares (M)', data: perShareShares, backgroundColor: chartColors[1], yAxisID: 'yShares' },
            { label: 'Revenue per share', type: 'line', data: perSharePeriods.map((period, index) => {
                const revenue = income(period, 'us-gaap_RevenueFromContractWithCustomerExcludingAssessedTax', 'total_revenue');
                return revenue != null && perShareShares[index] ? revenue / 1000 / perShareShares[index] : null;
            }), borderColor: chartColors[0], backgroundColor: chartColors[0], borderWidth: 2, pointRadius: 3, tension: 0.2, yAxisID: 'yPerShare' },
            { label: 'GAAP EPS', type: 'line', data: perSharePeriods.map(period => q4ByPeriod.get(period.period)?.eps ??
                income(period, 'us-gaap_EarningsPerShareDiluted', 'net_loss_per_share_attributable_to_class_a_and_class_b_common_stockholders_basic_and_diluted')),
            borderColor: chartColors[3], backgroundColor: chartColors[3], borderWidth: 2, pointRadius: 3, tension: 0.2, yAxisID: 'yPerShare' }
        ] }, options: withDarkChartDefaults({
            plugins: { legend: { display: true } },
            scales: {
                yShares: { type: 'linear', position: 'left', min: 0, title: { display: true, text: 'Diluted shares (M)' } },
                yPerShare: { type: 'linear', position: 'right', title: { display: true, text: 'Per share ($)' }, grid: { drawOnChartArea: false } }
            }
        })
    });

    const quarterlyProceeds = matches => periods.map((period, index) => {
        const reported = period.cashFlowReported.find(row => matches(row.label));
        if (!reported) return 0;
        if (period.fiscalQuarter === 1) return reported.value;
        const previous = periods[index - 1];
        if (!previous || previous.fiscalYear !== period.fiscalYear || previous.fiscalQuarter !== period.fiscalQuarter - 1) {
            return period.cashFlow.find(row => matches(row.label))?.value ?? null;
        }
        return reported.value - (previous.cashFlowReported.find(row => matches(row.label))?.value ?? 0);
    });
    chart('c3aiClassAProceeds', {
        type: 'bar', data: { labels: labels.slice(-4), datasets: [
            { label: 'Option exercises', data: quarterlyProceeds(label => label === 'Proceeds from exercise of Class A common stock options').slice(-4).map(millions), backgroundColor: chartColors[1] },
            { label: 'Employee stock purchases', data: quarterlyProceeds(label => label === 'Proceeds from issuance of Class A common stock under employee stock purchase plan').slice(-4).map(millions), backgroundColor: chartColors[0] }
        ] }, options: withDarkChartDefaults({ plugins: { legend: { display: true } }, scales: { x: { stacked: true }, y: { ...amountAxis, stacked: true, min: 0 } } })
    });

    chart('c3aiRevenueLoss', {
        type: 'bar', data: { labels, datasets: [
            { label: 'Revenue', data: periods.map(period => millions(income(period, 'us-gaap_RevenueFromContractWithCustomerExcludingAssessedTax', 'total_revenue'))), backgroundColor: chartColors[1] },
            { label: 'Net loss', data: periods.map(period => millions(income(period, 'us-gaap_NetIncomeLoss', 'net_loss'))), backgroundColor: chartColors[3] }
        ] }, options: withDarkChartDefaults({ plugins: { legend: { display: true } }, scales: { y: amountAxis } })
    });

    const revenueParts = [
        { label: 'Subscription', part: 'subscription', color: chartColors[0] },
        { label: 'Professional services', part: 'professional services', color: chartColors[1] }
    ];
    for (const percentage of [false, true]) {
        chart(percentage ? 'c3aiRevenueMixPercent' : 'c3aiRevenueMix', {
            type: 'bar', data: { labels, datasets: revenueParts.map(part => ({
                label: part.label, backgroundColor: part.color,
                data: periods.map(period => {
                    const value = c3AiRevenuePart(period, part.part);
                    const total = income(period, 'us-gaap_RevenueFromContractWithCustomerExcludingAssessedTax', 'total_revenue');
                    return value == null ? null : percentage ? value / total * 100 : millions(value);
                })
            })) }, options: withDarkChartDefaults({
                plugins: { legend: { display: true }, ...(percentage ? { tooltip: percentTooltip } : {}) },
                scales: { x: { stacked: true }, y: percentage ? percentAxis : { ...amountAxis, stacked: true, min: 0 } }
            })
        });
    }

    chart('c3aiGrossMargin', {
        type: 'line', data: { labels, datasets: [{
            label: 'GAAP gross margin',
            data: periods.map(period => {
                const revenue = income(period, 'us-gaap_RevenueFromContractWithCustomerExcludingAssessedTax', 'total_revenue');
                const grossProfit = income(period, 'us-gaap_GrossProfit', 'gross_profit');
                return revenue && grossProfit != null ? grossProfit / revenue * 100 : null;
            }),
            borderColor: chartColors[1], backgroundColor: chartColors[1], borderWidth: 2,
            pointRadius: 3, pointHoverRadius: 5, tension: 0.2
        }] }, options: withDarkChartDefaults({
            plugins: { legend: { display: false }, tooltip: percentTooltip },
            scales: { y: { min: 0, max: 100, title: { display: true, text: 'Gross margin (%)' }, ticks: { callback: value => `${value}%` } } }
        })
    });
    chart('c3aiOperatingMargin', {
        type: 'line', data: { labels, datasets: [{
            label: 'GAAP operating margin',
            data: periods.map(period => {
                const revenue = income(period, 'us-gaap_RevenueFromContractWithCustomerExcludingAssessedTax', 'total_revenue');
                const operatingIncome = income(period, 'us-gaap_OperatingIncomeLoss', 'loss_from_operations');
                return revenue && operatingIncome != null ? operatingIncome / revenue * 100 : null;
            }),
            borderColor: chartColors[3], backgroundColor: chartColors[3], borderWidth: 2,
            pointRadius: 3, pointHoverRadius: 5, tension: 0.2
        }] }, options: withDarkChartDefaults({
            plugins: { legend: { display: false }, tooltip: percentTooltip },
            scales: { y: { suggestedMax: 0, title: { display: true, text: 'Operating margin (%)' }, ticks: { callback: value => `${value}%` } } }
        })
    });

    const costParts = [
        { label: 'Cost of revenue', keys: ['us-gaap_CostOfRevenue', 'total_cost_of_revenue'], color: chartColors[1] },
        { label: 'Sales & marketing', keys: ['us-gaap_SellingAndMarketingExpense', 'sales_and_marketing'], color: chartColors[0] },
        { label: 'R&D', keys: ['us-gaap_ResearchAndDevelopmentExpense', 'research_and_development'], color: chartColors[2] },
        { label: 'G&A', keys: ['us-gaap_GeneralAndAdministrativeExpense', 'general_and_administrative'], color: chartColors[4] },
        { label: 'Restructuring', keys: ['us-gaap_RestructuringCharges', 'restructuring'], color: chartColors[6] }
    ];
    chart('c3aiOperatingCosts', {
        type: 'bar', data: { labels, datasets: costParts.map(part => ({
            label: part.label, backgroundColor: part.color,
            data: periods.map(period => millions(income(period, ...part.keys) ?? 0))
        })) }, options: withDarkChartDefaults({ plugins: { legend: { display: true } }, scales: { x: { stacked: true }, y: { ...amountAxis, stacked: true, min: 0 } } })
    });
    chart('c3aiCostMix', {
        type: 'bar', data: { labels, datasets: costParts.map(part => ({
            label: part.label, backgroundColor: part.color,
            data: periods.map(period => {
                const values = costParts.map(item => income(period, ...item.keys) ?? 0);
                const total = values.reduce((sum, value) => sum + value, 0);
                return total ? (income(period, ...part.keys) ?? 0) / total * 100 : null;
            })
        })) }, options: withDarkChartDefaults({ plugins: { legend: { display: true }, tooltip: percentTooltip }, scales: { x: { stacked: true }, y: percentAxis } })
    });

    const ocf = period => cashFlow(period, 'us-gaap_NetCashProvidedByUsedInOperatingActivities');
    const ppe = period => cashFlow(period, 'us-gaap_PaymentsToAcquirePropertyPlantAndEquipment', 'purchases_of_property_and_equipment');
    chart('c3aiCashFlow', {
        type: 'bar', data: { labels, datasets: [
            { label: 'Operating cash flow', data: periods.map(period => millions(ocf(period))), backgroundColor: chartColors[0] },
            { label: 'PP&E purchases', data: periods.map(period => millions(ppe(period))), backgroundColor: chartColors[3] },
            { label: 'OCF less PP&E', type: 'line', data: periods.map(period => ocf(period) == null || ppe(period) == null ? null : millions(ocf(period) + ppe(period))), borderColor: chartColors[2], backgroundColor: chartColors[2], borderWidth: 2, pointRadius: 3, tension: 0.2 }
        ] }, options: withDarkChartDefaults({ plugins: { legend: { display: true } }, scales: { y: amountAxis } })
    });

    chart('c3aiDeferredRevenue', {
        type: 'bar', data: { labels, datasets: [
            { label: 'Current', data: periods.map(period => millions(balance(period, 'us-gaap_ContractWithCustomerLiabilityCurrent', 'deferred_revenue_current'))), backgroundColor: chartColors[1] },
            { label: 'Non-current', data: periods.map(period => millions(balance(period, 'us-gaap_ContractWithCustomerLiabilityNoncurrent', 'deferred_revenue_non_current'))), backgroundColor: chartColors[0] }
        ] }, options: withDarkChartDefaults({ plugins: { legend: { display: true } }, scales: { x: { stacked: true }, y: { ...amountAxis, stacked: true } } })
    });

    chart('c3aiStockComp', {
        type: 'bar', data: { labels, datasets: [
            { label: 'Stock-based compensation ($M)', data: periods.map(period => millions(cashFlow(period, 'us-gaap_ShareBasedCompensation', 'stock_based_compensation_expense'))), backgroundColor: chartColors[2], yAxisID: 'y' },
            { label: 'Share of revenue (%)', type: 'line', data: periods.map(period => {
                const value = cashFlow(period, 'us-gaap_ShareBasedCompensation', 'stock_based_compensation_expense');
                const revenue = income(period, 'us-gaap_RevenueFromContractWithCustomerExcludingAssessedTax', 'total_revenue');
                return value == null || !revenue ? null : value / revenue * 100;
            }), borderColor: chartColors[0], backgroundColor: chartColors[0], borderWidth: 2, pointRadius: 3, tension: 0.2, yAxisID: 'yPercent' }
        ] }, options: withDarkChartDefaults({
            plugins: { legend: { display: true }, tooltip: { callbacks: { label: context => context.dataset.yAxisID === 'yPercent' ? `${context.dataset.label}: ${context.parsed.y.toFixed(1)}%` : `${context.dataset.label}: $${context.parsed.y.toFixed(1)}M` } } },
            scales: { y: amountAxis, yPercent: { type: 'linear', position: 'right', min: 0, title: { display: true, text: '% of revenue' }, grid: { drawOnChartArea: false }, ticks: { callback: value => `${value}%` } } }
        })
    });
}

async function loadC3AiDashboard() {
    const status = document.querySelector('[data-c3ai-status]');
    try {
        const [data, q4PerShare] = await Promise.all([getC3AiData(), getC3AiQ4PerShare()]);
        if (selectedCompany !== 'Other' || !document.querySelector('[data-other-company="C3 AI"]').open) return;
        renderC3AiCharts(data.periods, q4PerShare);
        status.textContent = '';
    } catch (error) {
        status.textContent = `C3 AI statements could not load: ${error.message}`;
    }
}

function getMetaData() {
    if (!metaDataPromise) metaDataPromise = loadJson('./data/meta.json').catch(error => {
        metaDataPromise = null;
        throw error;
    });
    return metaDataPromise;
}

function renderMetaChart(id, config) {
    clearChart(id);
    createChart(getChartContext(id), config);
}

function metaChartOptions(scales) {
    return withDarkChartDefaults({
        plugins: { legend: { display: true } },
        scales: {
            x: { ticks: { maxTicksLimit: 9, maxRotation: 0 } },
            ...scales
        }
    });
}

function renderMetaRevenueStack(id, rows, categories, percentage) {
    renderMetaChart(id, {
        type: 'bar',
        data: {
            labels: rows.map(row => row.Quarter),
            datasets: categories.map(({ field, label, color }) => ({
                label,
                data: rows.map(row => percentage ? row[field] / row.Revenue * 100 : row[field]),
                backgroundColor: color,
                maxBarThickness: 24
            }))
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true },
                tooltip: { callbacks: { label: context => `${context.dataset.label}: ${percentage ? `${context.parsed.y.toFixed(1)}%` : `$${context.parsed.y.toLocaleString('en-US')}M`}` } }
            },
            scales: {
                x: { stacked: true, ticks: { maxTicksLimit: 9, maxRotation: 0 } },
                y: { stacked: true, min: 0, max: percentage ? 100 : undefined, title: { display: true, text: percentage ? 'Revenue mix (%)' : 'USD millions' }, ticks: percentage ? { callback: value => `${value}%` } : {} }
            }
        })
    });
}

function renderMetaFinancials(rows) {
    const labels = rows.map(row => row.Quarter);
    const revenueCategories = [
        { field: 'AdvertisingRevenue', label: 'Advertising', color: chartColors[1] },
        { field: 'OtherRevenue', label: 'Other Family of Apps', color: chartColors[0] },
        { field: 'RealityLabsRevenue', label: 'Reality Labs', color: chartColors[2] }
    ];
    const geographyCategories = [
        { field: 'USCanadaRevenue', label: 'US & Canada', color: chartColors[1] },
        { field: 'EuropeRevenue', label: 'Europe', color: chartColors[0] },
        { field: 'AsiaPacificRevenue', label: 'Asia-Pacific', color: chartColors[2] },
        { field: 'RestOfWorldRevenue', label: 'Rest of world', color: chartColors[4] }
    ];
    renderMetaRevenueStack('metaRevenueBreakdown', rows, revenueCategories, false);
    renderMetaRevenueStack('metaRevenueMix', rows, revenueCategories, true);
    renderMetaRevenueStack('metaGeographyBreakdown', rows, geographyCategories, false);
    renderMetaRevenueStack('metaGeographyMix', rows, geographyCategories, true);
    renderMetaChart('metaRevenueIncome', {
        type: 'bar',
        data: { labels, datasets: [
            { label: 'Revenue ($M)', data: rows.map(row => row.Revenue), backgroundColor: chartColors[1] },
            { label: 'Net income ($M)', data: rows.map(row => row.NetIncome), backgroundColor: chartColors[0] }
        ] },
        options: metaChartOptions({ y: { title: { display: true, text: 'USD millions' } } })
    });

    renderMetaChart('metaRevenueSharesEps', {
        type: 'bar',
        data: { labels, datasets: [
            { label: 'Shares (M)', data: rows.map(row => row.Shares), backgroundColor: chartColors[1], yAxisID: 'yShares', order: 2 },
            { label: 'Revenue per share ($)', type: 'line', data: rows.map(row => Number((row.Revenue / row.Shares).toFixed(2))), borderColor: chartColors[0], backgroundColor: chartColors[0], borderWidth: 3, pointRadius: 3, tension: 0.2, yAxisID: 'yPerShare', order: 1 },
            { label: 'EPS ($)', type: 'line', data: rows.map(row => Number(row.EPS.toFixed(2))), borderColor: chartColors[2], backgroundColor: chartColors[2], borderWidth: 3, pointRadius: 3, tension: 0.2, yAxisID: 'yPerShare', order: 1 }
        ] },
        options: metaChartOptions({
            y: { display: false },
            yShares: { type: 'linear', position: 'left', title: { display: true, text: 'Shares (M)' } },
            yPerShare: { type: 'linear', position: 'right', title: { display: true, text: 'Per share ($)' }, grid: { drawOnChartArea: false } }
        })
    });

    renderMetaChart('metaResearchAmount', {
        type: 'bar',
        data: { labels, datasets: [
            { label: 'R&D expense ($M)', data: rows.map(row => row.ResearchAndDevelopment), backgroundColor: chartColors[1], maxBarThickness: 22 }
        ] },
        options: metaChartOptions({ y: { title: { display: true, text: 'USD millions' } } })
    });

    renderMetaChart('metaResearchPercentChange', {
        type: 'bar',
        data: { labels, datasets: [
            {
                label: 'Quarter over quarter R&D change (%)',
                data: rows.map((_, index) => metaPercentageChange(rows, 'ResearchAndDevelopment', index, 1)),
                backgroundColor: rows.map((row, index) => index > 0 && row.ResearchAndDevelopment < rows[index - 1].ResearchAndDevelopment ? chartColors[3] : chartColors[2]),
                maxBarThickness: 22
            }
        ] },
        options: withDarkChartDefaults({
            plugins: { legend: { display: true }, tooltip: { callbacks: { label: context => `${context.parsed.y.toFixed(1)}%` } } },
            scales: {
                x: { ticks: { maxTicksLimit: 9, maxRotation: 0 } },
                y: { title: { display: true, text: 'Change (%)' }, ticks: { callback: value => `${value}%` } }
            }
        })
    });

    renderMetaChart('metaResearchAmountChange', {
        type: 'bar',
        data: { labels, datasets: [
            {
                label: 'Quarter over quarter R&D change ($M)',
                data: rows.map((row, index) => index === 0 ? null : row.ResearchAndDevelopment - rows[index - 1].ResearchAndDevelopment),
                backgroundColor: rows.map((row, index) => index > 0 && row.ResearchAndDevelopment < rows[index - 1].ResearchAndDevelopment ? chartColors[3] : chartColors[2]),
                maxBarThickness: 22
            }
        ] },
        options: metaChartOptions({ y: { title: { display: true, text: 'USD millions' } } })
    });
}

function metaPercentageChange(rows, field, index, previousIndex) {
    const previous = rows[index - previousIndex]?.[field];
    const current = rows[index][field];
    if (!Number.isFinite(previous) || previous === 0 || !Number.isFinite(current)) return null;
    return (current / previous - 1) * 100;
}

function renderMetaGrowthChart(id, rows, field) {
    renderMetaChart(id, {
        type: 'bar',
        data: {
            labels: rows.map(row => row.Quarter),
            datasets: [
                {
                    label: 'Quarter over quarter',
                    data: rows.map((_, index) => metaPercentageChange(rows, field, index, 1)),
                    backgroundColor: chartColors[1],
                    maxBarThickness: 18
                },
                {
                    label: 'Year over year',
                    data: rows.map((_, index) => metaPercentageChange(rows, field, index, 4)),
                    backgroundColor: chartColors[0],
                    maxBarThickness: 18
                }
            ]
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true },
                tooltip: { callbacks: { label: context => `${context.dataset.label}: ${context.parsed.y.toFixed(1)}%` } }
            },
            scales: {
                x: { ticks: { maxTicksLimit: 9, maxRotation: 0 } },
                y: { title: { display: true, text: 'Change (%)' }, ticks: { callback: value => `${value}%` } }
            }
        })
    });
}

function renderMetaCash(rows) {
    const labels = rows.map(row => row.Quarter);
    renderMetaChart('metaCashHoldings', {
        type: 'bar',
        data: { labels, datasets: [
            { label: 'Cash and equivalents', data: rows.map(row => row.CashAndEquivalents), backgroundColor: chartColors[1], stack: 'cash' },
            { label: 'Marketable securities', data: rows.map(row => row.MarketableSecurities), backgroundColor: chartColors[0], stack: 'cash' }
        ] },
        options: metaChartOptions({ x: { stacked: true, ticks: { maxTicksLimit: 9, maxRotation: 0 } }, y: { stacked: true, title: { display: true, text: 'USD millions' } } })
    });

    renderMetaChart('metaCashFlow', {
        type: 'line',
        data: { labels, datasets: [
            { label: 'Operating cash flow', data: rows.map(row => row.OperatingCashFlow), borderColor: chartColors[1], backgroundColor: chartColors[1], pointRadius: 2, tension: 0.2 },
            { label: 'Capital expenditure (PPE + finance leases)', data: rows.map(row => row.CapEx), borderColor: chartColors[2], backgroundColor: chartColors[2], pointRadius: 2, tension: 0.2 },
            { label: 'Free cash flow', data: rows.map(row => row.FreeCashFlow), borderColor: chartColors[0], backgroundColor: chartColors[0], pointRadius: 2, tension: 0.2 }
        ] },
        options: metaChartOptions({ y: { title: { display: true, text: 'USD millions' }, beginAtZero: false } })
    });

    renderMetaChart('metaConstruction', {
        type: 'line',
        data: { labels, datasets: [
            { label: 'Construction in progress', data: rows.map(row => row.ConstructionInProgress), borderColor: chartColors[2], backgroundColor: chartColors[2], pointRadius: 3, tension: 0.2, yAxisID: 'yConstruction' },
            { label: 'Depreciation and amortization', data: rows.map(row => row.DepreciationAndAmortization), borderColor: chartColors[0], backgroundColor: chartColors[0], pointRadius: 3, tension: 0.2, yAxisID: 'yDepreciation' }
        ] },
        options: metaChartOptions({
            y: { display: false },
            yConstruction: { type: 'linear', position: 'left', title: { display: true, text: 'Construction ($M)' } },
            yDepreciation: { type: 'linear', position: 'right', title: { display: true, text: 'D&A ($M)' }, grid: { drawOnChartArea: false } }
        })
    });

    renderMetaChart('metaConstructionChange', {
        type: 'bar',
        data: { labels, datasets: [
            {
                label: 'Net change in construction in progress ($M)',
                data: rows.map((row, index) => index === 0 ? null : row.ConstructionInProgress - rows[index - 1].ConstructionInProgress),
                backgroundColor: rows.map((row, index) => index > 0 && row.ConstructionInProgress < rows[index - 1].ConstructionInProgress ? chartColors[3] : chartColors[2]),
                maxBarThickness: 22
            }
        ] },
        options: metaChartOptions({ y: { title: { display: true, text: 'USD millions' } } })
    });

    renderMetaChart('metaConstructionBalance', {
        type: 'bar',
        data: { labels, datasets: [
            {
                label: 'Construction in progress balance ($M)',
                data: rows.map(row => row.ConstructionInProgress),
                backgroundColor: chartColors[1],
                maxBarThickness: 22
            }
        ] },
        options: metaChartOptions({ y: { title: { display: true, text: 'USD millions' } } })
    });

    renderMetaGrowthChart('metaConstructionGrowth', rows, 'ConstructionInProgress');

    renderMetaChart('metaDepreciationChange', {
        type: 'bar',
        data: { labels, datasets: [
            {
                label: 'Change in quarterly D&A ($M)',
                data: rows.map((row, index) => index === 0 ? null : row.DepreciationAndAmortization - rows[index - 1].DepreciationAndAmortization),
                backgroundColor: rows.map((row, index) => index > 0 && row.DepreciationAndAmortization < rows[index - 1].DepreciationAndAmortization ? chartColors[3] : chartColors[2]),
                maxBarThickness: 22
            }
        ] },
        options: metaChartOptions({ y: { title: { display: true, text: 'USD millions' } } })
    });

    renderMetaChart('metaDepreciationAmount', {
        type: 'bar',
        data: { labels, datasets: [
            {
                label: 'Quarterly D&A ($M)',
                data: rows.map(row => row.DepreciationAndAmortization),
                backgroundColor: chartColors[1],
                maxBarThickness: 22
            }
        ] },
        options: metaChartOptions({ y: { title: { display: true, text: 'USD millions' } } })
    });

    renderMetaGrowthChart('metaDepreciationGrowth', rows, 'DepreciationAndAmortization');
}

async function loadMetaDashboard() {
    const status = document.querySelector('[data-meta-status]');
    try {
        const data = await getMetaData();
        if (selectedCompany !== 'Meta' || activeView === 'home') return;
        status.textContent = '';
        activeRenderChartId = null;
        const activePanel = document.querySelector('[data-meta-panel]:not(.is-hidden)');
        if (activePanel.dataset.metaPanel === 'cash') renderMetaCash(data.cash);
        else renderMetaFinancials(data.financials);
    } catch (error) {
        status.textContent = `Meta data could not load: ${error.message}`;
    }
}

function setupMetaTabs() {
    document.querySelectorAll('[data-meta-tab]').forEach(button => {
        button.addEventListener('click', () => {
            document.querySelectorAll('[data-meta-tab]').forEach(tab => {
                const active = tab === button;
                tab.classList.toggle('is-active', active);
                tab.setAttribute('aria-pressed', String(active));
            });
            document.querySelectorAll('[data-meta-panel]').forEach(panel => {
                panel.classList.toggle('is-hidden', panel.dataset.metaPanel !== button.dataset.metaTab);
            });
            loadMetaDashboard();
        });
    });
}

function showDashboardError(error) {
    let errorBox = document.getElementById('dashboardError');

    if (!errorBox) {
        errorBox = document.createElement('div');
        errorBox.id = 'dashboardError';
        errorBox.className = 'dashboard-error';
        document.querySelector('[data-dashboard-controls]')?.after(errorBox);
    }

    errorBox.textContent = `Dashboard data could not load: ${error.message}`;
}

function renderNetInterestLegend(chart) {
    const card = chart.canvas.closest('.card');
    let legend = card.querySelector('.net-interest-legend');

    if (!legend) {
        legend = document.createElement('details');
        legend.className = 'net-interest-legend';
        card.append(legend);
    }

    const summary = document.createElement('summary');
    const items = document.createElement('div');
    summary.textContent = 'Legend';
    items.className = 'net-interest-legend__items';
    legend.replaceChildren(summary, items);
    chart.data.datasets.forEach((dataset, index) => {
        const button = document.createElement('button');
        const swatch = document.createElement('span');
        const label = document.createElement('span');

        button.type = 'button';
        button.className = 'net-interest-legend__item';
        button.setAttribute('aria-pressed', String(chart.isDatasetVisible(index)));
        swatch.className = 'net-interest-legend__swatch';
        swatch.style.backgroundColor = dataset.borderColor;
        swatch.setAttribute('aria-hidden', 'true');
        label.textContent = dataset.label;
        button.append(swatch, label);
        button.addEventListener('click', () => {
            const visible = !chart.isDatasetVisible(index);
            chart.setDatasetVisibility(index, visible);
            chart.update();
            button.setAttribute('aria-pressed', String(visible));
        });
        items.append(button);
    });
}

function createChart(context, config) {
    if (!context) {
        return null;
    }

    const chartId = context.canvas.id;

    if (activeRenderChartId && chartId !== activeRenderChartId) {
        return null;
    }

    if (context.canvas.closest('.is-hidden')) {
        return null;
    }

    if (chartId.startsWith('sb')) {
        const family = 'IBM Plex Sans';
        const legendLabels = config.options?.plugins?.legend?.labels;
        if (legendLabels) legendLabels.font = { ...legendLabels.font, family };
        const tooltip = config.options?.plugins?.tooltip;
        if (tooltip !== false) {
            const tooltipOptions = tooltip || {};
            tooltipOptions.titleFont = { ...tooltipOptions.titleFont, family };
            tooltipOptions.bodyFont = { ...tooltipOptions.bodyFont, family };
            tooltipOptions.footerFont = { ...tooltipOptions.footerFont, family };
            config.options.plugins.tooltip = tooltipOptions;
        }
        for (const scale of Object.values(config.options?.scales || {})) {
            scale.ticks = { ...scale.ticks, font: { ...scale.ticks?.font, family } };
            if (scale.title) scale.title.font = { ...scale.title.font, family };
        }
    }

    if (chartInstances[chartId]) {
        const existingChart = chartInstances[chartId];
        dynamicCharts = dynamicCharts.filter(chart => chart !== existingChart);
        existingChart.destroy();
    }

    const chart = new Chart(context, config);
    chartInstances[chartId] = chart;
    dynamicCharts.push(chart);
    if (chartId === 'netInterestBreakdown' || chartId === 'netInterestMixPercentage') {
        renderNetInterestLegend(chart);
    }
    return chart;
}

function clearDynamicCharts() {
    dynamicCharts.forEach(chart => chart.destroy());
    dynamicCharts = [];
    document.querySelectorAll('.net-interest-legend').forEach(legend => legend.remove());
    Object.keys(chartInstances).forEach(chartId => {
        delete chartInstances[chartId];
    });
}

function clearChart(chartId) {
    const chart = chartInstances[chartId];

    if (chart) {
        dynamicCharts = dynamicCharts.filter(dynamicChart => dynamicChart !== chart);
        chart.destroy();
    }

    delete chartInstances[chartId];
}

async function getDashboardData() {
    if (!cachedDashboardData) {
        cachedDashboardData = {
            monthly_metrics: await loadJson('./data/robinhood_metrics.json'),
            stock_prices: await loadJson('./data/robinhood_stock_prices.json'),
            financials: await loadJson('./data/financials.json'),
            credit_card: await loadJson('./data/credit_card.json'),
            nike_product_roadmap: await loadOptionalJson('./data/nike_product_roadmap.json', []),
            nike_q1_27_themes: await loadOptionalJson('./data/nike_q1_27_themes.json', null)
        };
    }

    return cachedDashboardData;
}

async function loadOptionalJson(path, fallback) {
    try {
        return await loadJson(path);
    } catch (error) {
        console.warn(`Could not load optional dashboard data: ${path}`, error);
        return fallback;
    }
}

function yearFromQuarter(quarter) {
    return `20${quarter.slice(2)}`;
}

function quarterFromMonth(month) {
    const [monthNumber, yearSuffix] = month.split('/').map(Number);
    return `Q${Math.ceil(monthNumber / 3)}${String(yearSuffix).padStart(2, '0')}`;
}

function averageStockPriceByPeriod(rows, period) {
    const groups = rows.reduce((periodRows, row) => {
        if (row.StockLow === undefined || row.StockHigh === undefined) {
            return periodRows;
        }

        const quarter = quarterFromMonth(row.Month);
        const key = period === 'annual' ? yearFromQuarter(quarter) : quarter;
        periodRows[key] = periodRows[key] || [];
        periodRows[key].push((row.StockLow + row.StockHigh) / 2);
        return periodRows;
    }, {});

    return Object.entries(groups).reduce((prices, [quarter, values]) => {
        prices[quarter] = values.reduce((sum, value) => sum + value, 0) / values.length;
        return prices;
    }, {});
}

function toAnnualFinancials(rows) {
    const endingPeriodFields = new Set([
        'Equities',
        'Cryptocurrencies',
        'OptionsFutures',
        'RIAAssets',
        'CustomerCash',
        'CustomerReceivables',
        'TotalPlatform',
        'AcquiredAssets',
        'TotalCustomers',
        'Gold',
        'AverageClientBalance',
        'AUC',
        'Cash',
        'Debt',
        'Assets',
        'MarketCap',
        'EnterpriseValue',
        'Shares',
        'EPS',
        'Price',
        'GrossMarginRate',
        'GrossMarginRateQoQ',
        'GrossMarginRateYoY',
        'OperatingMarginRate',
        'OperatingMarginRateQoQ',
        'OperatingMarginRateYoY',
        'NetIncomeGrowthQoQ',
        'NetIncomeGrowthYoY',
        'TaxRate',
        'PEIncludingRestructuring'
    ]);

    const rowsByYear = rows.reduce((groups, row) => {
        const year = yearFromQuarter(row.Quarter);
        groups[year] = groups[year] || [];
        groups[year].push(row);
        return groups;
    }, {});

    return Object.entries(rowsByYear).map(([year, yearRows]) => {
        const annualRow = { Quarter: year };
        const lastRow = yearRows[yearRows.length - 1];
        const keys = [...new Set(yearRows.flatMap(row => Object.keys(row)))].filter(key => key !== 'Quarter');

        keys.forEach(key => {
            if (endingPeriodFields.has(key)) {
                if (lastRow[key] !== undefined) {
                    annualRow[key] = lastRow[key];
                }
                return;
            }

            const values = yearRows
                .map(row => row[key])
                .filter(value => typeof value === 'number');

            if (values.length) {
                annualRow[key] = values.reduce((sum, value) => sum + value, 0);
            }
        });

        return annualRow;
    });
}

function getChartPeriod(chartId) {
    return chartPeriods[chartId] || 'quarterly';
}

function getFinancialRowsForChart(chartId, rows) {
    return getChartPeriod(chartId) === 'annual' ? toAnnualFinancials(rows) : rows;
}

function filteredFinancialRowsForChart(chartId, rows, quarterlyStart, annualStart) {
    const chartRows = getFinancialRowsForChart(chartId, rows);
    const startQuarter = getChartPeriod(chartId) === 'annual' ? annualStart : quarterlyStart;
    const startIndex = chartRows.findIndex(row => row.Quarter === startQuarter);
    return chartRows.slice(startIndex === -1 ? 0 : startIndex);
}

function renderStarbucksMetricChart(chartId, financials, series, unit) {
    const rows = financials.filter(row => series.some(({ key }) => typeof row[key] === 'number'));
    const value = (row, key) => typeof row[key] === 'number'
        ? row[key] * (unit === 'percent' ? 100 : 1)
        : null;
    const format = amount => {
        const rounded = Number(amount).toLocaleString('en-US', {
            maximumFractionDigits: 1
        });
        if (unit === 'percent') return `${rounded}%`;
        return `$${rounded}M`;
    };

    createChart(getChartContext(chartId), {
        type: 'bar',
        data: {
            labels: rows.map(row => row.Quarter),
            datasets: series.map(({ key, label, type = 'bar' }, index) => ({
                label,
                type,
                data: rows.map(row => value(row, key)),
                borderColor: chartColors[index % chartColors.length],
                backgroundColor: type === 'line'
                    ? chartColors[index % chartColors.length]
                    : chartColor(index),
                borderWidth: type === 'line' ? 3 : 1,
                pointRadius: type === 'line' ? 3 : 0,
                tension: type === 'line' ? 0.25 : 0,
                order: type === 'line' ? 0 : 1
            }))
        },
        options: withDarkChartDefaults({
            plugins: {
                tooltip: {
                    callbacks: {
                        label: context => `${context.dataset.label}: ${format(context.parsed.y)}`
                    }
                }
            },
            scales: {
                y: {
                    title: {
                        display: true,
                        text: {
                            percent: 'Percent (%)',
                            millions: 'USD millions'
                        }[unit]
                    },
                    ticks: { callback: format }
                }
            }
        })
    });
}

function setupChartPeriodControls() {
    periodChartIds.forEach(chartId => {
        const canvas = document.getElementById(chartId);
        const card = canvas?.closest('.card');

        if (!card || card.classList.contains('is-hidden')) {
            card?.querySelector(`[data-period-chart="${chartId}"]`)?.remove();
            return;
        }

        if (card.querySelector(`[data-period-chart="${chartId}"]`)) {
            return;
        }

        const toggle = document.createElement('div');
        toggle.className = 'period-toggle';
        toggle.dataset.periodChart = chartId;
        toggle.setAttribute('aria-label', `${chartId} period`);
        toggle.innerHTML = `
            <button type="button" class="period-toggle__button is-active" data-chart-period="quarterly">Quarterly</button>
            <button type="button" class="period-toggle__button" data-chart-period="annual">Annual</button>
        `;
        canvas.closest('.chart-container').before(toggle);

        toggle.addEventListener('click', event => {
            const button = event.target.closest('[data-chart-period]');

            if (!button) {
                return;
            }

            chartPeriods[chartId] = button.dataset.chartPeriod;
            toggle.querySelectorAll('[data-chart-period]').forEach(periodButton => {
                periodButton.classList.toggle('is-active', periodButton === button);
            });
            loadChartData(chartId);
        });
    });
}

function updateCompanyVisibility() {
    const companyTitle = document.querySelector('[data-current-company]');
    companyTitle.textContent = selectedCompany === 'Other' ? 'Earnings' : selectedCompany;
    companyTitle.classList.toggle('sb-visually-hidden', selectedCompany === 'Safe Bulkers');
    companyTitle.classList.toggle('visually-hidden', selectedCompany === 'Fiserv');
    const companyLogo = document.querySelector('[data-company-logo]');
    const logo = {
        Robinhood: './src/assets/robinhood.svg',
        Starbucks: './src/assets/starbucks.svg',
        Nike: './src/assets/nike.svg',
        Meta: './src/assets/meta.svg',
        Fiserv: './src/assets/fiserv.svg',
        'Safe Bulkers': './src/assets/safe-bulkers.png'
    }[selectedCompany];
    if (logo) companyLogo.src = logo;
    companyLogo.classList.toggle('is-hidden', selectedCompany === 'Other');
    companyLogo.classList.toggle('meta-logo', selectedCompany === 'Meta');
    companyLogo.classList.toggle('fiserv-logo', selectedCompany === 'Fiserv');
    companyLogo.classList.toggle('sb-logo', selectedCompany === 'Safe Bulkers');
    updateRobinhoodSections();

    document.querySelectorAll('[data-company-only]').forEach(element => {
        element.classList.toggle('is-hidden', activeView === 'home' || element.dataset.companyOnly !== selectedCompany);
    });
}

function updateViewVisibility() {
    const visibleView = activeView === 'home' ? 'home' : selectedCompany === 'Meta' ? 'meta' : selectedCompany === 'Fiserv' ? 'fiserv' : selectedCompany === 'Safe Bulkers' ? 'safe-bulkers' : selectedCompany === 'Other' ? 'other' : selectedCompany === 'Nike' ? activeView : 'dashboard';

    document.querySelector('[data-dashboard-controls]').classList.toggle('is-hidden', activeView === 'home');
    document.querySelectorAll('[data-app-view]').forEach(view => {
        view.classList.toggle('is-hidden', view.dataset.appView !== visibleView);
    });
}

function updateViewTabs() {
    document.querySelectorAll('[data-view]').forEach(button => {
        button.classList.toggle('is-active', button.dataset.view === activeView);
    });
}

function updateTopNavigation() {
    document.querySelectorAll('.site-nav [data-home], .site-nav [data-open-company]').forEach(button => {
        const isActive = button.hasAttribute('data-home')
            ? activeView === 'home'
            : activeView !== 'home' && button.dataset.openCompany === selectedCompany;

        button.classList.toggle('is-active', isActive);
        if (isActive) {
            button.setAttribute('aria-current', 'page');
        } else {
            button.removeAttribute('aria-current');
        }
    });
}

function setupNavigationMenu() {
    const nav = document.querySelector('.site-nav');
    const toggle = nav.querySelector('[data-nav-toggle]');
    const links = nav.querySelector('.site-nav__links');

    function closeMenu() {
        links.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-label', 'Open navigation menu');
    }

    toggle.addEventListener('click', () => {
        const isOpen = links.classList.toggle('is-open');
        toggle.setAttribute('aria-expanded', String(isOpen));
        toggle.setAttribute('aria-label', isOpen ? 'Close navigation menu' : 'Open navigation menu');
    });
    links.addEventListener('click', event => {
        if (event.target.closest('button, a')) closeMenu();
    });
    document.addEventListener('click', event => {
        if (!nav.contains(event.target)) closeMenu();
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && links.classList.contains('is-open')) {
            closeMenu();
            toggle.focus();
        }
    });
    window.matchMedia('(min-width: 961px)').addEventListener('change', closeMenu);
}

function setupCompanyTabs() {
    function showHome() {
        activeView = 'home';
        updateTopNavigation();
        updateCompanyVisibility();
        updateViewVisibility();
    }

    document.querySelector('[data-home]').addEventListener('click', () => {
        showHome();
        window.scrollTo(0, 0);
    });

    document.querySelectorAll('[data-open-company]').forEach(button => {
        button.addEventListener('click', () => {
            selectedCompany = button.dataset.openCompany;
            activeView = 'dashboard';
            updateTopNavigation();
            updateViewTabs();
            updateCompanyVisibility();
            updateViewVisibility();
            setupChartPeriodControls();
            window.scrollTo(0, 0);
            if (selectedCompany === 'Other') {
                if (document.querySelector('[data-other-company="CoreWeave"]').open) loadCoreWeaveDashboard();
                if (document.querySelector('[data-other-company="C3 AI"]').open) loadC3AiDashboard();
            } else if (selectedCompany === 'Safe Bulkers') {
                if (document.querySelector('[data-sb-tab="overview"]').getAttribute('aria-selected') === 'true') loadSafeBulkersOverview();
            } else if (selectedCompany === 'Fiserv') {
                loadFiservDashboard();
            } else if (selectedCompany !== 'Robinhood' && selectedCompany !== 'Meta') {
                loadChartData().catch(showDashboardError);
            } else if (selectedCompany === 'Meta') {
                loadMetaDashboard();
            }
        });
    });
}

function setupSafeBulkersTabs() {
    const page = document.querySelector('[data-app-view="safe-bulkers"]');
    page.querySelectorAll('[data-sb-tab]').forEach(button => button.addEventListener('click', () => {
        page.querySelectorAll('[data-sb-tab]').forEach(tab => {
            const active = tab === button;
            tab.classList.toggle('is-active', active);
            tab.setAttribute('aria-selected', String(active));
        });
        page.querySelectorAll('[data-sb-panel]').forEach(panel => {
            panel.classList.toggle('is-hidden', panel.dataset.sbPanel !== button.dataset.sbTab);
        });
        if (button.dataset.sbTab === 'overview') loadSafeBulkersOverview();
    }));
}

document.querySelector('[data-other-company="CoreWeave"]').addEventListener('toggle', event => {
    if (event.currentTarget.open && selectedCompany === 'Other' && activeView !== 'home') {
        loadCoreWeaveDashboard();
    }
});

document.querySelector('[data-other-company="C3 AI"]').addEventListener('toggle', event => {
    if (event.currentTarget.open && selectedCompany === 'Other' && activeView !== 'home') {
        loadC3AiDashboard();
    }
});

function setupViewTabs() {
    document.querySelectorAll('[data-view]').forEach(button => {
        button.addEventListener('click', () => {
            activeView = button.dataset.view;
            updateViewTabs();
            updateViewVisibility();
        });
    });
}

function roadmapStatus(item) {
    if (!item.ReleaseDateISO) {
        return 'TBD';
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const releaseDate = new Date(`${item.ReleaseDateISO}T00:00:00`);
    return releaseDate < today ? 'Released' : 'Upcoming';
}

function renderProductRoadmap(rows) {
    const tableBody = document.getElementById('nikeProductRoadmap');

    if (!tableBody) {
        return;
    }

    tableBody.replaceChildren();

    rows.forEach(item => {
        const status = roadmapStatus(item);
        const row = document.createElement('tr');
        const dateCell = document.createElement('td');
        const productCell = document.createElement('td');
        const categoryCell = document.createElement('td');
        const statusCell = document.createElement('td');
        const notesCell = document.createElement('td');
        const statusBadge = document.createElement('span');

        dateCell.textContent = item.ReleaseDate || 'TBD';
        productCell.textContent = item.Product;
        categoryCell.textContent = item.Category || 'Other';
        statusBadge.textContent = status;
        statusBadge.className = `roadmap-status roadmap-status--${status.toLowerCase()}`;
        statusCell.append(statusBadge);
        notesCell.textContent = item.Notes || '';

        row.append(dateCell, productCell, categoryCell, statusCell, notesCell);
        tableBody.append(row);
    });
}

function renderStackedMixChart(context, rows, keys, title, percentage = false) {
    createChart(context, {
        type: 'bar',
        data: {
            labels: rows.map(row => row.Quarter),
            datasets: keys.map(([key, label], index) => ({
                label,
                data: rows.map(row => {
                    if (!percentage) {
                        return row[key] || 0;
                    }

                    const total = keys.reduce((sum, [mixKey]) => sum + (row[mixKey] || 0), 0);
                    return total ? (row[key] || 0) / total * 100 : 0;
                }),
                borderColor: chartColors[index % chartColors.length],
                backgroundColor: chartColor(index)
            }))
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true }
            },
            scales: {
                x: {
                    stacked: true,
                    title: { display: true, text: 'Quarters' }
                },
                y: {
                    stacked: true,
                    title: { display: true, text: title },
                    min: 0,
                    ...(percentage ? { max: 100 } : {})
                }
            }
        })
    });
}

function renderNikeThemes(data) {
    const summary = document.getElementById('nikeThemesSummary');
    const statsContainer = document.getElementById('nikeThemeStats');
    const pressureContainer = document.getElementById('nikePressureThemes');
    const highlightContainer = document.getElementById('nikeHighlightThemes');

    if (!summary || !statsContainer || !pressureContainer || !highlightContainer) {
        return;
    }

    if (!data) {
        summary.textContent = '';
        statsContainer.replaceChildren();
        pressureContainer.replaceChildren();
        highlightContainer.replaceChildren();
        return;
    }

    summary.textContent = data.Summary;
    statsContainer.replaceChildren();
    pressureContainer.replaceChildren();
    highlightContainer.replaceChildren();

    data.Stats.forEach(stat => {
        const tile = document.createElement('div');
        const label = document.createElement('div');
        const value = document.createElement('div');

        tile.className = `theme-stat theme-stat--${stat.Tone}`;
        label.className = 'theme-stat__label';
        value.className = 'theme-stat__value';
        label.textContent = stat.Label;
        value.textContent = stat.Value;
        tile.append(label, value);
        statsContainer.append(tile);
    });

    data.Themes.forEach(theme => {
        const card = document.createElement('article');
        const title = document.createElement('h4');
        const headline = document.createElement('p');
        const list = document.createElement('ul');

        card.className = `theme-card theme-card--${theme.Tone}`;
        title.textContent = theme.Name;
        headline.textContent = theme.Headline;

        theme.Details.forEach(detail => {
            const item = document.createElement('li');
            item.textContent = detail;
            list.append(item);
        });

        card.append(title, headline, list);

        if (theme.Tone === 'negative') {
            pressureContainer.append(card);
        } else {
            highlightContainer.append(card);
        }
    });
}

async function loadChartData(chartId = null) {
    if (!['Robinhood', 'Starbucks', 'Nike'].includes(selectedCompany)) return;
    const companyAtStart = selectedCompany;
    activeRenderChartId = chartId;

    if (!chartId) {
        clearDynamicCharts();
    }

    const { monthly_metrics, stock_prices, financials, credit_card, nike_product_roadmap, nike_q1_27_themes } = await getDashboardData();
    if (selectedCompany !== companyAtStart) {
        activeRenderChartId = null;
        return;
    }
    const companyData = financials.find(company => company.Company === selectedCompany);
    if (!companyData) {
        activeRenderChartId = null;
        throw new Error(`No financial data for ${selectedCompany}`);
    }
    const companyBaseFinancials = companyData.Financials;
    const isRobinhood = selectedCompany === 'Robinhood';

    renderProductRoadmap(nike_product_roadmap);
    renderNikeThemes(nike_q1_27_themes);

    const ctxBanking = getChartContext('bankingChart');
    const ctxBankingAUM = getChartContext('bankingAUM');
    const ctxGrowth = getChartContext('growthChart');
    const ctx1 = getChartContext('equities');
    const equity_assets = getChartContext('equityAssets');
    const crypto_assets = getChartContext('cryptoAssets');
    const crypto_revenue_assets = getChartContext('cryptoRevenueAssets');
    const op_fut_assets = getChartContext('optionsAssets');
    const auc_breakdown = getChartContext('aucBreakdown');
    const gold_subscribers = getChartContext('goldSubscribers');
    const gold_share = getChartContext('goldShare');
    const ctx2 = getChartContext('crypto');
    const ctx3 = getChartContext('options');
    const ctx4 = getChartContext('margin');
    const ctx5 = getChartContext('cashSweep');
    const ctx6 = getChartContext('platformAssets');
    const ctx7 = getChartContext('netDeposits');
    const ctx8 = getChartContext('fundedCustomers');
    const ctxVelocity = getChartContext('velocityChart');
    const revenue = getChartContext('revenueChart');
    const expense_mix = getChartContext('expenseMix');
    const expense_mix_percentage = getChartContext('expenseMixPercentage');
    const transaction_revenue_breakdown = getChartContext('transactionRevenueBreakdown');
    const transaction_revenue_mix_percentage = getChartContext('transactionRevenueMixPercentage');
    const revenue_mix = getChartContext('revenueMix');
    const starbucks_revenue_breakdown = getChartContext('starbucksRevenueBreakdown');
    const revenue_mix_percentage = getChartContext('revenueMixPercentage');
    const nike_product_mix = getChartContext('nikeProductMix');
    const nike_product_mix_percentage = getChartContext('nikeProductMixPercentage');
    const nike_channel_mix = getChartContext('nikeChannelMix');
    const nike_channel_mix_percentage = getChartContext('nikeChannelMixPercentage');
    const nike_expense_mix = getChartContext('nikeExpenseMix');
    const nike_expense_mix_percentage = getChartContext('nikeExpenseMixPercentage');
    const nike_revenue_vs_expenses = getChartContext('nikeRevenueVsExpenses');
    const net_interest_breakdown = getChartContext('netInterestBreakdown');
    const net_interest_mix_percentage = getChartContext('netInterestMixPercentage');
    const revenue_platform_assets = getChartContext('revenuePlatformAssets');
    const platform_assets_per_customer = getChartContext('platformAssetsPerCustomer');
    const credit_card_provisions = getChartContext('creditCardProvisions');
    const credit_card_bs = getChartContext('creditCardBalanceSheet');
    const credit_card_bs_percentage = getChartContext('creditCardBalanceSheetPercentage');
    const cc_fico = getChartContext('creditCardFICO');

    const verticalLinePlugin = {
        getLinePosition: function (chart, pointIndex) {
            const meta = chart.getDatasetMeta(0); // First dataset is used to discover X coordinate of a point
            const data = meta.data;
            return data[pointIndex].x;
        },

        renderVerticalLine: function (chartInstance, description) {
            const { index: pointIndex, text } = description; // Destructure index and text
            const lineLeftOffset = this.getLinePosition(chartInstance, pointIndex);
            const scale = chartInstance.scales.y;
            const context = chartInstance.ctx;

            // Render vertical line
            context.beginPath();
            context.strokeStyle = '#348a37';
            context.moveTo(lineLeftOffset, scale.top);
            context.lineTo(lineLeftOffset, scale.bottom);
            context.stroke();

            // Write label
            context.fillStyle = "#348a37";
            context.textAlign = 'center';
            context.fillText(text, lineLeftOffset, (scale.bottom - scale.top) / 2 + scale.top);
        },

        beforeDatasetsDraw: function (chart, easing) {
            if (chart.config.options.plugins.descriptions) {
                chart.config.options.plugins.descriptions.forEach(description => {
                    this.renderVerticalLine(chart, description);
                });
            }
        }
    };

    // Equities Chart
    createChart(ctx1, {
        type: 'line',
        data: {
            labels: monthly_metrics.map(row => row.Month), 
            datasets: [
                greenLineDataset(
                    'Equity Volumes ($B)', 
                    monthly_metrics.map(row => row.Equities)
                )
            ]
        },
        options: withDarkChartDefaults()
    });
    //equity assets chart
    const equityAssetsFinancials = getFinancialRowsForChart('equityAssets', companyBaseFinancials);
    createChart(equity_assets, {
        type: 'line',
        data: {
            labels: equityAssetsFinancials.map(row => row.Quarter), 
            datasets: [
                greenLineDataset(
                    'Equity Assets ($B)',
                    equityAssetsFinancials.map(row => row.Equities)
                )
            ]
        },
        options: withDarkChartDefaults()
    });
    // Crypto Asset Chart
    const cryptoAssetsFinancials = getFinancialRowsForChart('cryptoAssets', companyBaseFinancials);
    createChart(crypto_assets, {
        type: 'line',
        data: {
            labels: cryptoAssetsFinancials.map(row => row.Quarter), 
            datasets: [
                greenLineDataset(
                    'Crypto Assets ($B)',
                    cryptoAssetsFinancials.map(row => row.Cryptocurrencies)
                )
            ]
        },
        options: withDarkChartDefaults()
    });

    const optionsAssetsFinancials = getFinancialRowsForChart('optionsAssets', companyBaseFinancials);
    createChart(op_fut_assets, {
        type: 'line',
        data: {
            labels: optionsAssetsFinancials.map(row => row.Quarter), 
            datasets: [
                greenLineDataset(
                    'Options & Futures Assets ($B)',
                    optionsAssetsFinancials.map(row => row.OptionsFutures)
                )
            ]
        },
        options: withDarkChartDefaults()
    });

    createChart(ctx2, {
        type: 'line',
        data: {
            labels: monthly_metrics.map(row => row.Month), 
            datasets: [
                greenLineDataset(
                    'Crypto Volumes ($B)',
                    monthly_metrics.map(row => row.Crypto)
                )
            ]
        },
        options: withDarkChartDefaults()
    });

    createChart(ctx3, {
        type: 'line',
        data: {
            labels: monthly_metrics.map(row => row.Month), 
            
            datasets: [
                greenLineDataset(
                    'Option Volumes ($M)',
                    monthly_metrics.map(row => row.Options)
                )
            ]
        },
        options: withDarkChartDefaults()
    });

    createChart(ctx4, {
    type: 'line',
    data: {
        labels: monthly_metrics.map(row => row.Month),
        datasets: [
            greenLineDataset(
                'Margin Book ($B)',
                monthly_metrics.map(row => row.Margin)
            )
        ]
    },
    options: withDarkChartDefaults({
        plugins: {
            descriptions: [
                { index: 16, text: '' },
                { index: 38, text: '' }
            ]
        }
    }),
    plugins: [verticalLinePlugin]
});

    createChart(ctx5, {
        type: 'line',
        data: {
            labels: monthly_metrics.map(row => row.Month), 
            datasets: [
                greenLineDataset(
                    'Cash Sweep ($B)',
                    monthly_metrics.map(row => row.CashSweep)
                )
            ]
        },
        options: withDarkChartDefaults({
            plugins: {
                descriptions: [
                    { index: 38, text: '' }
                ]
            }
        }),
        plugins: [verticalLinePlugin]
    });

    createChart(ctx6, {
        type: 'line',
        data: {
            labels: monthly_metrics.map(row => row.Month), 
            datasets: [
                greenLineDataset(
                    'Platform Assets ($B)',
                    monthly_metrics.map(row => row.PlatformAssets)
                )
            ]
        },
        options: withDarkChartDefaults()
    });
    createChart(ctx7, {
        type: 'line',
        data: {
            labels: monthly_metrics.map(row => row.Month), 
            datasets: [
                greenLineDataset(
                    'Net Deposits ($B)',
                    monthly_metrics.map(row => row.NetDeposits)
                )
            ]
        },
        options: withDarkChartDefaults()
    });

    createChart(ctx8, {
        type: 'line',
        data: {
            labels: monthly_metrics.map(row => row.Month), 
            datasets: [
                greenLineDataset(
                    'Funded Customers (M)',
                    monthly_metrics.map(row => row.FundedCustomers)
                )
            ]
        },
        options: withDarkChartDefaults({
            scales: {
                y: {
                    beginAtZero: false,
                    min: Math.min(...monthly_metrics.map(row => row.FundedCustomers)) * .95
                }
            }
        })
    });

    createChart(ctxVelocity, {
            type: 'bar',
            data: {
                labels: monthly_metrics.map(row => row.Month),
                datasets: [
                    {
                        label: 'Net New Deposits ($B)',
                        data: monthly_metrics.map(row => row.NetDeposits),
                        backgroundColor: 'rgba(0, 200, 5, 0.3)',
                        borderColor: 'rgb(0, 200, 5)',
                        borderWidth: 1,
                        yAxisID: 'yRight',
                        order: 3
                    },
                    {
                        label: '1% Deposit Baseline ($B)',
                        data: monthly_metrics.map(row => row.PlatformAssets *.01),
                        type: 'line',
                        borderColor: 'rgba(255, 159, 64, 0.8)',
                        borderWidth: 2,
                        borderDash: [5, 5],
                        fill: false,
                        pointRadius: 0,
                        yAxisID: 'yRight',
                        order: 2
                    },
                    {
                        label: 'Total Platform Assets ($B)',
                        data: monthly_metrics.map(row => row.PlatformAssets),
                        type: 'line',
                        borderColor: '#1f77b4',
                        borderWidth: 3,
                        backgroundColor: 'transparent',
                        yAxisID: 'yLeft',
                        order: 1
                    }
                ]
            },
            options: withDarkChartDefaults({
                plugins: { legend: { display: true } },
                scales: {
                    yLeft: {
                        type: 'linear',
                        position: 'left',
                        title: { display: true, text: 'Platform Assets ($B)' },
                        min: 40,
                        max: 400
                    },
                    yRight: {
                        type: 'linear',
                        position: 'right',
                        title: { display: true, text: 'Deposits / Baseline ($B)' },
                        min: 0,
                        max: 10,
                        grid: { drawOnChartArea: false } // Hides duplicate gridlines
                    },
                    x: {
                        grid: { display: false }
                    }
                }
            })
    });

    const aucBreakdownKeys = [
        'Equities',
        'Cryptocurrencies',
        'OptionsFutures',
        'RIAAssets',
        'CustomerCash'
    ];
    const aucBreakdownFinancials = getFinancialRowsForChart('aucBreakdown', companyBaseFinancials);

    createChart(auc_breakdown, {
        type: 'bar',
        data: {
            labels: aucBreakdownFinancials.map(row => row.Quarter),
            datasets: aucBreakdownKeys.map((key, index) => ({
                    label: key,
                    data: aucBreakdownFinancials.map(row => row[key]),
                    borderColor: chartColors[index % chartColors.length],
                    backgroundColor: chartColor(index),
                    fill: true,
                    tension: 0.3
                }))
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true }
            },
            scales: {
                x: {
                    stacked: true,
                    title: { display: true, text: 'Quarters' } },
                y: {
                    stacked: true,
                    title: { display: true, text: 'AUC Breakdown ($B)' },
                    min: 0
                }
            }
        })
    });
    createChart(credit_card_bs, {
        type: 'bar',
        data: {
            labels: credit_card.map(row => row.Quarter),
            datasets: [
                {
                    label: 'Current',
                    data: credit_card.map(row => row.Current_ON_BS + row.Current_OFF_BS), 
                    borderColor: 'hsl(220, 85%, 45%)', 
                    backgroundColor: 'hsla(220, 85%, 45%, 0.7)'
                },
                {
                    label: 'LT 90 Days',
                    data: credit_card.map(row => row.LT_90_Days_ON_BS + row.LT_90_Days_OFF_BS), 
                    borderColor: 'hsl(120, 65%, 40%)', 
                    backgroundColor: 'hsla(120, 65%, 40%, 0.7)'
                },
                {
                    label: 'GT 90 Days',
                    data: credit_card.map(row => row.GT_90_Days_ON_BS + row.GT_90_Days_OFF_BS), 
                    borderColor: 'hsl(0, 85%, 45%)', 
                    backgroundColor: 'hsla(0, 85%, 45%, 0.7)'
                }
            ]
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true }
            },
            scales: {
                x: {
                    stacked: true,
                    title: { display: true, text: 'Quarters' } },
                y: {
                    stacked: true,
                    title: { display: true, text: 'Credit Card Balance Sheet ($M)' },
                    min: 0
                }
            }
        })
    });

    createChart(credit_card_bs_percentage, {
        type: 'bar',
        data: {
            labels: credit_card.map(row => row.Quarter),
            datasets: [
                {
                    label: 'Current',
                    data: credit_card.map(row => 
                        ((row.Current_ON_BS + row.Current_OFF_BS) / 
                        ((row.Current_ON_BS + row.Current_OFF_BS) + 
                        (row.LT_90_Days_ON_BS + row.LT_90_Days_OFF_BS) + 
                        (row.GT_90_Days_ON_BS + row.GT_90_Days_OFF_BS)))*100
                    ),
                    borderColor: 'hsl(220, 85%, 45%)',
                    backgroundColor: 'hsla(220, 85%, 45%, 0.7)'
                },
                {
                    label: 'LT 90 Days',
                    data: credit_card.map(row => 
                        ((row.LT_90_Days_ON_BS + row.LT_90_Days_OFF_BS) / 
                        ((row.Current_ON_BS + row.Current_OFF_BS) + 
                        (row.LT_90_Days_ON_BS + row.LT_90_Days_OFF_BS) + 
                        (row.GT_90_Days_ON_BS + row.GT_90_Days_OFF_BS)))*100
                    ),
                    borderColor: 'hsl(120, 65%, 40%)',
                    backgroundColor: 'hsla(120, 65%, 40%, 0.7)'
                },
                {
                    label: 'GT 90 Days',
                    data: credit_card.map(row => 
                        ((row.GT_90_Days_ON_BS + row.GT_90_Days_OFF_BS) / 
                        ((row.Current_ON_BS + row.Current_OFF_BS) + 
                        (row.LT_90_Days_ON_BS + row.LT_90_Days_OFF_BS) + 
                        (row.GT_90_Days_ON_BS + row.GT_90_Days_OFF_BS)))*100
                    ),
                    borderColor: 'hsl(0, 85%, 45%)',
                    backgroundColor: 'hsla(0, 85%, 45%, 0.7)'
                }
            ]
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true }
            },
            scales: {
                x: {
                    stacked: true,
                    title: { display: true, text: 'Quarters' } },
                y: {
                    stacked: true,
                    title: { display: true, text: 'Credit Card Balance Sheet ($M)' },
                    min: 0
                }
            }
        })
    });

    createChart(cc_fico, {
        type: 'bar',
        data: {
            labels: credit_card.map(row => row.Quarter),
            datasets: [
                {
                    label: 'FICO < 640',
                    data: credit_card.map(row => row.FICO['LT_640']), 
                    borderColor: 'hsl(0, 85%, 45%)', 
                    backgroundColor: 'hsla(0, 85%, 45%, 0.7)'
                },
                {
                    label: 'FICO 640-699',
                    data: credit_card.map(row => row.FICO['640_679']), 
                    borderColor: 'hsl(30, 85%, 45%)', 
                    backgroundColor: 'hsla(30, 85%, 45%, 0.7)'
                },
                {
                    label: 'FICO > 690',
                    data: credit_card.map(row => row.FICO['GT_690']), 
                    borderColor: 'hsl(60, 85%, 45%)', 
                    backgroundColor: 'hsla(60, 85%, 45%, 0.7)'
                },
            ]
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true }
            },
            scales: {
                x: {
                    stacked: true,
                    title: { display: true, text: 'Quarters' } },
                y: {
                    stacked: true,
                    title: { display: true, text: 'Credit Card FICO Distribution' },
                    min: 0
                }
            }
        })
    });

    const financialStartQuarter = companyBaseFinancials[0]?.Quarter;
    const financialStartYear = yearFromQuarter(companyBaseFinancials[0]?.Quarter || 'Q100');

    const revenueFinancials = filteredFinancialRowsForChart('revenueChart', companyBaseFinancials, financialStartQuarter, financialStartYear);
    createChart(revenue, {
        type: 'bar',
        data: {
            labels: revenueFinancials.map(row => row.Quarter),
            datasets: Object.keys(revenueFinancials[0])
            .filter(key => key === 'Revenue' || key === 'NetIncome')
            .map((key, index) => ({
                    label: key,
                    data: revenueFinancials.map(row => row[key]),
                    borderColor: key === 'Revenue' ? 'hsl(220, 85%, 45%)' : 'hsl(120, 65%, 40%)',
                    backgroundColor: revenueFinancials.map(row => 
                    row[key] < 0 ? 'rgba(255, 0, 0, 0.7)' : 
                    (key === 'Revenue' ? 'hsla(220, 85%, 45%, 0.7)' : 'hsla(120, 65%, 40%, 0.7)') 
                ),
                    fill: true,
                    tension: 0.3
                }))
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true }
            },
            scales: {
                x: {
                    stacked: true,
                    title: { display: true, text: 'Quarters' } },
                y: {
                    stacked: true,
                    title: { display: true, text: 'Revenue / Net Income ($M)' },
                    min: -1900
                }
            }
        })
    });

    ['dilutedShares', 'starbucksDilutedShares'].forEach(chartId => {
        const dilutedSharesFinancials = filteredFinancialRowsForChart(chartId, companyBaseFinancials, financialStartQuarter, financialStartYear).filter(row =>
            row.Shares !== undefined
        );

        createChart(getChartContext(chartId), {
            type: 'bar',
            data: {
                labels: dilutedSharesFinancials.map(row => row.Quarter),
                datasets: [
                    {
                        label: 'Diluted Shares',
                        data: dilutedSharesFinancials.map(row => row.Shares),
                        borderColor: 'hsl(220, 85%, 45%)',
                        backgroundColor: 'hsla(220, 85%, 45%, 0.7)',
                        yAxisID: 'yShares'
                    },
                    {
                        label: 'Revenue per Share',
                        type: 'line',
                        data: dilutedSharesFinancials.map(row => row.Revenue !== undefined ? row.Revenue / row.Shares : null),
                        borderColor: '#00C805',
                        backgroundColor: 'rgba(0, 200, 5, 0.1)',
                        fill: false,
                        tension: 0.3,
                        yAxisID: 'yPerShare'
                    },
                    {
                        label: 'Earnings per Share',
                        type: 'line',
                        data: dilutedSharesFinancials.map(row => row.NetIncome !== undefined ? row.NetIncome / row.Shares : null),
                        borderColor: 'rgba(255, 159, 64, 0.9)',
                        backgroundColor: 'rgba(255, 159, 64, 0.1)',
                        fill: false,
                        tension: 0.3,
                        yAxisID: 'yPerShare'
                    }
                ]
            },
            options: withDarkChartDefaults({
                plugins: {
                    legend: { display: true }
                },
                scales: {
                    yShares: {
                        type: 'linear',
                        position: 'left',
                        title: { display: true, text: 'Diluted Shares (M)' },
                        min: 0
                    },
                    yPerShare: {
                        type: 'linear',
                        position: 'right',
                        title: { display: true, text: 'Per Share ($)' },
                        grid: { drawOnChartArea: false }
                    }
                }
            })
        });
    });

    const starbucksMarginsPerShareFinancials = filteredFinancialRowsForChart('starbucksMarginsPerShare', companyBaseFinancials, financialStartQuarter, financialStartYear).filter(row =>
        row.Revenue !== undefined && row.COGS !== undefined && row.OperatingIncome !== undefined && row.NetIncome !== undefined && row.Shares
    );

    createChart(getChartContext('starbucksMarginsPerShare'), {
        type: 'bar',
        data: {
            labels: starbucksMarginsPerShareFinancials.map(row => row.Quarter),
            datasets: [
                {
                    label: 'Gross Margin',
                    data: starbucksMarginsPerShareFinancials.map(row => (row.Revenue - row.COGS) / row.Revenue * 100),
                    borderColor: 'hsl(220, 85%, 45%)',
                    backgroundColor: 'hsla(220, 85%, 45%, 0.7)',
                    yAxisID: 'yMargin'
                },
                {
                    label: 'Operating Margin',
                    data: starbucksMarginsPerShareFinancials.map(row => row.OperatingIncome / row.Revenue * 100),
                    borderColor: 'hsl(270, 65%, 55%)',
                    backgroundColor: 'hsla(270, 65%, 55%, 0.7)',
                    yAxisID: 'yMargin'
                },
                {
                    label: 'Revenue per Share',
                    type: 'line',
                    data: starbucksMarginsPerShareFinancials.map(row => row.Revenue / row.Shares),
                    borderColor: '#00C805',
                    backgroundColor: 'rgba(0, 200, 5, 0.1)',
                    fill: false,
                    tension: 0.3,
                    yAxisID: 'yPerShare'
                },
                {
                    label: 'Earnings per Share',
                    type: 'line',
                    data: starbucksMarginsPerShareFinancials.map(row => row.NetIncome / row.Shares),
                    borderColor: 'rgba(255, 159, 64, 0.9)',
                    backgroundColor: 'rgba(255, 159, 64, 0.1)',
                    fill: false,
                    tension: 0.3,
                    yAxisID: 'yPerShare'
                }
            ]
        },
        options: withDarkChartDefaults({
            plugins: { legend: { display: true } },
            scales: {
                yMargin: {
                    type: 'linear',
                    position: 'left',
                    title: { display: true, text: 'Margin (%)' },
                    ticks: { callback: value => `${value}%` }
                },
                yPerShare: {
                    type: 'linear',
                    position: 'right',
                    title: { display: true, text: 'Per Share ($)' },
                    grid: { drawOnChartArea: false }
                }
            }
        })
    });

    const starbucksCostFinancials = filteredFinancialRowsForChart('starbucksCostMix', companyBaseFinancials, financialStartQuarter, financialStartYear).filter(row =>
        row.Revenue > 0 && row.COGS !== undefined && row.SGA !== undefined
    );

    const starbucksCostReclassification = {
        id: 'starbucksCostReclassification',
        afterDraw(chart) {
            const index = chart.data.labels.findIndex(label => label === 'Q119' || label === '2019');
            if (index < 1) return;

            const { ctx, chartArea, scales } = chart;
            const boundary = (scales.x.getPixelForValue(index - 1) + scales.x.getPixelForValue(index)) / 2;
            ctx.save();
            ctx.strokeStyle = '#A3AAA0';
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(boundary, chartArea.top);
            ctx.lineTo(boundary, chartArea.bottom);
            ctx.stroke();
            ctx.restore();
        }
    };

    createChart(getChartContext('starbucksCostMix'), {
        type: 'bar',
        data: {
            labels: starbucksCostFinancials.map(row => row.Quarter),
            datasets: [
                {
                    label: 'COGS',
                    data: starbucksCostFinancials.map(row => row.COGS / row.Revenue * 100),
                    borderColor: '#1f77b4',
                    backgroundColor: '#1f77b4CC'
                },
                {
                    label: 'Other operating costs (combined)',
                    data: starbucksCostFinancials.map(row => row.SGA / row.Revenue * 100),
                    borderColor: '#00C805',
                    backgroundColor: '#00C805CC'
                },
                {
                    label: 'Restructuring',
                    data: starbucksCostFinancials.map(row => (row.Restructuring || 0) / row.Revenue * 100),
                    borderColor: '#FF9F40',
                    backgroundColor: '#FF9F40CC'
                }
            ]
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true },
                tooltip: {
                    callbacks: {
                        label: context => `${context.dataset.label}: ${context.parsed.y.toFixed(1)}% of revenue`
                    }
                }
            },
            scales: {
                x: { stacked: true },
                y: {
                    stacked: true,
                    title: { display: true, text: 'Share of revenue (%)' },
                    ticks: { callback: value => `${value}%` }
                }
            }
        }),
        plugins: [starbucksCostReclassification]
    });

    const expenseMixFinancials = filteredFinancialRowsForChart('expenseMix', companyBaseFinancials, financialStartQuarter, financialStartYear).filter(row =>
        row.Revenue !== undefined &&
        (
            row.BrokerageAndTransactionExpense !== undefined ||
            row.TechnologyAndDevelopmentExpense !== undefined ||
            row.OperationsExpense !== undefined ||
            row.GeneralAndAdministrativeExpense !== undefined ||
            row.Marketing !== undefined ||
            row.ProvisionForCreditLosses !== undefined
        )
    );
    const expenseMixKeys = [
        ['BrokerageAndTransactionExpense', 'Brokerage & Transaction'],
        ['TechnologyAndDevelopmentExpense', 'Technology & Development'],
        ['OperationsExpense', 'Operations'],
        ['GeneralAndAdministrativeExpense', 'G&A'],
        ['Marketing', 'Marketing'],
        ['ProvisionForCreditLosses', 'Credit Losses']
    ];

    createChart(expense_mix, {
        type: 'bar',
        data: {
            labels: expenseMixFinancials.map(row => row.Quarter),
            datasets: [
                ...expenseMixKeys.map(([key, label], index) => ({
                    label,
                    data: expenseMixFinancials.map(row => row[key] || 0),
                    borderColor: chartColors[index % chartColors.length],
                    backgroundColor: chartColor(index),
                    yAxisID: 'y'
                })),
                {
                    label: 'Revenue',
                    data: expenseMixFinancials.map(row => row.Revenue),
                    type: 'line',
                    borderColor: '#FFFFFF',
                    backgroundColor: 'rgba(255, 255, 255, 0.1)',
                    fill: false,
                    tension: 0.3,
                    yAxisID: 'y'
                }
            ]
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true }
            },
            scales: {
                x: {
                    stacked: true,
                    title: { display: true, text: 'Quarters' }
                },
                y: {
                    stacked: true,
                    title: { display: true, text: 'Expenses / Revenue ($M)' },
                    min: 0
                }
            }
        })
    });

    const expenseMixPercentageFinancials = filteredFinancialRowsForChart('expenseMixPercentage', companyBaseFinancials, financialStartQuarter, financialStartYear).filter(row =>
        row.Revenue &&
        (
            row.BrokerageAndTransactionExpense !== undefined ||
            row.TechnologyAndDevelopmentExpense !== undefined ||
            row.OperationsExpense !== undefined ||
            row.GeneralAndAdministrativeExpense !== undefined ||
            row.Marketing !== undefined ||
            row.ProvisionForCreditLosses !== undefined
        )
    );

    createChart(expense_mix_percentage, {
        type: 'bar',
        data: {
            labels: expenseMixPercentageFinancials.map(row => row.Quarter),
            datasets: expenseMixKeys.map(([key, label], index) => ({
                label,
                data: expenseMixPercentageFinancials.map(row => {
                    const total = expenseMixKeys.reduce((sum, [expenseKey]) => sum + (row[expenseKey] || 0), 0);
                    return total ? (row[key] || 0) / total * 100 : 0;
                }),
                borderColor: chartColors[index % chartColors.length],
                backgroundColor: chartColor(index)
            }))
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true }
            },
            scales: {
                x: {
                    stacked: true,
                    title: { display: true, text: 'Quarters' }
                },
                y: {
                    stacked: true,
                    title: { display: true, text: 'Expense Mix (%)' },
                    min: 0,
                    max: 100
                }
            }
        })
    });

    const transactionRevenueFinancials = filteredFinancialRowsForChart('transactionRevenueBreakdown', companyBaseFinancials, financialStartQuarter, financialStartYear).filter(row =>
        row.TransactionRevenue !== undefined &&
        (
            row.EquitiesRevenue !== undefined ||
            row.CryptoRevenue !== undefined ||
            row.OptionsRevenue !== undefined ||
            row.EventContractsRevenue !== undefined ||
            row.OtherTransactionRevenue !== undefined
        )
    );
    const transactionRevenueKeys = [
        ['EquitiesRevenue', 'Equities'],
        ['CryptoRevenue', 'Crypto'],
        ['OptionsRevenue', 'Options'],
        ['EventContractsRevenue', 'Event Contracts'],
        ['OtherTransactionRevenue', 'Other']
    ];
    const stockPrices = averageStockPriceByPeriod(
        [...stock_prices, ...monthly_metrics],
        getChartPeriod('transactionRevenueBreakdown')
    );

    createChart(transaction_revenue_breakdown, {
        type: 'bar',
        data: {
            labels: transactionRevenueFinancials.map(row => row.Quarter),
            datasets: [
                ...transactionRevenueKeys.map(([key, label], index) => ({
                    label,
                    data: transactionRevenueFinancials.map(row => row[key] || 0),
                    borderColor: chartColors[index % chartColors.length],
                    backgroundColor: chartColor(index),
                    yAxisID: 'y'
                })),
                {
                    label: 'HOOD Stock Price',
                    type: 'line',
                    data: transactionRevenueFinancials.map(row => stockPrices[row.Quarter] ?? null),
                    borderColor: '#FFFFFF',
                    backgroundColor: 'rgba(255, 255, 255, 0.1)',
                    borderWidth: 3,
                    pointRadius: 3,
                    fill: false,
                    tension: 0.25,
                    yAxisID: 'yPrice'
                }
            ]
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true }
            },
            scales: {
                x: {
                    stacked: true,
                    title: { display: true, text: 'Quarters' }
                },
                y: {
                    stacked: true,
                    title: { display: true, text: 'Transaction Revenue ($M)' },
                    min: 0
                },
                yPrice: {
                    type: 'linear',
                    position: 'right',
                    title: { display: true, text: 'HOOD Stock Price ($)' },
                    min: 0,
                    grid: { drawOnChartArea: false }
                }
            }
        })
    });

    const transactionRevenueMixFinancials = filteredFinancialRowsForChart('transactionRevenueMixPercentage', companyBaseFinancials, financialStartQuarter, financialStartYear).filter(row =>
        row.TransactionRevenue !== undefined &&
        (
            row.EquitiesRevenue !== undefined ||
            row.CryptoRevenue !== undefined ||
            row.OptionsRevenue !== undefined ||
            row.EventContractsRevenue !== undefined ||
            row.OtherTransactionRevenue !== undefined
        )
    );
    const stockPricesForMix = averageStockPriceByPeriod(
        [...stock_prices, ...monthly_metrics],
        getChartPeriod('transactionRevenueMixPercentage')
    );

    createChart(transaction_revenue_mix_percentage, {
        type: 'bar',
        data: {
            labels: transactionRevenueMixFinancials.map(row => row.Quarter),
            datasets: [
                ...transactionRevenueKeys.map(([key, label], index) => ({
                    label,
                    data: transactionRevenueMixFinancials.map(row => {
                        const total = transactionRevenueKeys.reduce((sum, [transactionKey]) => sum + (row[transactionKey] || 0), 0);
                        return total ? (row[key] || 0) / total * 100 : 0;
                    }),
                    borderColor: chartColors[index % chartColors.length],
                    backgroundColor: chartColor(index),
                    yAxisID: 'y'
                })),
                {
                    label: 'HOOD Stock Price',
                    type: 'line',
                    data: transactionRevenueMixFinancials.map(row => stockPricesForMix[row.Quarter] ?? null),
                    borderColor: '#FFFFFF',
                    backgroundColor: 'rgba(255, 255, 255, 0.1)',
                    borderWidth: 3,
                    pointRadius: 3,
                    fill: false,
                    tension: 0.25,
                    yAxisID: 'yPrice'
                }
            ]
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true }
            },
            scales: {
                x: {
                    stacked: true,
                    title: { display: true, text: 'Quarters' }
                },
                y: {
                    stacked: true,
                    title: { display: true, text: 'Transaction Revenue Mix (%)' },
                    min: 0,
                    max: 100
                },
                yPrice: {
                    type: 'linear',
                    position: 'right',
                    title: { display: true, text: 'HOOD Stock Price ($)' },
                    min: 0,
                    grid: { drawOnChartArea: false }
                }
            }
        })
    });

    const revenueMixFinancials = filteredFinancialRowsForChart('revenueMix', companyBaseFinancials, financialStartQuarter, financialStartYear);
    const revenueMixKeys = isRobinhood
        ? [
            ['TransactionRevenue', 'Transaction Revenue'],
            ['NetInterestRevenue', 'Net Interest'],
            ['OtherRevenue', 'Other']
        ]
        : selectedCompany === 'Nike'
            ? [
                ['NorthAmericaRevenue', 'North America'],
                ['EMEARevenue', 'EMEA'],
                ['GreaterChinaRevenue', 'Greater China'],
                ['AsiaPacificLatinAmericaRevenue', 'Asia Pacific & Latin America'],
                ['OtherRegionalRevenue', 'Other / Converse']
            ]
            : [
                ['CompanyOperatedStoresRevenue', 'Company Operated Stores'],
                ['LicensedStoresRevenue', 'Licensed Stores'],
                ['ChannelDevelopmentSegmentRevenue', 'Channel Development'],
                ['OtherRevenue', 'Other']
            ];

    createChart(revenue_mix, {
        type: 'bar',
        data: {
            labels: revenueMixFinancials.map(row => row.Quarter),
            datasets: revenueMixKeys.map(([key, label], index) => ({
                label,
                data: revenueMixFinancials.map(row => row[key] || 0),
                borderColor: chartColors[index % chartColors.length],
                backgroundColor: chartColor(index)
            }))
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true }
            },
            scales: {
                x: {
                    stacked: true,
                    title: { display: true, text: 'Quarters' }
                },
                y: {
                    stacked: true,
                    title: { display: true, text: 'Revenue ($M)' },
                    min: 0
                }
            }
        })
    });

    const starbucksRevenueBreakdownFinancials = filteredFinancialRowsForChart('starbucksRevenueBreakdown', companyBaseFinancials, financialStartQuarter, financialStartYear);
    const starbucksRevenueBreakdownKeys = [
        ['CompanyOperatedStoresRevenue', 'Company Operated Stores'],
        ['LicensedStoresRevenue', 'Licensed Stores'],
        ['ChannelDevelopmentSegmentRevenue', 'Channel Development'],
        ['OtherRevenue', 'Other']
    ];

    createChart(starbucks_revenue_breakdown, {
        type: 'bar',
        data: {
            labels: starbucksRevenueBreakdownFinancials.map(row => row.Quarter),
            datasets: starbucksRevenueBreakdownKeys.map(([key, label], index) => ({
                label,
                data: starbucksRevenueBreakdownFinancials.map(row => row[key] || 0),
                borderColor: chartColors[index % chartColors.length],
                backgroundColor: chartColor(index)
            }))
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true }
            },
            scales: {
                x: {
                    stacked: true,
                    title: { display: true, text: 'Quarters' }
                },
                y: {
                    stacked: true,
                    title: { display: true, text: 'Revenue ($M)' },
                    min: 0
                }
            }
        })
    });

    if (selectedCompany === 'Starbucks') {
        const starbucksCharts = [
            ['starbucksMargins', 'percent', [
                { key: 'GrossMarginRate', label: 'Gross margin', type: 'line' },
                { key: 'OperatingMarginRate', label: 'Operating margin', type: 'line' }
            ]],
            ['starbucksGrossMarginChange', 'percent', [
                { key: 'GrossMarginRateQoQ', label: 'Q/Q' },
                { key: 'GrossMarginRateYoY', label: 'Y/Y' }
            ]],
            ['starbucksOperatingMarginChange', 'percent', [
                { key: 'OperatingMarginRateQoQ', label: 'Q/Q' },
                { key: 'OperatingMarginRateYoY', label: 'Y/Y' }
            ]],
            ['starbucksNetIncomeGrowth', 'percent', [
                { key: 'NetIncomeGrowthQoQ', label: 'Q/Q' },
                { key: 'NetIncomeGrowthYoY', label: 'Y/Y' }
            ]],
            ['starbucksOperatingIncomeAdjusted', 'millions', [
                { key: 'OperatingIncome', label: 'Operating income' },
                { key: 'OperatingIncomeExRestructuring', label: 'Operating income + restructuring' }
            ]],
            ['starbucksNetIncomeAdjusted', 'millions', [
                { key: 'NetIncome', label: 'Net income' },
                { key: 'NetIncomeExRestructuring', label: 'Net income + restructuring × tax rate' }
            ]]
        ];

        starbucksCharts.forEach(([id, unit, series]) => {
            renderStarbucksMetricChart(id, companyBaseFinancials, series, unit);
        });
    }

    const revenueMixPercentageFinancials = filteredFinancialRowsForChart('revenueMixPercentage', companyBaseFinancials, financialStartQuarter, financialStartYear);
    let selectedNikeRegionIndex = null;

    createChart(revenue_mix_percentage, {
        type: 'bar',
        data: {
            labels: revenueMixPercentageFinancials.map(row => row.Quarter),
            datasets: [
                ...revenueMixKeys.map(([key, label], index) => ({
                    label,
                    data: revenueMixPercentageFinancials.map(row => {
                        const total = revenueMixKeys.reduce((sum, [mixKey]) => sum + (row[mixKey] || 0), 0);
                        return total ? (row[key] || 0) / total * 100 : 0;
                    }),
                    borderColor: chartColors[index % chartColors.length],
                    backgroundColor: chartColor(index)
                })),
                ...(selectedCompany === 'Nike' ? [{
                    label: 'Region Trend',
                    type: 'line',
                    data: [],
                    borderColor: '#FFFFFF',
                    backgroundColor: '#FFFFFF',
                    borderWidth: 3,
                    pointRadius: 2,
                    fill: false,
                    tension: 0.25,
                    yAxisID: 'yTrend',
                    hidden: true
                }] : [])
            ]
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: {
                    display: true,
                    ...(selectedCompany === 'Nike' ? {
                        labels: { filter: item => item.datasetIndex < revenueMixKeys.length },
                        onClick: (_event, item, legend) => {
                            const chart = legend.chart;
                            selectedNikeRegionIndex = selectedNikeRegionIndex === item.datasetIndex ? null : item.datasetIndex;

                            revenueMixKeys.forEach((_, index) => {
                                chart.setDatasetVisibility(index, selectedNikeRegionIndex === null || index === selectedNikeRegionIndex);
                            });

                            const trendIndex = revenueMixKeys.length;
                            const trend = chart.data.datasets[trendIndex];
                            trend.data = selectedNikeRegionIndex === null ? [] : chart.data.datasets[selectedNikeRegionIndex].data;
                            trend.label = selectedNikeRegionIndex === null ? 'Region Trend' : `${revenueMixKeys[selectedNikeRegionIndex][1]} Trend`;
                            chart.setDatasetVisibility(trendIndex, selectedNikeRegionIndex !== null);
                            chart.update();
                        }
                    } : {})
                }
            },
            scales: {
                x: {
                    stacked: true,
                    title: { display: true, text: 'Quarters' }
                },
                y: {
                    stacked: true,
                    title: { display: true, text: 'Revenue Mix (%)' },
                    min: 0,
                    max: 100
                },
                ...(selectedCompany === 'Nike' ? {
                    yTrend: {
                        type: 'linear',
                        display: false,
                        min: 0,
                        max: 100
                    }
                } : {})
            }
        })
    });

    const nikeChannelMixKeys = [
        ['WholesaleRevenue', 'Wholesale'],
        ['DirectToConsumerRevenue', 'DTC']
    ];
    const nikeChannelMixFinancials = filteredFinancialRowsForChart('nikeChannelMix', companyBaseFinancials, financialStartQuarter, financialStartYear).filter(row =>
        nikeChannelMixKeys.some(([key]) => row[key] !== undefined && row[key] !== 0)
    );

    createChart(nike_channel_mix, {
        type: 'bar',
        data: {
            labels: nikeChannelMixFinancials.map(row => row.Quarter),
            datasets: nikeChannelMixKeys.map(([key, label], index) => ({
                label,
                data: nikeChannelMixFinancials.map(row => row[key] || 0),
                borderColor: chartColors[index % chartColors.length],
                backgroundColor: chartColor(index)
            }))
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true }
            },
            scales: {
                x: {
                    stacked: true,
                    title: { display: true, text: 'Quarters' }
                },
                y: {
                    stacked: true,
                    title: { display: true, text: 'Revenue ($M)' },
                    min: 0
                }
            }
        })
    });

    const nikeChannelMixPercentageFinancials = filteredFinancialRowsForChart('nikeChannelMixPercentage', companyBaseFinancials, financialStartQuarter, financialStartYear).filter(row =>
        nikeChannelMixKeys.some(([key]) => row[key] !== undefined && row[key] !== 0)
    );

    createChart(nike_channel_mix_percentage, {
        type: 'bar',
        data: {
            labels: nikeChannelMixPercentageFinancials.map(row => row.Quarter),
            datasets: nikeChannelMixKeys.map(([key, label], index) => ({
                label,
                data: nikeChannelMixPercentageFinancials.map(row => {
                    const total = nikeChannelMixKeys.reduce((sum, [channelKey]) => sum + (row[channelKey] || 0), 0);
                    return total ? (row[key] || 0) / total * 100 : 0;
                }),
                borderColor: chartColors[index % chartColors.length],
                backgroundColor: chartColor(index)
            }))
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true }
            },
            scales: {
                x: {
                    stacked: true,
                    title: { display: true, text: 'Quarters' }
                },
                y: {
                    stacked: true,
                    title: { display: true, text: 'Channel Mix (%)' },
                    min: 0,
                    max: 100
                }
            }
        })
    });

    const nikeProductMixKeys = [
        ['FootwearRevenue', 'Footwear'],
        ['ApparelRevenue', 'Apparel'],
        ['EquipmentRevenue', 'Equipment'],
        ['OtherRevenue', 'Other']
    ];
    const nikeProductMixFinancials = filteredFinancialRowsForChart('nikeProductMix', companyBaseFinancials, financialStartQuarter, financialStartYear).filter(row =>
        nikeProductMixKeys.some(([key]) => row[key] !== undefined && row[key] !== 0)
    );
    const nikeProductMixPercentageFinancials = filteredFinancialRowsForChart('nikeProductMixPercentage', companyBaseFinancials, financialStartQuarter, financialStartYear).filter(row =>
        nikeProductMixKeys.some(([key]) => row[key] !== undefined && row[key] !== 0)
    );

    renderStackedMixChart(nike_product_mix, nikeProductMixFinancials, nikeProductMixKeys, 'Revenue ($M)');
    renderStackedMixChart(nike_product_mix_percentage, nikeProductMixPercentageFinancials, nikeProductMixKeys, 'Product Mix (%)', true);

    const nikeExpenseMixKeys = [
        ['COGS', 'COGS'],
        ['Marketing', 'Marketing'],
        ['GeneralAndAdministrativeExpense', 'G&A']
    ];
    const nikeExpenseMixFinancials = filteredFinancialRowsForChart('nikeExpenseMix', companyBaseFinancials, financialStartQuarter, financialStartYear).filter(row =>
        nikeExpenseMixKeys.some(([key]) => row[key] !== undefined && row[key] !== 0)
    );
    const nikeExpenseMixPercentageFinancials = filteredFinancialRowsForChart('nikeExpenseMixPercentage', companyBaseFinancials, financialStartQuarter, financialStartYear).filter(row =>
        nikeExpenseMixKeys.some(([key]) => row[key] !== undefined && row[key] !== 0)
    );

    renderStackedMixChart(nike_expense_mix, nikeExpenseMixFinancials, nikeExpenseMixKeys, 'Expenses ($M)');
    renderStackedMixChart(nike_expense_mix_percentage, nikeExpenseMixPercentageFinancials, nikeExpenseMixKeys, 'Expense Mix (%)', true);

    const nikeRevenueVsExpensesFinancials = filteredFinancialRowsForChart('nikeRevenueVsExpenses', companyBaseFinancials, financialStartQuarter, financialStartYear).filter(row =>
        row.Revenue !== undefined && row.COGS !== undefined && row.OperatingExpenses !== undefined
    );

    createChart(nike_revenue_vs_expenses, {
        type: 'line',
        data: {
            labels: nikeRevenueVsExpensesFinancials.map(row => row.Quarter),
            datasets: [
                {
                    label: 'Revenue ($M)',
                    data: nikeRevenueVsExpensesFinancials.map(row => row.Revenue),
                    borderColor: '#00C805',
                    backgroundColor: '#00C805',
                    borderWidth: 3,
                    pointRadius: 2,
                    fill: false,
                    tension: 0.3
                },
                {
                    label: 'Total Expenses (COGS + OpEx) ($M)',
                    data: nikeRevenueVsExpensesFinancials.map(row => row.COGS + row.OperatingExpenses),
                    borderColor: '#E45756',
                    backgroundColor: '#E45756',
                    borderWidth: 3,
                    pointRadius: 2,
                    fill: false,
                    tension: 0.3
                }
            ]
        },
        options: withDarkChartDefaults({
            scales: {
                x: { title: { display: true, text: 'Quarters' } },
                y: { title: { display: true, text: 'USD millions' }, min: 0 }
            }
        })
    });

    const netInterestKeys = [
        ['MarginInterestRevenue', 'Margin Interest'],
        ['InterestOnCashRevenue', 'Cash Interest'],
        ['CashSweepRevenue', 'Cash Sweep'],
        ['InterestOnCorporateCashRevenue', 'Corporate Cash'],
        ['InterestOnCreditCardsRevenue', 'Credit Cards'],
        ['SecuritiesLendingRevenue', 'Securities Lending'],
        ['OtherNetInterestRevenue', 'Other Net Interest'],
        ['InterestExpensesRelatedToCreditFacilities', 'Credit Facility Expense']
    ];
    const netInterestBreakdownFinancials = filteredFinancialRowsForChart('netInterestBreakdown', companyBaseFinancials, financialStartQuarter, financialStartYear).filter(row =>
        row.NetInterestRevenue !== undefined &&
        netInterestKeys.some(([key]) => row[key] !== undefined)
    );

    createChart(net_interest_breakdown, {
        type: 'bar',
        data: {
            labels: netInterestBreakdownFinancials.map(row => row.Quarter),
            datasets: netInterestKeys.map(([key, label], index) => ({
                label,
                data: netInterestBreakdownFinancials.map(row => row[key] || 0),
                borderColor: chartColors[index % chartColors.length],
                backgroundColor: chartColor(index)
            }))
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: false }
            },
            scales: {
                x: {
                    stacked: true,
                    title: { display: true, text: 'Quarters' }
                },
                y: {
                    stacked: true,
                    title: { display: true, text: 'Net Interest Revenue ($M)' }
                }
            }
        })
    });

    const netInterestMixFinancials = filteredFinancialRowsForChart('netInterestMixPercentage', companyBaseFinancials, financialStartQuarter, financialStartYear).filter(row =>
        row.NetInterestRevenue !== undefined &&
        netInterestKeys.some(([key]) => row[key] !== undefined)
    );
    const positiveNetInterestKeys = netInterestKeys.filter(([key]) => key !== 'InterestExpensesRelatedToCreditFacilities');

    createChart(net_interest_mix_percentage, {
        type: 'bar',
        data: {
            labels: netInterestMixFinancials.map(row => row.Quarter),
            datasets: positiveNetInterestKeys.map(([key, label], index) => ({
                label,
                data: netInterestMixFinancials.map(row => {
                    const total = positiveNetInterestKeys.reduce((sum, [interestKey]) => sum + (row[interestKey] || 0), 0);
                    return total ? (row[key] || 0) / total * 100 : 0;
                }),
                borderColor: chartColors[index % chartColors.length],
                backgroundColor: chartColor(index)
            }))
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: false }
            },
            scales: {
                x: {
                    stacked: true,
                    title: { display: true, text: 'Quarters' }
                },
                y: {
                    stacked: true,
                    title: { display: true, text: 'Net Interest Mix (%)' },
                    min: 0,
                    max: 100
                }
            }
        })
    });

    const revenuePlatformFinancials = filteredFinancialRowsForChart('revenuePlatformAssets', companyBaseFinancials, financialStartQuarter, financialStartYear).filter(row =>
        row.Revenue !== undefined &&
        row.TotalPlatform !== undefined &&
        row.TotalCustomers !== undefined
    );

    createChart(revenue_platform_assets, {
        type: 'bar',
        data: {
            labels: revenuePlatformFinancials.map(row => row.Quarter),
            datasets: [
                {
                    label: 'Revenue ($M)',
                    data: revenuePlatformFinancials.map(row => row.Revenue),
                    backgroundColor: 'hsla(220, 85%, 45%, 0.7)',
                    borderColor: 'hsl(220, 85%, 45%)',
                    yAxisID: 'yRevenue'
                },
                {
                    label: 'Platform Assets ($B)',
                    data: revenuePlatformFinancials.map(row => row.TotalPlatform),
                    type: 'line',
                    borderColor: '#00C805',
                    backgroundColor: 'rgba(0, 200, 5, 0.1)',
                    fill: false,
                    tension: 0.3,
                    yAxisID: 'yAssets'
                }
            ]
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true }
            },
            scales: {
                yRevenue: {
                    type: 'linear',
                    position: 'left',
                    title: { display: true, text: 'Revenue ($M)' },
                    min: 0
                },
                yAssets: {
                    type: 'linear',
                    position: 'right',
                    title: { display: true, text: 'Platform Assets ($B)' },
                    min: 0,
                    grid: { drawOnChartArea: false }
                }
            }
        })
    });

    const cryptoRevenueAssetsFinancials = filteredFinancialRowsForChart('cryptoRevenueAssets', companyBaseFinancials, financialStartQuarter, financialStartYear).filter(row =>
        row.CryptoRevenue !== undefined &&
        row.Cryptocurrencies !== undefined
    );

    createChart(crypto_revenue_assets, {
        type: 'bar',
        data: {
            labels: cryptoRevenueAssetsFinancials.map(row => row.Quarter),
            datasets: [
                {
                    label: 'Crypto Revenue ($M)',
                    data: cryptoRevenueAssetsFinancials.map(row => row.CryptoRevenue),
                    backgroundColor: 'hsla(220, 85%, 45%, 0.7)',
                    borderColor: 'hsl(220, 85%, 45%)',
                    yAxisID: 'yRevenue'
                },
                {
                    label: 'Crypto Assets ($B)',
                    data: cryptoRevenueAssetsFinancials.map(row => row.Cryptocurrencies),
                    type: 'line',
                    borderColor: '#00C805',
                    backgroundColor: 'rgba(0, 200, 5, 0.1)',
                    fill: false,
                    tension: 0.3,
                    yAxisID: 'yAssets'
                }
            ]
        },
        options: withDarkChartDefaults({
            plugins: {
                legend: { display: true }
            },
            scales: {
                yRevenue: {
                    type: 'linear',
                    position: 'left',
                    title: { display: true, text: 'Crypto Revenue ($M)' },
                    min: 0
                },
                yAssets: {
                    type: 'linear',
                    position: 'right',
                    title: { display: true, text: 'Crypto Assets ($B)' },
                    min: 0,
                    grid: { drawOnChartArea: false }
                }
            }
        })
    });

    const platformAssetsPerCustomerFinancials = filteredFinancialRowsForChart('platformAssetsPerCustomer', companyBaseFinancials, financialStartQuarter, financialStartYear).filter(row =>
        row.TotalPlatform !== undefined &&
        row.TotalCustomers !== undefined
    );

    createChart(platform_assets_per_customer, {
        type: 'line',
        data: {
            labels: platformAssetsPerCustomerFinancials.map(row => row.Quarter),
            datasets: [
                greenLineDataset(
                    'Platform Assets per Funded Customer ($)',
                    platformAssetsPerCustomerFinancials.map(row => row.TotalPlatform / row.TotalCustomers * 1000000)
                )
            ]
        },
        options: withDarkChartDefaults({
            scales: {
                y: {
                    title: { display: true, text: 'Platform Assets per Customer ($)' },
                    min: 0
                }
            }
        })
    });

    const goldSubscriberFinancials = filteredFinancialRowsForChart('goldSubscribers', companyBaseFinancials, 'Q322', '2022');

    createChart(gold_subscribers, {
        type: 'line',
        data: {
        labels: goldSubscriberFinancials.map(row => row.Quarter),
            datasets: [
                greenLineDataset(
                    'Gold Subscribers (M)',
                    goldSubscriberFinancials.map(row => row.Gold || 0)
                )
            ]
        },
        options: withDarkChartDefaults({
        scales: {
            y: {
                beginAtZero: false
            }
        },
        plugins: {
            descriptions: [
                { index: 6, text: '' }, // gold credit card + ira match
                { index: 14, text: '' }, // platinum credit cards
                { index: 13, text: '' }, // sage mortgage loans
                { index: 10, text: '' }  // AI Insights + Robinhood strategies
            ]
        }
        }),
        plugins: [verticalLinePlugin]
    });

    const goldShareFinancials = filteredFinancialRowsForChart('goldShare', companyBaseFinancials, 'Q322', '2022');

    createChart(gold_share, {
        type: 'line',
        data: {
            labels: goldShareFinancials.map(row => row.Quarter),
            datasets: [
                greenLineDataset(
                    'Gold Share of Total Customers (%)',
                    goldShareFinancials.map(row => (row.Gold / row.TotalCustomers) * 100)
                )
            ]
        },
        options: withDarkChartDefaults({
            scales: {
                y: {
                    beginAtZero: false,
                    min: 0,
                    max: 20
                }
            }
        })
    });

    const creditCardFinancials = filteredFinancialRowsForChart('creditCardProvisions', companyBaseFinancials, 'Q423', '2023');

    createChart(credit_card_provisions, {
        type: 'bar',
        data: {
            labels: creditCardFinancials.map(row => row.Quarter),
            datasets: [
                {
                    label: 'Credit Card Provisions ($M)',
                    data: creditCardFinancials.map(row => row.ProvisionForCreditCardLosses),
                    borderColor: '#00C805',
                    backgroundColor: 'rgba(0, 200, 5)',
                    fill: false,
                    tension: 0.3
                },
                {
                    label: 'Write-offs ($M)',
                    data: creditCardFinancials.map(row => row.CreditCardWriteOffs),
                    borderColor: '#FF0000',
                    backgroundColor: 'rgba(255, 0, 0)',
                    fill: false,
                    tension: 0.3
                }
        ]
        },
        options: withDarkChartDefaults()
    })
    
    const strategiesMilestones = monthly_metrics.filter(row => Number.isFinite(row.StrategiesAUM));
    createChart(ctxBanking, {
        type: 'bar',
        data: {
            labels: strategiesMilestones.map(row => row.Month),
            datasets: [{
                label: 'Robinhood Strategies AUM',
                data: strategiesMilestones.map(row => row.StrategiesAUM),
                borderColor: '#00C805',
                tension: 0.3,
                fill: true,
                backgroundColor: 'rgba(0, 200, 5)'
            }]
        },
        options: withDarkChartDefaults({
            plugins: { legend: { display: false } },
            scales: {
                y: { grid: { color: '#333' } },
                x: { grid: { display: false } }
            }
        })
    });

    const bankingMilestones = monthly_metrics.flatMap(row => [
        ...(Number.isFinite(row.BankingAUMEarlier) ? [{ label: `${row.Month} early`, value: row.BankingAUMEarlier }] : []),
        ...(Number.isFinite(row.BankingAUM) ? [{ label: row.Month, value: row.BankingAUM }] : [])
    ]);
    createChart(ctxBankingAUM, {
        type: 'bar',
        data: {
            labels: bankingMilestones.map(row => row.label),
            datasets: [{
                label: 'Robinhood Banking AUM',
                data: bankingMilestones.map(row => row.value),
                borderColor: '#00C805',
                tension: 0.3,
                fill: true,
                backgroundColor: 'rgba(0, 200, 5)'
            }]
        },
        options: withDarkChartDefaults({
            plugins: { legend: { display: false } },
            scales: {
                y: { grid: { color: '#333' } },
                x: { grid: { display: false } }
            }
        })
    });

    createChart(ctxGrowth, {
        type: 'bar',
        data: {
            labels: ['4/25', '9/25', '2/26', '4/26', '6/26'], 
            datasets: [{
                label: 'EU/UK M/M % Change',
                data: [150, 750, 750, 1000, 1100],
                backgroundColor: '#00C805',
                borderRadius: 5
            }]
        },
        options: withDarkChartDefaults({
            plugins: { legend: { display: false } },
            scales: {
                y: { grid: { color: '#333' }, beginAtZero: true },
                x: { grid: { display: false } }
            }
        })
    });

    activeRenderChartId = null;
}

setupChartContainers();
setupNavigationMenu();
setupRobinhoodSections();
setupChartPeriodControls();
setupCompanyTabs();
setupSafeBulkersTabs();
setupViewTabs();
setupMetaTabs();
loadHomeCompanyCards();
loadSafeBulkersHomeCard();
loadJson('./data/robinhood_metrics.json').then(loadTransactionVolumePreview).catch(showDashboardError);
loadRotheraSnapshot().catch(showDashboardError);
loadChainPreview();
updateTopNavigation();
updateCompanyVisibility();
updateViewVisibility();
