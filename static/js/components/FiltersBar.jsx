/* AnalytixViz v2.0 — динамічна панель глобальних фільтрів (без хардкоду) */
(function () {
  const { Icons } = window.Analytix;
  const { buildDynamicSearchPlaceholder } = window.AnalytixAPI;

  window.Analytix.FiltersBar = function FiltersBar({
    dataset,
    distinctValues,
    search,
    setSearch,
    eqFilters,
    setEqFilters,
    onApply,
    onReset,
  }) {
    if (!dataset) return null;

    const catCols = (dataset.columns || [])
      .filter((c) => c.type === 'categorical' && (distinctValues[c.name] || []).length > 1 && (distinctValues[c.name] || []).length <= 30)
      .slice(0, 3);

    const dynamicPlaceholder = buildDynamicSearchPlaceholder(dataset, distinctValues);
    const activeCount =
      (search.trim() ? 1 : 0) +
      Object.values(eqFilters || {}).filter((v) => v !== '' && v !== undefined).length;

    const handleKeyDown = (e) => {
      if (e.key === 'Enter') onApply();
    };

    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 sm:p-4 shadow-sm mb-5 no-print">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[220px]">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
              Пошук по набору даних
            </label>
            <div className="relative">
              <Icons.Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={dynamicPlaceholder}
                className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
          </div>

          {catCols.map((col) => {
            const vals = distinctValues[col.name] || [];
            return (
              <div key={col.name} className="min-w-[140px]">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 truncate">
                  {col.name}
                </label>
                <select
                  value={eqFilters[col.name] || ''}
                  onChange={(e) => setEqFilters(Object.assign({}, eqFilters, { [col.name]: e.target.value }))}
                  className="w-full py-2 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                >
                  <option value="">Усі значення</option>
                  {vals.map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </div>
            );
          })}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onApply}
              className="px-4 py-2 text-sm font-semibold rounded-xl bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition-colors"
            >
              Застосувати
            </button>
            <button
              type="button"
              onClick={onReset}
              className="px-3.5 py-2 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Скинути{activeCount > 0 ? ' (' + activeCount + ')' : ''}
            </button>
          </div>
        </div>
      </div>
    );
  };
})();
