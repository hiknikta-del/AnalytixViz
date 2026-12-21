/* AnalytixViz v2.0 — обгортка Apache ECharts із ResizeObserver, експортом PNG та темою */
(function () {
  const { useEffect, useRef } = React;
  const { Icons } = window.Analytix;

  window.Analytix.EChartCard = function EChartCard({
    title,
    subtitle,
    data,
    isDark,
    heightClass = 'h-80',
    donut = true,
    loading = false,
    extraHeader = null,
    footer = null,
    onChartReady = null,
  }) {
    const boxRef = useRef(null);
    const chartRef = useRef(null);

    useEffect(() => {
      if (!boxRef.current || !window.echarts) return;
      const chart = window.echarts.init(boxRef.current, null, { renderer: 'canvas' });
      chartRef.current = chart;
      if (onChartReady) onChartReady(chart);

      const ro = new ResizeObserver(() => {
        if (chartRef.current) chartRef.current.resize();
      });
      ro.observe(boxRef.current);

      return () => {
        ro.disconnect();
        if (onChartReady) onChartReady(null);
        chart.dispose();
        chartRef.current = null;
      };
    }, []);

    useEffect(() => {
      if (!chartRef.current) return;
      if (loading) {
        chartRef.current.showLoading({
          text: 'Розрахунок…',
          color: '#4f46e5',
          textColor: isDark ? '#cbd5e1' : '#334155',
          maskColor: isDark ? 'rgba(15,23,42,0.65)' : 'rgba(255,255,255,0.75)',
        });
        return;
      }
      chartRef.current.hideLoading();
      const option = window.AnalytixCharts.buildOption(data, { isDark, donut, title });
      chartRef.current.setOption(option, { notMerge: true });
    }, [data, isDark, donut, loading, title]);

    const handleDownloadPng = () => {
      if (!chartRef.current) return;
      const url = chartRef.current.getDataURL({
        type: 'png',
        pixelRatio: 2,
        backgroundColor: isDark ? '#0f172a' : '#ffffff',
      });
      const a = document.createElement('a');
      a.href = url;
      a.download = (title || 'analytixviz_chart').replace(/[^a-zA-Zа-яА-ЯіІїЇєЄґҐ0-9_-]+/g, '_') + '.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
    };

    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md transition-shadow p-4 sm:p-5 flex flex-col">
        <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0 no-print">
            {extraHeader}
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={!data}
              title="Експортувати графік у PNG (2×)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors"
            >
              <Icons.Image className="w-3.5 h-3.5" />
              PNG
            </button>
          </div>
        </div>
        <div ref={boxRef} className={'w-full ' + heightClass} />
        {footer && <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">{footer}</div>}
      </div>
    );
  };
})();
