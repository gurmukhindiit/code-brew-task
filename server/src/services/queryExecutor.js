const OPS = new Set(['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'contains']);
const AGG_OPS = new Set(['count', 'sum', 'avg', 'min', 'max']);

function getNum(row, field) {
  const v = row[field];
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function isoDatePrefix(s) {
  if (typeof s !== 'string') return null;
  const m = s.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

function applyFilter(row, f) {
  const { field, op, value } = f;
  if (!field || !OPS.has(op)) return true;
  const cell = row[field];
  const s = cell == null ? '' : String(cell);
  const n = getNum(row, field);
  const cellDate = isoDatePrefix(s);
  const valueDate = isoDatePrefix(String(value));

  switch (op) {
    case 'eq':
      return s === String(value);
    case 'ne':
      return s !== String(value);
    case 'contains':
      return s.toLowerCase().includes(String(value).toLowerCase());
    case 'gt':
      if (cellDate && valueDate) return cellDate > valueDate;
      return n != null && n > Number(value);
    case 'gte':
      if (cellDate && valueDate) return cellDate >= valueDate;
      return n != null && n >= Number(value);
    case 'lt':
      if (cellDate && valueDate) return cellDate < valueDate;
      return n != null && n < Number(value);
    case 'lte':
      if (cellDate && valueDate) return cellDate <= valueDate;
      return n != null && n <= Number(value);
    default:
      return true;
  }
}

function computeAgg(groupRows, agg) {
  const { op, field, as } = agg;
  const key = as || `${op}_${field || 'rows'}`;

  if (op === 'count') {
    return { key, value: groupRows.length };
  }

  const nums = groupRows.map((r) => getNum(r, field)).filter((x) => x != null);
  if (!nums.length) return { key, value: null };

  let value;
  switch (op) {
    case 'sum':
      value = nums.reduce((a, b) => a + b, 0);
      break;
    case 'avg':
      value = nums.reduce((a, b) => a + b, 0) / nums.length;
      break;
    case 'min':
      value = Math.min(...nums);
      break;
    case 'max':
      value = Math.max(...nums);
      break;
    default:
      value = null;
  }
  return { key, value };
}

export function executePlan(rows, plan) {
  if (!plan || typeof plan !== 'object') {
    return { error: 'Invalid plan' };
  }

  let filtered = [...rows];
  for (const f of plan.filters || []) {
    filtered = filtered.filter((row) => applyFilter(row, f));
  }

  const limit = Math.min(Number(plan.limit) || 100, 500);

  if (!plan.groupBy) {
    const slice = filtered.slice(0, limit);
    const columns =
      slice.length > 0
        ? Object.keys(slice[0])
        : filtered.length > 0
          ? Object.keys(filtered[0])
          : rows.length > 0
            ? Object.keys(rows[0])
            : [];
    return {
      kind: 'table',
      title: plan.title || 'Results',
      columns,
      rows: slice,
    };
  }

  const groupField = plan.groupBy;
  const groups = new Map();
  for (const row of filtered) {
    const gk = row[groupField] == null ? '' : String(row[groupField]);
    if (!groups.has(gk)) groups.set(gk, []);
    groups.get(gk).push(row);
  }

  const aggs = (plan.aggregations || []).filter((a) => a && AGG_OPS.has(a.op));
  if (!aggs.length) {
    aggs.push({ op: 'count', as: 'count' });
  }

  let tableRows = [];
  for (const [gval, grp] of groups) {
    const obj = { [groupField]: gval };
    for (const agg of aggs) {
      const { key, value } = computeAgg(grp, agg);
      obj[key] = value;
    }
    tableRows.push(obj);
  }

  const sortSpec = plan.sort?.[0];
  if (sortSpec?.field) {
    const dir = sortSpec.dir === 'asc' ? 1 : -1;
    const sf = sortSpec.field;
    tableRows.sort((a, b) => {
      const av = a[sf];
      const bv = b[sf];
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return String(av).localeCompare(String(bv)) * dir;
    });
  }

  tableRows = tableRows.slice(0, limit);

  const viz = plan.visualization || {};
  const chartType = viz.type === 'line' ? 'line' : 'bar';
  const metricKey =
    viz.yKey ||
    aggs.map((a) => (a.as || `${a.op}_${a.field || 'rows'}`)).find((k) => k !== groupField) ||
    'count';

  const chartData = tableRows.map((r) => ({
    name: String(r[groupField] ?? ''),
    value: r[metricKey],
  }));

  return {
    kind: 'chart',
    chartType,
    title: plan.title || 'Results',
    summaryMetric: metricKey,
    groupField,
    chartData,
    table: {
      columns: tableRows.length ? Object.keys(tableRows[0]) : [],
      rows: tableRows,
    },
  };
}

export function validatePlan(plan, allowedColumnNames) {
  const allowed = new Set(allowedColumnNames);
  if (plan.groupBy && !allowed.has(plan.groupBy)) {
    return `groupBy must be one of: ${[...allowed].join(', ')}`;
  }
  for (const f of plan.filters || []) {
    if (f.field && !allowed.has(f.field)) {
      return `filter field unknown: ${f.field}`;
    }
  }
  for (const a of plan.aggregations || []) {
    if (a.field && !allowed.has(a.field)) {
      return `aggregation field unknown: ${a.field}`;
    }
  }
  return null;
}
