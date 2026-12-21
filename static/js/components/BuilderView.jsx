/* AnalytixViz v2.0 — інтерактивний конструктор усіх 6 типів діаграм Apache ECharts */
(function () {
  const { useState, useEffect } = React;
  const { EChartCard, Icons } = window.Analytix;
  const { apiFetch, buildFilterParams, CHART_TYPE_LABELS, AGG_LABELS, fmtNum } = window.AnalytixAPI;

  window.Analytix.BuilderView = function BuilderView({
    dataset,
    user,
    appliedFilters,
    isDark,
    initialConfig,
    onConsumeInitialConfig,
    onChartBuilt,
    onNotify,
  }) {
    const [chartType, setChartType] = useState('bar');
    const [xField, setXField] = useState('');
    const [yField, setYField] = useState('');
    const [groupField, setGroupField] = useState('');
    const [agg, setAgg] = useState('sum');
    const [maWindow, setMaWindow] = useState(3);
    const [bins, setBins] = useState('');
    const [donut, setDonut] = useState(true);
    const [saveTitle, setSaveTitle] = useState('');
    const [chartData, setChartData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);

    const canSave = Boolean(user && (user.role === 'admin' || user.role === 'analyst'));

    // Ініціалізація полів при зміні датасету або відкритті збереженого графіка
    useEffect(() => {
      if (!dataset) return;
      if (initialConfig && initialConfig.dataset_id === dataset.id) {
        setChartType(initialConfig.chart_type || 'bar');
        setXField(initialConfig.x_field || '');
        setYField(initialConfig.y_field || '');
        setGroupField(initialConfig.group_field || '');
        setAgg(initialConfig.aggregation || 'sum');
        setMaWindow(initialConfig.config?.ma_window || 3);
        setBins(initialConfig.config?.bins || '');
        setDonut(initialConfig.config?.donut !== undefined ? Boolean(initialConfig.config.donut) : true);
        setSaveTitle(initialConfig.title || '');
        if (onConsumeInitialConfig) onConsumeInitialConfig();
        return;
      }
      const numCols = dataset.columns.filter((c) => c.type === 'numeric');
      const catOrDate = dataset.columns.filter((c) => c.type !== 'numeric');
      setXField(catOrDate[0]?.name || dataset.columns[0]?.name || '');
      setYField(numCols[0]?.name || dataset.columns[0]?.name || '');
      setGroupField('');
      setAgg(numCols.length ? 'sum' : 'count');
      setBins('');
      setSaveTitle('');
    }, [dataset?.id, initialConfig]);

    // Автоматична перебудова графіка
    const buildChart = async (overrides = null) => {
      if (!dataset) return;
      const t = overrides?.chartType ?? chartType;
      const xf = overrides?.xField ?? xField;
      const yf = overrides?.yField ?? yField;
      const gf = overrides?.groupField ?? groupField;
      const ag = overrides?.agg ?? agg;
      const mw = overrides?.maWindow ?? maWindow;
      const bn = overrides?.bins ?? bins;

      setLoading(true);
      try {
        const p = buildFilterParams(appliedFilters.search, appliedFilters.eq, {});
        p.set('chart_type', t);
        if (t !== 'heatmap' && t !== 'histogram' && xf) p.set('x', xf);
        if (t !== 'heatmap' && (t === 'histogram' || t === 'scatter' || ag !== 'count') && yf) p.set('y', yf);
        if (gf && (t === 'bar' || t === 'line' || t === 'scatter')) p.set('group', gf);
        p.set('agg', t === 'scatter' ? 'none' : ag);
        if (t === 'line') p.set('ma_window', String(mw || 3));
        if (t === 'histogram' && bn) p.set('bins', String(bn));
        const res = await apiFetch('/api/datasets/' + dataset.id + '/analyze?' + p.toString());
        setChartData(res);
        if (onChartBuilt) {
          onChartBuilt({
            title: saveTitle.trim() || (CHART_TYPE_LABELS[t] + (yf ? ': ' + yf : '')),
            data: res,
            donut,
          });
        }
      } catch (err) {
        onNotify(err.message || 'Не вдалося побудувати графік.', 'error');
      } finally {
        setLoading(false);
      }
    };

    useEffect(() => {
      if (!dataset) return;
      if (chartType === 'heatmap' || (chartType === 'histogram' && yField) || (xField && (agg === 'count' || yField))) {
        const timer = setTimeout(() => buildChart(), 80);
        return () => clearTimeout(timer);
      }
    }, [dataset?.id, chartType, xField, yField, groupField, agg, maWindow, bins, appliedFilters.search, JSON.stringify(appliedFilters.eq)]);

    const handleSave = async () => {
      if (!canSave) return;
      const title = saveTitle.trim();
      if (!title) {
        onNotify('Вкажіть назву графіка перед збереженням.', 'error');
        return;
      }
      setSaving(true);
      try {
        await apiFetch('/api/charts', {
          method: 'POST',
          body: JSON.stringify({
            dataset_id: dataset.id,
            title,
            chart_type: chartType,
            x_field: chartType === 'heatmap' || chartType === 'histogram' ? '' : xField,
            y_field: chartType === 'heatmap' ? '' : yField,
            group_field: groupField,
            aggregation: chartType === 'scatter' ? 'none' : agg,
            config: { ma_window: Number(maWindow) || 3, bins: bins ? Number(bins) : null, donut },
          }),
        });
        onNotify('Графік «' + title + '» збережено!', 'success');
        setSaveTitle('');
      } catch (err) {
        onNotify(err.message || 'Помилка збереження.', 'error');
      } finally {
        setSaving(false);
      }
    };

    if (!dataset) return null;

    const numCols = dataset.columns.filter((c) => c.type === 'numeric');
    const allCols = dataset.columns;
    const catCols = dataset.columns.filter((c) => c.type !== 'numeric');

    const headingTitle =
      saveTitle.trim() ||
      (CHART_TYPE_LABELS[chartType] +
        (chartType === 'heatmap'
          ? ''
          : chartType === 'histogram'
          ? ' — ' + yField
          : ' — ' + (yField || 'count') + ' від ' + xField));

    return (
      <div className="space-y-5 view-animate">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Конструктор візуалізацій
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Apache ECharts · інтерактивний zoom/pan, клікабельні легенди, анімації та експорт PNG
            </p>
          </div>
          {!canSave && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              Тимчасова побудова ({user ? 'роль ' + user.role : 'режим гостя'})
            </span>
          )}
        </div>

        {/* Панель параметрів */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-3">
            <div className="xl:col-span-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Тип діаграми
              </label>
              <select
                value={chartType}
                onChange={(e) => {
                  const next = e.target.value;
                  setChartType(next);
                  if (next === 'scatter' && numCols.length >= 2) {
                    setXField(numCols[0].name);
                    setYField(numCols[1].name);
                    setAgg('none');
                  } else if (next !== 'scatter' && agg === 'none') {
                    setAgg(numCols.length ? 'sum' : 'count');
                  }
                }}
                className="w-full py-2 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                {Object.entries(CHART_TYPE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
            </div>

            {chartType !== 'heatmap' && chartType !== 'histogram' && (
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Вісь X / Категорія
                </label>
                <select
                  value={xField}
                  onChange={(e) => setXField(e.target.value)}
                  className="w-full py-2 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                >
                  {(chartType === 'scatter' ? (numCols.length ? numCols : allCols) : allCols).map((c) => (
                    <option key={c.name} value={c.name}>{c.name} [{c.type}]</option>
                  ))}
                </select>
              </div>
            )}

            {chartType !== 'heatmap' && (
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  {chartType === 'histogram' ? 'Числове поле' : 'Метрика (вісь Y)'}
                </label>
                <select
                  value={yField}
                  onChange={(e) => setYField(e.target.value)}
                  disabled={agg === 'count' && chartType !== 'histogram' && chartType !== 'scatter'}
                  className="w-full py-2 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-brand-500"
                >
                  {(numCols.length ? numCols : allCols).map((c) => (
                    <option key={c.name} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>
            )}

            {(chartType === 'bar' || chartType === 'line' || chartType === 'scatter') && (
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Групування / Серії
                </label>
                <select
                  value={groupField}
                  onChange={(e) => setGroupField(e.target.value)}
                  className="w-full py-2 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                >
                  <option value="">Без групування</option>
                  {catCols.map((c) => (
                    <option key={c.name} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>
            )}

            {(chartType === 'bar' || chartType === 'line' || chartType === 'pie') && (
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Агрегація
                </label>
                <select
                  value={agg}
                  onChange={(e) => setAgg(e.target.value)}
                  className="w-full py-2 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                >
                  {Object.entries(AGG_LABELS).filter(([k]) => k !== 'none').map(([k, lbl]) => (
                    <option key={k} value={k}>{lbl}</option>
                  ))}
                </select>
              </div>
            )}

            {chartType === 'line' && (
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Вікно SMA
                </label>
                <input
                  type="number"
                  min={2}
                  max={7}
                  value={maWindow}
                  onChange={(e) => setMaWindow(Number(e.target.value) || 3)}
                  className="w-full py-2 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
            )}

            {chartType === 'histogram' && (
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Інтервали (Bins)
                </label>
                <input
                  type="number"
                  min={2}
                  max={40}
                  placeholder="Авто (Стерджес)"
                  value={bins}
                  onChange={(e) => setBins(e.target.value)}
                  className="w-full py-2 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
            )}

            {chartType === 'pie' && (
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => setDonut(!donut)}
                  className="w-full py-2 px-3 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                >
                  Вигляд: {donut ? 'Кільцева (Doughnut)' : 'Секторна (Pie)'}
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => buildChart()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition-colors"
            >
              <Icons.Refresh className="w-4 h-4" />
              Оновити графік
            </button>

            {canSave && (
              <div className="flex flex-1 min-w-[260px] max-w-xl items-center gap-2">
                <input
                  type="text"
                  value={saveTitle}
                  onChange={(e) => setSaveTitle(e.target.value)}
                  placeholder="Назва для збереження графіка..."
                  className="flex-1 py-2 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 transition-opacity shrink-0"
                >
                  <Icons.Save className="w-4 h-4" />
                  {saving ? 'Збереження…' : 'Зберегти'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Основне полотно ECharts */}
        <EChartCard
          title={headingTitle}
          subtitle={
            chartData
              ? 'Оброблено записів: ' + (chartData.total_rows_after_filter ?? dataset.row_count) + ' · Використовуйте коліщатко миші для масштабування'
              : 'Завантаження…'
          }
          data={chartData}
          isDark={isDark}
          donut={donut}
          loading={loading}
          heightClass="h-[460px]"
          footer={
            chartData && chartData.chart_type === 'scatter' && chartData.regression ? (
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200 font-mono bg-slate-50 dark:bg-slate-800/70 rounded-xl px-3.5 py-2.5">
                <span>
                  <b>OLS регресія:</b> y = {chartData.regression.intercept} {chartData.regression.slope >= 0 ? '+' : '−'} {Math.abs(chartData.regression.slope)}·x
                </span>
                <span><b>R²</b> = {chartData.regression.r2}</span>
                <span><b>Пірсон r</b> = {chartData.regression.r}</span>
                <span><b>n</b> = {chartData.regression.n}</span>
              </div>
            ) : chartData && chartData.chart_type === 'line' && chartData.trend ? (
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200 font-mono bg-slate-50 dark:bg-slate-800/70 rounded-xl px-3.5 py-2.5">
                <span><b>Тренд:</b> нахил = {chartData.trend.slope} / інтервал</span>
                <span><b>R²</b> = {chartData.trend.r2}</span>
                <span><b>SMA</b> вікно = {chartData.ma_window}</span>
              </div>
            ) : chartData && chartData.chart_type === 'histogram' && chartData.summary && chartData.summary.count ? (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 rounded-xl px-3.5 py-2.5">
                <span>Інтервалів: <b>{chartData.bin_count}</b></span>
                <span>Q1: <b>{fmtNum(chartData.summary.q1)}</b></span>
                <span>Медіана: <b>{fmtNum(chartData.summary.median)}</b></span>
                <span>Q3: <b>{fmtNum(chartData.summary.q3)}</b></span>
                <span>IQR: <b>{fmtNum(chartData.summary.iqr)}</b></span>
                <span>Викиди Тьюкі: <b>{chartData.summary.outliers_count}</b></span>
              </div>
            ) : null
          }
        />
      </div>
    );
  };
})();
