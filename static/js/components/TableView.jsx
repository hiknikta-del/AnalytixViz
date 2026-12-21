/* AnalytixViz v2.0 — інтерактивна таблиця записів із сортуванням та пагінацією */
(function () {
  const { useState, useEffect } = React;
  const { Icons } = window.Analytix;
  const { apiFetch, buildFilterParams, fmtNum } = window.AnalytixAPI;

  window.Analytix.TableView = function TableView({ dataset, appliedFilters }) {
    const [records, setRecords] = useState([]);
    const [columns, setColumns] = useState([]);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(25);
    const [total, setTotal] = useState(0);
    const [totalPages, setTotalPages] = useState(1);
    const [sortBy, setSortBy] = useState('');
    const [sortDir, setSortDir] = useState('asc');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
      setPage(1);
      setSortBy('');
    }, [dataset?.id, appliedFilters.search, JSON.stringify(appliedFilters.eq)]);

    useEffect(() => {
      if (!dataset) return;
      let cancelled = false;
      const load = async () => {
        setLoading(true);
        try {
          const p = buildFilterParams(appliedFilters.search, appliedFilters.eq, {});
          p.set('page', String(page));
          p.set('page_size', String(pageSize));
          if (sortBy) {
            p.set('sort_by', sortBy);
            p.set('sort_dir', sortDir);
          }
          const data = await apiFetch('/api/datasets/' + dataset.id + '/records?' + p.toString());
          if (cancelled) return;
          setColumns(data.columns || []);
          setRecords(data.records || []);
          setTotal(data.total || 0);
          setTotalPages(data.total_pages || 1);
        } catch (err) {
          console.error(err);
        } finally {
          if (!cancelled) setLoading(false);
        }
      };
      load();
      return () => { cancelled = true; };
    }, [dataset?.id, appliedFilters.search, JSON.stringify(appliedFilters.eq), page, pageSize, sortBy, sortDir]);

    if (!dataset) return null;

    const handleSort = (colName) => {
      if (sortBy === colName) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      else { setSortBy(colName); setSortDir('asc'); }
    };

    return (
      <div className="space-y-4 view-animate">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Таблиця даних
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Знайдено {total} записів · натисніть на заголовок колонки для сортування
            </p>
          </div>
          <select
            value={String(pageSize)}
            onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
            className="px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
          >
            <option value="15">15 / стор.</option>
            <option value="25">25 / стор.</option>
            <option value="50">50 / стор.</option>
            <option value="100">100 / стор.</option>
          </select>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 text-[11px] uppercase tracking-wider">
                <tr>
                  {columns.map((c) => (
                    <th
                      key={c.name}
                      onClick={() => handleSort(c.name)}
                      className="px-4 py-3 font-semibold whitespace-nowrap cursor-pointer hover:text-brand-600 dark:hover:text-brand-400 select-none transition-colors"
                    >
                      <span className="inline-flex items-center gap-1">
                        {c.name}
                        <span className="text-[10px] opacity-60">
                          {sortBy === c.name ? (sortDir === 'asc' ? '▲' : '▼') : '⇅'}
                        </span>
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading && (
                  <tr>
                    <td colSpan={Math.max(1, columns.length)} className="px-4 py-10 text-center text-slate-400">
                      Завантаження записів…
                    </td>
                  </tr>
                )}
                {!loading && records.length === 0 && (
                  <tr>
                    <td colSpan={Math.max(1, columns.length)} className="px-4 py-10 text-center text-slate-400">
                      За заданими фільтрами записів не знайдено.
                    </td>
                  </tr>
                )}
                {!loading &&
                  records.map((r, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      {columns.map((c) => (
                        <td
                          key={c.name}
                          className={'px-4 py-2.5 whitespace-nowrap ' + (c.type === 'numeric' ? 'tabular-nums text-right font-medium' : '')}
                        >
                          {c.type === 'numeric' ? fmtNum(r[c.name]) : String(r[c.name] ?? '—')}
                        </td>
                      ))}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Сторінка <b>{page}</b> із <b>{totalPages}</b> (усього: {total})
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Icons.ChevronLeft className="w-3.5 h-3.5" />
                Назад
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Далі
                <Icons.ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };
})();
