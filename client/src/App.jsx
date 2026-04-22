import { useCallback, useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  LineChart,
  Line,
} from 'recharts';

const api = (path, opts = {}) =>
  fetch(path, {
    headers: { Accept: 'application/json', ...(opts.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }) },
    ...opts,
  }).then(async (r) => {
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || r.statusText);
    return data;
  });

function formatCell(v) {
  if (v == null) return '—';
  if (typeof v === 'number' && Number.isFinite(v)) {
    return Number.isInteger(v) ? String(v) : v.toFixed(2);
  }
  return String(v);
}

export default function App() {
  const [datasets, setDatasets] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [datasetMeta, setDatasetMeta] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [question, setQuestion] = useState('');
  const [loadingAsk, setLoadingAsk] = useState(false);
  const [answer, setAnswer] = useState(null);
  const [error, setError] = useState(null);
  const [resultView, setResultView] = useState('chart');

  const loadList = useCallback(() => {
    api('/api/datasets')
      .then(setDatasets)
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    if (!selectedId) {
      setDatasetMeta(null);
      return;
    }
    api(`/api/datasets/${selectedId}`)
      .then(setDatasetMeta)
      .catch((e) => setError(e.message));
  }, [selectedId]);

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const created = await api('/api/datasets/upload', { method: 'POST', body: fd });
      setSelectedId(created.id);
      loadList();
      setAnswer(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const onAsk = async (e) => {
    e.preventDefault();
    if (!selectedId || !question.trim()) return;
    setLoadingAsk(true);
    setError(null);
    setAnswer(null);
    try {
      const res = await api(`/api/datasets/${selectedId}/ask`, {
        method: 'POST',
        body: JSON.stringify({ question: question.trim() }),
      });
      if (!res.ok) {
        setError(res.error || 'Could not answer');
        setAnswer(res);
      } else {
        setAnswer(res);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingAsk(false);
    }
  };

  const chartPayload = answer?.ok && answer?.result?.kind === 'chart' ? answer.result : null;
  const tablePayload =
    answer?.ok && answer?.result?.kind === 'table' ? answer.result : chartPayload?.table;

  const hasChart = Boolean(
    chartPayload?.chartData?.length &&
      chartPayload.chartData.some((d) => d.value != null && d.value !== ''),
  );
  const hasTable = Boolean(tablePayload?.columns?.length);

  useEffect(() => {
    if (!answer?.ok) return;
    if (hasChart) setResultView('chart');
    else if (hasTable) setResultView('table');
  }, [answer, hasChart, hasTable]);

  const resultsTitle =
    chartPayload?.title || tablePayload?.title || 'Results';
  const resultsSummary = answer?.notes || answer?.plan?.notes || null;

  return (
    <div style={styles.layout}>
      <header style={styles.header}>
        <div>
          <h1 style={styles.h1}>Shipment QA</h1>
          <p style={styles.sub}>Upload shipment CSVs and ask questions in plain English.</p>
        </div>
        <span style={styles.badge}>Prototype</span>
      </header>

      <div style={styles.grid}>
        <aside style={styles.panel}>
          <h2 style={styles.h2}>Data</h2>
          <label style={styles.upload}>
            <input type="file" accept=".csv,text/csv" onChange={onFile} disabled={uploading} style={{ display: 'none' }} />
            {uploading ? 'Uploading…' : 'Upload CSV'}
          </label>

          <ul style={styles.list}>
            {datasets.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(d.id);
                    setAnswer(null);
                  }}
                  style={{
                    ...styles.dsBtn,
                    ...(selectedId === d.id ? styles.dsBtnActive : {}),
                  }}
                >
                  <span style={styles.dsName}>{d.filename}</span>
                  <span style={styles.dsMeta}>{d.rowCount} rows</span>
                </button>
              </li>
            ))}
          </ul>

          {datasetMeta && (
            <div style={styles.preview}>
              <div style={styles.previewTitle}>Columns</div>
              <div style={styles.chips}>
                {datasetMeta.columns?.map((c) => (
                  <span key={c.name} style={styles.chip}>
                    {c.name}
                    <small style={styles.chipType}>{c.type}</small>
                  </span>
                ))}
              </div>
            </div>
          )}
        </aside>

        <main style={styles.main}>
          <h2 style={styles.h2}>Ask a question</h2>
          <form onSubmit={onAsk} style={styles.form}>
            <textarea
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder='e.g. "Which routes had the most delays last month?"'
              rows={3}
              style={styles.textarea}
              disabled={!selectedId || loadingAsk}
            />
            <button type="submit" disabled={!selectedId || loadingAsk || !question.trim()} style={styles.primary}>
              {loadingAsk ? 'Thinking…' : 'Run query'}
            </button>
          </form>

          {error && (
            <div style={styles.alert}>
              {error}
            </div>
          )}

          {answer?.ok && (hasChart || hasTable) && (
            <section style={styles.resultsCard} aria-label="Query results">
              <div style={styles.resultsCardHeader}>
                <h3 style={styles.resultsCardTitle}>{resultsTitle}</h3>
                {resultsSummary && <p style={styles.resultsCardSummary}>{resultsSummary}</p>}
              </div>

              {hasChart && hasTable && (
                <div style={styles.tabs} role="tablist" aria-label="Result view">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={resultView === 'chart'}
                    style={{ ...styles.tab, ...(resultView === 'chart' ? styles.tabActive : {}) }}
                    onClick={() => setResultView('chart')}
                  >
                    Chart
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={resultView === 'table'}
                    style={{ ...styles.tab, ...(resultView === 'table' ? styles.tabActive : {}) }}
                    onClick={() => setResultView('table')}
                  >
                    Table
                  </button>
                </div>
              )}

              {hasChart && resultView === 'chart' && (
                <div style={styles.chartPanel}>
                  <div style={{ width: '100%', height: 340 }}>
                    <ResponsiveContainer>
                      {chartPayload.chartType === 'line' ? (
                        <LineChart data={chartPayload.chartData} margin={{ top: 8, right: 16, left: 8, bottom: 72 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                          <XAxis dataKey="name" tick={{ fill: 'var(--muted)', fontSize: 11 }} angle={-35} textAnchor="end" height={80} />
                          <YAxis tick={{ fill: 'var(--muted)', fontSize: 11 }} />
                          <Tooltip
                            contentStyle={{ background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: 8 }}
                            labelStyle={{ color: 'var(--text)' }}
                          />
                          <Line type="monotone" dataKey="value" name={chartPayload.summaryMetric} stroke="var(--accent)" strokeWidth={2} dot={{ r: 3 }} />
                        </LineChart>
                      ) : (
                        <BarChart data={chartPayload.chartData} margin={{ top: 8, right: 16, left: 8, bottom: 72 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                          <XAxis dataKey="name" tick={{ fill: 'var(--muted)', fontSize: 11 }} angle={-35} textAnchor="end" height={80} />
                          <YAxis tick={{ fill: 'var(--muted)', fontSize: 11 }} />
                          <Tooltip
                            contentStyle={{ background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: 8 }}
                            labelStyle={{ color: 'var(--text)' }}
                          />
                          <Bar dataKey="value" name={chartPayload.summaryMetric} fill="var(--accent)" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      )}
                    </ResponsiveContainer>
                  </div>
                  <p style={styles.caption}>
                    {chartPayload.groupField} · {chartPayload.summaryMetric}
                  </p>
                </div>
              )}

              {hasTable && (resultView === 'table' || !hasChart) && (
                <div style={styles.tablePanel}>
                  <div style={styles.tableWrap}>
                    <table style={styles.table}>
                      <thead>
                        <tr>
                          {tablePayload.columns.map((c) => (
                            <th key={c} style={styles.th}>{c}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {tablePayload.rows.map((row, i) => (
                          <tr key={i}>
                            {tablePayload.columns.map((c) => (
                              <td key={c} style={styles.td}>{formatCell(row[c])}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          )}

          {answer?.ok && !hasChart && !hasTable && (
            <section style={styles.resultsCard} aria-live="polite">
              <h3 style={styles.resultsCardTitle}>{resultsTitle}</h3>
              <p style={styles.emptyHint}>
                No data to show for this question. Check date columns and filters, or try rephrasing.
              </p>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}

const styles = {
  layout: { maxWidth: 1100, margin: '0 auto', padding: '2rem 1.25rem 3rem' },
  header: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '1rem', marginBottom: '2rem' },
  h1: { margin: 0, fontSize: '1.75rem', fontWeight: 700, letterSpacing: '-0.02em' },
  sub: { margin: '0.35rem 0 0', color: 'var(--muted)', fontSize: '0.95rem' },
  badge: {
    fontSize: '0.7rem',
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
    color: 'var(--accent)',
    border: '1px solid var(--accent-dim)',
    padding: '0.35rem 0.6rem',
    borderRadius: 6,
    height: 'fit-content',
  },
  grid: { display: 'grid', gridTemplateColumns: '280px 1fr', gap: '1.5rem', alignItems: 'start' },
  panel: {
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: 12,
    padding: '1.25rem',
    position: 'sticky',
    top: '1rem',
  },
  main: {
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: 12,
    padding: '1.25rem',
    minHeight: 420,
  },
  h2: { margin: '0 0 1rem', fontSize: '1rem', fontWeight: 600, color: 'var(--muted)' },
  h3: { margin: '0 0 0.75rem', fontSize: '1.05rem', fontWeight: 600 },
  upload: {
    display: 'block',
    textAlign: 'center',
    padding: '0.65rem',
    background: 'var(--surface2)',
    border: '1px dashed var(--border)',
    borderRadius: 8,
    cursor: 'pointer',
    color: 'var(--accent)',
    fontWeight: 500,
    marginBottom: '1rem',
  },
  list: { listStyle: 'none', margin: 0, padding: 0, maxHeight: 220, overflowY: 'auto' },
  dsBtn: {
    width: '100%',
    textAlign: 'left',
    padding: '0.5rem 0.65rem',
    marginBottom: 6,
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    color: 'var(--text)',
    cursor: 'pointer',
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
  },
  dsBtnActive: { borderColor: 'var(--accent)', boxShadow: '0 0 0 1px var(--accent-dim)' },
  dsName: { fontSize: '0.85rem', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  dsMeta: { fontSize: '0.75rem', color: 'var(--muted)' },
  preview: { marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' },
  previewTitle: { fontSize: '0.75rem', color: 'var(--muted)', marginBottom: 8 },
  chips: { display: 'flex', flexWrap: 'wrap', gap: 6 },
  chip: {
    fontSize: '0.7rem',
    background: 'var(--surface2)',
    padding: '0.25rem 0.45rem',
    borderRadius: 6,
    border: '1px solid var(--border)',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
  },
  chipType: { color: 'var(--muted)', fontSize: '0.65rem' },
  form: { display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.25rem' },
  textarea: {
    resize: 'vertical',
    minHeight: 88,
    padding: '0.75rem',
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    color: 'var(--text)',
  },
  primary: {
    alignSelf: 'flex-start',
    padding: '0.55rem 1.1rem',
    borderRadius: 8,
    border: 'none',
    background: 'var(--accent)',
    color: '#0a0e12',
    fontWeight: 600,
    cursor: 'pointer',
  },
  alert: {
    padding: '0.75rem 1rem',
    borderRadius: 8,
    background: 'rgba(248,113,113,0.12)',
    border: '1px solid var(--danger)',
    color: 'var(--danger)',
    marginBottom: '1rem',
  },
  note: { color: 'var(--muted)', fontSize: '0.9rem', marginTop: 0 },
  resultsCard: {
    marginTop: '1.25rem',
    padding: '1.25rem',
    background: 'var(--bg)',
    border: '1px solid var(--border)',
    borderRadius: 12,
  },
  resultsCardHeader: { marginBottom: '1rem' },
  resultsCardTitle: { margin: 0, fontSize: '1.15rem', fontWeight: 600 },
  resultsCardSummary: { margin: '0.5rem 0 0', color: 'var(--muted)', fontSize: '0.92rem', lineHeight: 1.45 },
  tabs: {
    display: 'flex',
    gap: 8,
    marginBottom: '1rem',
    padding: 4,
    background: 'var(--surface2)',
    borderRadius: 10,
    width: 'fit-content',
  },
  tab: {
    padding: '0.45rem 1rem',
    borderRadius: 8,
    border: 'none',
    background: 'transparent',
    color: 'var(--muted)',
    fontWeight: 600,
    fontSize: '0.85rem',
    cursor: 'pointer',
  },
  tabActive: {
    background: 'var(--surface)',
    color: 'var(--text)',
    boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
  },
  chartPanel: { marginTop: 4 },
  tablePanel: { marginTop: 4 },
  caption: { fontSize: '0.8rem', color: 'var(--muted)', marginTop: '0.75rem', marginBottom: 0 },
  tableWrap: { overflowX: 'auto', borderRadius: 8, border: '1px solid var(--border)' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' },
  th: {
    textAlign: 'left',
    padding: '0.5rem 0.65rem',
    background: 'var(--surface2)',
    color: 'var(--muted)',
    fontWeight: 600,
    whiteSpace: 'nowrap',
  },
  td: { padding: '0.45rem 0.65rem', borderTop: '1px solid var(--border)' },
  emptyHint: { margin: '0.75rem 0 0', color: 'var(--muted)', fontSize: '0.92rem', lineHeight: 1.45 },
};
