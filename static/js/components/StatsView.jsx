/* AnalytixViz v2.0 — описова статистика, викиди IQR та кореляційна матриця */
(function () {
  const { useState, useEffect } = React;
  const { EChartCard } = window.Analytix;
  const { apiFetch, buildFilterParams, fmtNum } = window.AnalytixAPI;

  window.Analytix.StatsView = function StatsView({ dataset, appliedFilters, isDark }) {
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
      if (!dataset) return;
      let cancelled = false;
      const load = async () => {
        setLoading(true);
        try {
          const qs = buildFilterParams(appliedFilters.search, appliedFilters.eq, {}).toString();
          const data = await apiFetch('/api/datasets/' + dataset.id + '/stats' + (qs ? '?' + qs : ''));
          if (!cancelled) setStats(data);
        } catch (err) {
          console.error(err);
        } finally {
          if (!cancelled) setLoading(false);
        }
      };
      load();
      return () => { cancelled = true; };
    }, [dataset?.id, appliedFilters.search, JSON.stringify(appliedFilters.eq)]);

    if (!dataset) return null;

    const numRows = stats ? Object.entries(stats.numeric_stats || {}) : [];
    const catRows = stats ? Object.entries(stats.categorical_stats || {}) : [];

    return (
      <div className="space-y-5 view-animate">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            Описова статистика та кореляційний аналіз
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Проаналізовано {stats ? stats.row_count : '…'} записів · виявлення аномалій за методом міжквартильного розмаху (IQR)
          </p>
        </div>

        {/* Таблиця числових ознак */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Статистичні показники числових полів
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 uppercase text-[11px] tracking-wider">
                <tr>
                  <th className="px-4 py-3 font-semibold">Поле</th>
                  <th className="px-3 py-3 font-semibold text-right">N</th>
                  <th className="px-3 py-3 font-semibold text-right">Пропуски</th>
                  <th className="px-3 py-3 font-semibold text-right">Середнє</th>
                  <th className="px-3 py-3 font-semibold text-right">Медіана</th>
                  <th className="px-3 py-3 font-semibold text-right">СКВ (s)</th>
                  <th className="px-3 py-3 font-semibold text-right">Min</th>
                  <th className="px-3 py-3 font-semibold text-right">Max</th>
                  <th className="px-3 py-3 font-semibold text-right">Q1</th>
                  <th className="px-3 py-3 font-semibold text-right">Q3</th>
                  <th className="px-3 py-3 font-semibold text-right">IQR</th>
                  <th className="px-4 py-3 font-semibold text-right">Викиди (IQR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {numRows.length === 0 && (
                  <tr>
                    <td colSpan={12} className="px-4 py-8 text-center text-slate-400">
                      {loading ? 'Обчислення…' : 'У наборі немає числових ознак.'}
                    </td>
                  </tr>
                )}
                {numRows.map(([col, s]) => (
                  <tr key={col} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white whitespace-nowrap">{col}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{s.count}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-500">{s.missing}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-medium">{fmtNum(s.mean)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{fmtNum(s.median)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{fmtNum(s.std)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{fmtNum(s.min)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{fmtNum(s.max)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-500">{fmtNum(s.q1)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-500">{fmtNum(s.q3)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-500">{fmtNum(s.iqr)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      <span
                        className={
                          'inline-flex px-2 py-0.5 rounded-full text-xs font-semibold ' +
                          (s.outliers_count > 0
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300')
                        }
                      >
                        {s.outliers_count}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <EChartCard
            title="Кореляційна матриця (коефіцієнт Пірсона)"
            subtitle="Коефіцієнти лінійної залежності між числовими змінними"
            data={stats ? { chart_type: 'heatmap', correlation: stats.correlation } : null}
            isDark={isDark}
            loading={loading}
            heightClass="h-96"
          />

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
              Частоти категоріальних ознак (ТОП значення)
            </h2>
            {catRows.length === 0 && <p className="text-sm text-slate-400">Немає категоріальних полів.</p>}
            <div className="space-y-4 max-h-[340px] overflow-y-auto pr-1">
              {catRows.map(([col, cs]) => {
                const maxCnt = cs.top_values[0]?.count || 1;
                return (
                  <div key={col} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-100">{col}</span>
                      <span className="text-slate-400">{cs.unique} унік. · пропуски: {cs.missing}</span>
                    </div>
                    <div className="space-y-1">
                      {cs.top_values.slice(0, 5).map((tv) => (
                        <div key={tv.label} className="flex items-center gap-2 text-xs">
                          <span className="w-28 truncate text-slate-600 dark:text-slate-300" title={tv.label}>{tv.label}</span>
                          <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-brand-500 rounded-full transition-all duration-300"
                              style={{ width: Math.max(4, Math.round((tv.count / maxCnt) * 100)) + '%' }}
                            />
                          </div>
                          <span className="w-8 text-right tabular-nums text-slate-500">{tv.count}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  };
})();
