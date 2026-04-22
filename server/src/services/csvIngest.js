import { parse } from 'csv-parse/sync';

function inferType(value) {
  if (value === null || value === undefined || value === '') return 'unknown';
  const s = String(value).trim();
  if (/^-?\d+(\.\d+)?$/.test(s)) return 'number';
  if (!Number.isNaN(Date.parse(s)) && /^\d{4}-\d{2}-\d{2}/.test(s)) return 'date';
  return 'string';
}

function mergeTypes(a, b) {
  if (a === b) return a;
  if (a === 'unknown') return b;
  if (b === 'unknown') return a;
  return 'string';
}

export function parseCsvBuffer(buffer, filename) {
  const text = buffer.toString('utf8');
  const records = parse(text, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
  });

  if (!records.length) {
    return { filename, columns: [], rows: [], rowCount: 0 };
  }

  const headerKeys = Object.keys(records[0]);
  const typeAcc = Object.fromEntries(headerKeys.map((k) => [k, 'unknown']));

  for (const row of records) {
    for (const key of headerKeys) {
      typeAcc[key] = mergeTypes(typeAcc[key], inferType(row[key]));
    }
  }

  const columns = headerKeys.map((name) => ({
    name,
    type: typeAcc[name],
  }));

  const rows = records.map((row) => {
    const out = {};
    for (const col of columns) {
      let v = row[col.name];
      if (col.type === 'number' && v !== '' && v != null) {
        v = Number(v);
      }
      out[col.name] = v === '' ? null : v;
    }
    return out;
  });

  return {
    filename,
    columns,
    rows,
    rowCount: rows.length,
  };
}
