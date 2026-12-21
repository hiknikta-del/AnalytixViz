/* AnalytixViz v2.0 — список збережених графіків із фільтрацією за правами доступу */
(function () {
  const { useState, useEffect } = React;
  const { Icons } = window.Analytix;
  const { apiFetch, CHART_TYPE_LABELS, AGG_LABELS, fmtDateTime } = window.AnalytixAPI;

  window.Analytix.SavedChartsView = function SavedChartsView({
    user,
    currentDataset,
    onOpenInBuilder,
    onNotify,
  }) {
    const [charts, setCharts] = useState([]);
    const [onlyCurrent, setOnlyCurrent] = useState(false);
    const [loading, setLoading] = useState(false);

    const loadCharts = async () => {
      setLoading(true);
      try {
        const qs = onlyCurrent && currentDataset ? '?dataset_id=' + currentDataset.id : '';
        const data = await apiFetch('/api/charts' + qs);
        setCharts(data.charts || []);
      } catch (err) {
        onNotify(err.message || 'Не вдалося завантажити збережені графіки.', 'error');
      } finally {
        setLoading(false);
      }
    };

    useEffect(() => {
      loadCharts();
    }, [user?.id, user?.role, onlyCurrent, currentDataset?.id]);

    const handleDelete = async (chart) => {
      if (!confirm('Видалити збережений графік «' + chart.title + '»?')) return;
      try {
        await apiFetch('/api/charts/' + chart.id, { method: 'DELETE' });
        onNotify('Графік видалено.', 'success');
        loadCharts();
      } catch (err) {
        onNotify(err.message || 'Помилка видалення.', 'error');
      }
    };

    return (
      <div className="space-y-5 view-animate">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Збережені графіки
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Відображаються лише графіки з публічних наборів та ваших власних приватних наборів
            </p>
          </div>
          {currentDataset && (
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyCurrent}
                onChange={(e) => setOnlyCurrent(e.target.checked)}
                className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              />
              Лише для поточного набору
            </label>
          )}
        </div>

        {loading && (
          <div className="p-8 text-center text-sm text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
            Завантаження…
          </div>
        )}

        {!loading && charts.length === 0 && (
          <div className="p-10 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400">
            Немає збережених графіків за поточними критеріями доступу.
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {charts.map((ch) => {
            const canDelete = Boolean(
              user && (user.role === 'admin' || (user.role === 'analyst' && user.id === ch.user_id))
            );
            return (
              <div
                key={ch.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                      {ch.title}
                    </h3>
                    {!ch.dataset_is_public && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 shrink-0">
                        <Icons.Lock className="w-3 h-3" />
                        Приватний
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                    Набір: <span className="text-slate-700 dark:text-slate-200 font-medium">{ch.dataset_name}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
                      {CHART_TYPE_LABELS[ch.chart_type] || ch.chart_type}
                    </span>
                    <span className="px-2 py-0.5 text-[11px] rounded-md bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {AGG_LABELS[ch.aggregation] || ch.aggregation}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 pt-1">
                    X: {ch.x_field || '—'} · Y: {ch.y_field || '—'}
                    {ch.group_field ? ' · Група: ' + ch.group_field : ''}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 gap-2">
                  <div className="text-[11px] text-slate-400 truncate">
                    Автор: {ch.author_name} · {fmtDateTime(ch.created_at)}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenInBuilder(ch)}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-brand-600 hover:bg-brand-700 text-white transition-colors"
                    >
                      Відкрити
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDelete(ch)}
                        title="Видалити графік"
                        className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Icons.Trash className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };
})();