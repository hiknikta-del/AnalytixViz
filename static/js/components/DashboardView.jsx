/* AnalytixViz v2.0 — аналітичний дашборд (KPI + 4 інтерактивні графіки Apache ECharts) */
(function () {
  const { useEffect, useState } = React;
  const { EChartCard, Icons } = window.Analytix;
  const { apiFetch, buildFilterParams, fmtNum } = window.AnalytixAPI;

  window.Analytix.DashboardView = function DashboardView({
    dataset,
    user,
    appliedFilters,
    isDark,
    onDeleteDataset,
    onToggleVisibility,
    onPrimaryChartUpdate,
  }) {
    const [stats, setStats] = useState(null);
    const [charts, setCharts] = useState({ c1: null, c2: null, c3: null, c4: null });
    const [titles, setTitles] = useState({
      c1: 'Динаміка показника',
      c2: 'Порівняння за категоріями',
      c3: 'Структура часток',
      c4: 'Матриця кореляції Пірсона',
    });
    const [loading, setLoading] = useState(false);

    useEffect(() => {
      if (!dataset) return;
      let cancelled = false;
      const load = async () => {
        setLoading(true);
        try {
          const qs = buildFilterParams(appliedFilters.search, appliedFilters.eq, {}).toString();
          const st = await apiFetch('/api/datasets/' + dataset.id + '/stats' + (qs ? '?' + qs : ''));
          if (cancelled) return;
          setStats(st);

          const numCols = dataset.columns.filter((c) => c.type === 'numeric');
          const catCols = dataset.columns.filter((c) => c.type === 'categorical');
          const dateCols = dataset.columns.filter((c) => c.type === 'date');

          const xTime = dateCols[0]?.name || catCols[0]?.name || dataset.columns[0]?.name || '';
          const xCat = catCols[0]?.name || dateCols[0]?.name || dataset.columns[0]?.name || '';
          const xPie = catCols[1]?.name || catCols[0]?.name || xCat;
          const yMain = numCols[0]?.name || '';
          const ySecond = numCols[1]?.name || numCols[0]?.name || '';

          const reqs = [];

          // 1. Динаміка / тренд (line + SMA або bar count)
          if (xTime && yMain) {
            const p = buildFilterParams(appliedFilters.search, appliedFilters.eq, {});
            p.set('chart_type', dateCols.length ? 'line' : 'bar');
            p.set('x', xTime);
            p.set('y', yMain);
            p.set('agg', 'sum');
            p.set('ma_window', '3');
            reqs.push(apiFetch('/api/datasets/' + dataset.id + '/analyze?' + p.toString()));
          } else {
            reqs.push(Promise.resolve(null));
          }

          // 2. Порівняння за категоріями
          if (xCat && ySecond) {
            const p = buildFilterParams(appliedFilters.search, appliedFilters.eq, {});
            p.set('chart_type', 'bar');
            p.set('x', xCat);
            p.set('y', ySecond);
            p.set('agg', dateCols.length ? 'sum' : 'avg');
            reqs.push(apiFetch('/api/datasets/' + dataset.id + '/analyze?' + p.toString()));
          } else if (xCat) {
            const p = buildFilterParams(appliedFilters.search, appliedFilters.eq, {});
            p.set('chart_type', 'bar');
            p.set('x', xCat);
            p.set('agg', 'count');
            reqs.push(apiFetch('/api/datasets/' + dataset.id + '/analyze?' + p.toString()));
          } else {
            reqs.push(Promise.resolve(null));
          }

          // 3. Структура часток (doughnut)
          if (xPie) {
            const p = buildFilterParams(appliedFilters.search, appliedFilters.eq, {});
            p.set('chart_type', 'pie');
            p.set('x', xPie);
            p.set('agg', yMain ? 'sum' : 'count');
            if (yMain) p.set('y', yMain);
            p.set('limit', '8');
            reqs.push(apiFetch('/api/datasets/' + dataset.id + '/analyze?' + p.toString()));
          } else {
            reqs.push(Promise.resolve(null));
          }

          // 4. Heatmap кореляції
          reqs.push(
            Promise.resolve({ chart_type: 'heatmap', correlation: st.correlation || { fields: [], matrix: [] } })
          );

          const [c1, c2, c3, c4] = await Promise.all(reqs);
          if (cancelled) return;

          const newTitles = {
            c1: yMain ? (dateCols.length ? 'Динаміка: ' + yMain + ' (' + xTime + ', SMA-3)' : yMain + ' за ' + xTime) : 'Динаміка показника',
            c2: ySecond ? (dateCols.length ? 'Сума ' : 'Середнє ') + ySecond + ' за ' + xCat : 'Кількість записів за ' + xCat,
            c3: 'Структура часток за ' + xPie,
            c4: 'Кореляційна матриця (Пірсон)',
          };
          setTitles(newTitles);
          setCharts({ c1, c2, c3, c4 });
          if (onPrimaryChartUpdate && c1) {
            onPrimaryChartUpdate({ title: newTitles.c1, data: c1 });
          }
        } catch (err) {
          console.error('Dashboard load error:', err);
        } finally {
          if (!cancelled) setLoading(false);
        }
      };
      load();
      return () => { cancelled = true; };
    }, [dataset?.id, appliedFilters.search, JSON.stringify(appliedFilters.eq)]);

    if (!dataset) {
      return (
        <div className="p-12 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
          <p className="text-slate-500 dark:text-slate-400">Оберіть або імпортуйте набір даних для аналізу.</p>
        </div>
      );
    }

    const canManage = Boolean(user && (user.role === 'admin' || (user.role === 'analyst' && user.id === dataset.owner_id)));
    const numEntries = stats ? Object.entries(stats.numeric_stats || {}) : [];
    const totalOutliers = numEntries.reduce((acc, [, s]) => acc + (s.outliers_count || 0), 0);

    const kpis = [
      {
        label: 'Записів у вибірці',
        value: stats ? fmtNum(stats.row_count, 0) : '—',
        sub: stats && stats.row_count !== dataset.row_count ? 'із ' + dataset.row_count + ' у наборі' : 'усі записи активні',
        accent: 'text-brand-600 dark:text-brand-400',
      },
      {
        label: 'Полiв (атрибутів)',
        value: fmtNum(dataset.columns.length, 0),
        sub: dataset.columns.filter((c) => c.type === 'numeric').length + ' числових ознак',
        accent: 'text-cyan-600 dark:text-cyan-400',
      },
      {
        label: 'Викиди (правило IQR)',
        value: stats ? fmtNum(totalOutliers, 0) : '—',
        sub: 'виявлено за межами [Q1−1.5·IQR; Q3+1.5·IQR]',
        accent: totalOutliers > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400',
      },
    ];

    if (numEntries.length > 0) {
      const [colName, colStat] = numEntries[0];
      kpis.push({
        label: 'Середнє: ' + colName,
        value: fmtNum(colStat.mean),
        sub: 'Медіана: ' + fmtNum(colStat.median) + ' · СКВ: ' + fmtNum(colStat.std),
        accent: 'text-emerald-600 dark:text-emerald-400',
      });
    }

    return (
      <div className="space-y-5 view-animate">
        {/* Заголовок активного набору */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {dataset.name}
              </h1>
              <span
                className={
                  'inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-full border ' +
                  (dataset.is_public
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                    : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800')
                }
              >
                {dataset.is_public ? <Icons.Globe className="w-3 h-3" /> : <Icons.Lock className="w-3 h-3" />}
                {dataset.is_public ? 'Публічний' : 'Приватний'}
              </span>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {dataset.description || 'Опис не вказано.'}{' '}
              <span className="text-xs text-slate-400">· Власник: {dataset.owner_name} · Джерело: {dataset.source_type.toUpperCase()}</span>
            </p>
          </div>

          {canManage && (
            <div className="flex items-center gap-2 no-print shrink-0">
              <button
                type="button"
                onClick={() => onToggleVisibility(dataset)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                {dataset.is_public ? <Icons.Lock className="w-3.5 h-3.5" /> : <Icons.Globe className="w-3.5 h-3.5" />}
                {dataset.is_public ? 'Зробити приватним' : 'Зробити публічним'}
              </button>
              <button
                type="button"
                onClick={() => onDeleteDataset(dataset)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
              >
                <Icons.Trash className="w-3.5 h-3.5" />
                Видалити набір
              </button>
            </div>
          )}
        </div>

        {/* KPI картки */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {kpis.map((k, idx) => (
            <div
              key={idx}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                {k.label}
              </div>
              <div className={'text-2xl font-extrabold mt-1.5 tracking-tight ' + k.accent}>{k.value}</div>
              <div className="text-xs text-slate-400 dark:text-slate-500 mt-1 truncate">{k.sub}</div>
            </div>
          ))}
        </div>

        {/* 4 графіки ECharts */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <EChartCard title={titles.c1} subtitle="Коліщатко миші — масштабування · клік по легенді — серії" data={charts.c1} isDark={isDark} loading={loading} heightClass="h-80" />
          <EChartCard title={titles.c2} subtitle="Наведіть курсор для точних значень" data={charts.c2} isDark={isDark} loading={loading} heightClass="h-80" />
          <EChartCard title={titles.c3} subtitle="Клікніть по елементу легенди, щоб приховати сегмент" data={charts.c3} isDark={isDark} loading={loading} heightClass="h-80" donut={true} />
          <EChartCard title={titles.c4} subtitle="Шкала від −1 (обернений) до +1 (прямий зв’язок)" data={charts.c4} isDark={isDark} loading={loading} heightClass="h-80" />
        </div>
      </div>
    );
  };
})();
