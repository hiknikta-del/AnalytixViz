/* AnalytixViz v2.0 — друкована звітна форма (PDF / Друк через @media print + window.print()) */
(function () {
  const { useState, useEffect } = React;
  const { Icons } = window.Analytix;
  const { apiFetch, buildFilterParams, fmtNum } = window.AnalytixAPI;

  function corrBg(r) {
    if (r === null || r === undefined) return '#f8fafc';
    if (r >= 0.7) return '#c7d2fe';
    if (r >= 0.35) return '#e0e7ff';
    if (r <= -0.7) return '#fecdd3';
    if (r <= -0.35) return '#ffe4e6';
    return '#f8fafc';
  }

  window.Analytix.PrintReportModal = function PrintReportModal({
    open,
    onClose,
    dataset,
    user,
    appliedFilters,
    currentChartSnapshot,
  }) {
    const [stats, setStats] = useState(null);
    const [chartPng, setChartPng] = useState('');
    const [chartTitle, setChartTitle] = useState('');
    const [chartMeta, setChartMeta] = useState(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
      if (!open || !dataset) {
        document.body.classList.remove('printing-report');
        return;
      }
      document.body.classList.add('printing-report');
      let cancelled = false;

      const prepare = async () => {
        setLoading(true);
        setChartPng('');
        try {
          const qs = buildFilterParams(appliedFilters.search, appliedFilters.eq, {}).toString();
          const st = await apiFetch('/api/datasets/' + dataset.id + '/stats' + (qs ? '?' + qs : ''));
          if (cancelled) return;
          setStats(st);

          let payload = currentChartSnapshot;
          if (!payload || !payload.data) {
            const numCols = dataset.columns.filter((c) => c.type === 'numeric');
            const catOrDate = dataset.columns.filter((c) => c.type !== 'numeric');
            if (catOrDate.length && numCols.length) {
              const p = buildFilterParams(appliedFilters.search, appliedFilters.eq, {});
              p.set('chart_type', catOrDate.some((c) => c.type === 'date') ? 'line' : 'bar');
              p.set('x', catOrDate[0].name);
              p.set('y', numCols[0].name);
              p.set('agg', 'sum');
              const cd = await apiFetch('/api/datasets/' + dataset.id + '/analyze?' + p.toString());
              payload = { title: numCols[0].name + ' за ' + catOrDate[0].name, data: cd, donut: true };
            } else {
              payload = { title: 'Кореляційна матриця (Пірсон)', data: { chart_type: 'heatmap', correlation: st.correlation } };
            }
          }

          if (cancelled) return;
          setChartTitle(payload.title || 'Аналітичний графік');
          setChartMeta(payload.data || null);

          if (payload.data) {
            const png = await window.AnalytixCharts.renderLightPrintPng(payload.data, {
              title: payload.title,
              donut: payload.donut !== undefined ? payload.donut : true,
              width: 920,
              height: 400,
            });
            if (!cancelled) setChartPng(png);
          }
        } catch (err) {
          console.error('Report prepare error:', err);
        } finally {
          if (!cancelled) setLoading(false);
        }
      };

      prepare();
      return () => {
        cancelled = true;
        document.body.classList.remove('printing-report');
      };
    }, [open, dataset?.id]);

    if (!open || !dataset) return null;

    const numRows = stats ? Object.entries(stats.numeric_stats || {}) : [];
    const totalOutliers = numRows.reduce((acc, [, s]) => acc + (s.outliers_count || 0), 0);
    const corrFields = stats?.correlation?.fields || [];
    const corrMatrix = stats?.correlation?.matrix || [];
    const generatedAt = new Date().toLocaleString('uk-UA', {
      year: 'numeric',
      month: 'long',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    const authorLabel = user ? user.username + ' (' + user.role + ')' : 'Гість (публічний перегляд)';
    const filterSummary = [
      appliedFilters.search ? 'Пошук: «' + appliedFilters.search + '»' : '',
      ...Object.entries(appliedFilters.eq || {})
        .filter(([, v]) => v)
        .map(([k, v]) => k + ' = «' + v + '»'),
    ].filter(Boolean);

    return (
      <div id="print-modal-root" className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm overflow-y-auto p-3 sm:p-6">
        <div className="max-w-4xl mx-auto mb-3 flex items-center justify-between gap-2 no-print">
          <div className="text-white text-sm font-semibold">
            Попередній перегляд звіту (формат A4)
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white shadow-lg"
            >
              <Icons.Printer className="w-4 h-4" />
              Друкувати / Зберегти PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs sm:text-sm font-medium rounded-xl bg-white/15 hover:bg-white/25 text-white"
            >
              <Icons.Close className="w-4 h-4" />
              Закрити
            </button>
          </div>
        </div>

        <article
          id="printable-report"
          className="max-w-4xl mx-auto bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 p-6 sm:p-10 space-y-6"
        >
          {/* Шапка звіту */}
          <header className="border-b-2 border-slate-900 pb-4 flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-widest text-indigo-700">
                AnalytixViz v2.0 · Аналітичний звіт
              </div>
              <h1 className="text-2xl font-extrabold text-slate-900 mt-1">{dataset.name}</h1>
              {dataset.description && (
                <p className="text-xs text-slate-600 mt-1 max-w-2xl">{dataset.description}</p>
              )}
            </div>
            <div className="text-xs text-slate-600 space-y-1 text-left sm:text-right">
              <div><b>Дата формування:</b> {generatedAt}</div>
              <div><b>Сформував:</b> {authorLabel}</div>
              <div><b>Власник набору:</b> {dataset.owner_name} ({dataset.is_public ? 'публічний' : 'приватний'})</div>
            </div>
          </header>

          {filterSummary.length > 0 && (
            <div className="text-xs bg-indigo-50 border border-indigo-200 text-indigo-900 rounded-lg px-3.5 py-2">
              <b>Застосовані фільтри:</b> {filterSummary.join(' · ')}
            </div>
          )}

          {loading ? (
            <div className="py-16 text-center text-sm text-slate-500">
              Підготовка статистики та графіка високої роздільності…
            </div>
          ) : (
            <>
              {/* KPI картки */}
              <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 print-avoid-break">
                <div className="border border-slate-200 rounded-xl p-3 bg-slate-50">
                  <div className="text-[10px] uppercase font-bold text-slate-500">Рядків у звіті</div>
                  <div className="text-xl font-extrabold text-slate-900 mt-1">
                    {stats ? fmtNum(stats.row_count, 0) : '—'}
                  </div>
                  <div className="text-[10px] text-slate-500">із {dataset.row_count} у наборі</div>
                </div>
                <div className="border border-slate-200 rounded-xl p-3 bg-slate-50">
                  <div className="text-[10px] uppercase font-bold text-slate-500">Полів (атрибутів)</div>
                  <div className="text-xl font-extrabold text-slate-900 mt-1">{dataset.columns.length}</div>
                  <div className="text-[10px] text-slate-500">{numRows.length} числових</div>
                </div>
                <div className="border border-slate-200 rounded-xl p-3 bg-slate-50">
                  <div className="text-[10px] uppercase font-bold text-slate-500">Викиди (IQR)</div>
                  <div className="text-xl font-extrabold text-amber-700 mt-1">{totalOutliers}</div>
                  <div className="text-[10px] text-slate-500">правило Тьюкі 1.5·IQR</div>
                </div>
                <div className="border border-slate-200 rounded-xl p-3 bg-slate-50">
                  <div className="text-[10px] uppercase font-bold text-slate-500">Тип джерела</div>
                  <div className="text-xl font-extrabold text-indigo-700 mt-1 uppercase">{dataset.source_type}</div>
                  <div className="text-[10px] text-slate-500">{dataset.is_public ? 'Публічний доступ' : 'Приватний доступ'}</div>
                </div>
              </section>

              {/* Поточний графік */}
              <section className="print-avoid-break space-y-2">
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1">
                  1. Візуалізація: {chartTitle}
                </h2>
                {chartPng ? (
                  <div className="border border-slate-200 rounded-xl p-2 bg-white">
                    <img src={chartPng} alt={chartTitle} className="w-full h-auto block" />
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 italic">Графік недоступний для поточного набору.</p>
                )}
                {chartMeta?.regression && (
                  <div className="text-[11px] font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                    OLS: y = {chartMeta.regression.intercept} {chartMeta.regression.slope >= 0 ? '+' : '−'} {Math.abs(chartMeta.regression.slope)}·x · R² = {chartMeta.regression.r2} · r = {chartMeta.regression.r}
                  </div>
                )}
              </section>

              {/* Описова статистика */}
              <section className="print-avoid-break space-y-2">
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1">
                  2. Описова статистика числових ознак
                </h2>
                {numRows.length === 0 ? (
                  <p className="text-xs text-slate-500">Числові ознаки відсутні.</p>
                ) : (
                  <table className="w-full text-[11px] border border-slate-300">
                    <thead className="bg-slate-100 text-slate-700">
                      <tr>
                        <th className="border border-slate-300 px-2 py-1.5 text-left">Поле</th>
                        <th className="border border-slate-300 px-1.5 py-1.5 text-right">N</th>
                        <th className="border border-slate-300 px-1.5 py-1.5 text-right">Середнє</th>
                        <th className="border border-slate-300 px-1.5 py-1.5 text-right">Медіана</th>
                        <th className="border border-slate-300 px-1.5 py-1.5 text-right">СКВ (s)</th>
                        <th className="border border-slate-300 px-1.5 py-1.5 text-right">Min</th>
                        <th className="border border-slate-300 px-1.5 py-1.5 text-right">Max</th>
                        <th className="border border-slate-300 px-1.5 py-1.5 text-right">Q1–Q3</th>
                        <th className="border border-slate-300 px-1.5 py-1.5 text-right">Викиди (IQR)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {numRows.map(([col, s]) => (
                        <tr key={col}>
                          <td className="border border-slate-300 px-2 py-1 font-semibold">{col}</td>
                          <td className="border border-slate-300 px-1.5 py-1 text-right tabular-nums">{s.count}</td>
                          <td className="border border-slate-300 px-1.5 py-1 text-right tabular-nums">{fmtNum(s.mean)}</td>
                          <td className="border border-slate-300 px-1.5 py-1 text-right tabular-nums">{fmtNum(s.median)}</td>
                          <td className="border border-slate-300 px-1.5 py-1 text-right tabular-nums">{fmtNum(s.std)}</td>
                          <td className="border border-slate-300 px-1.5 py-1 text-right tabular-nums">{fmtNum(s.min)}</td>
                          <td className="border border-slate-300 px-1.5 py-1 text-right tabular-nums">{fmtNum(s.max)}</td>
                          <td className="border border-slate-300 px-1.5 py-1 text-right tabular-nums">
                            {fmtNum(s.q1)}–{fmtNum(s.q3)}
                          </td>
                          <td className="border border-slate-300 px-1.5 py-1 text-right tabular-nums font-bold">
                            {s.outliers_count}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>

              {/* Матриця кореляції Пірсона */}
              {corrFields.length > 0 && (
                <section className="print-avoid-break space-y-2">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1">
                    3. Матриця кореляції Пірсона (r)
                  </h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[10px] border border-slate-300 text-center">
                      <thead className="bg-slate-100">
                        <tr>
                          <th className="border border-slate-300 px-2 py-1 text-left">Поле</th>
                          {corrFields.map((f) => (
                            <th key={f} className="border border-slate-300 px-1.5 py-1 font-semibold">{f}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {corrFields.map((rowField, i) => (
                          <tr key={rowField}>
                            <td className="border border-slate-300 px-2 py-1 font-semibold text-left bg-slate-50">{rowField}</td>
                            {corrFields.map((_, j) => {
                              const val = corrMatrix[i]?.[j];
                              return (
                                <td
                                  key={j}
                                  className="border border-slate-300 px-1.5 py-1 tabular-nums font-medium"
                                  style={{ backgroundColor: corrBg(val) }}
                                >
                                  {val === null || val === undefined ? '—' : Number(val).toFixed(2)}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              <footer className="pt-3 border-t border-slate-200 text-[10px] text-slate-400 flex justify-between">
                <span>Згенеровано системою AnalytixViz v2.0</span>
                <span>{generatedAt}</span>
              </footer>
            </>
          )}
        </article>
      </div>
    );
  };
})();