/* AnalytixViz v2.0 — генератор інтерактивних конфігурацій Apache ECharts для всіх 6 типів діаграм */
(function () {
  const PALETTE = [
    '#4f46e5', '#06b6d4', '#10b981', '#f59e0b',
    '#f43f5e', '#8b5cf6', '#ec4899', '#14b8a6',
    '#3b82f6', '#84cc16', '#f97316', '#6366f1',
  ];

  function themeColors(isDark) {
    return {
      text: isDark ? '#e2e8f0' : '#0f172a',
      muted: isDark ? '#94a3b8' : '#475569',
      grid: isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(148, 163, 184, 0.28)',
      axis: isDark ? '#334155' : '#cbd5e1',
      tooltipBg: isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.98)',
      tooltipBorder: isDark ? '#334155' : '#e2e8f0',
      bg: isDark ? 'transparent' : '#ffffff',
    };
  }

  function fmt(v) {
    if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
    const n = Number(v);
    if (Math.abs(n) >= 1000) return n.toLocaleString('uk-UA', { maximumFractionDigits: 1 });
    return n.toLocaleString('uk-UA', { maximumFractionDigits: 3 });
  }

  function baseToolbox(titleText, isDark, forPrint) {
    if (forPrint) return { show: false };
    const t = themeColors(isDark);
    return {
      show: true,
      right: 12,
      top: 0,
      itemSize: 14,
      iconStyle: { borderColor: t.muted },
      emphasis: { iconStyle: { borderColor: '#4f46e5' } },
      feature: {
        restore: { title: 'Скинути масштаб' },
        saveAsImage: {
          title: 'Зберегти PNG',
          name: (titleText || 'analytixviz_chart').replace(/[^a-zA-Zа-яА-ЯіІїЇєЄґҐ0-9_-]+/g, '_'),
          pixelRatio: 2,
          backgroundColor: isDark ? '#0f172a' : '#ffffff',
        },
      },
    };
  }

  function interpretCorrelation(r) {
    if (r === null || r === undefined) return 'недостатньо даних';
    const a = Math.abs(r);
    const dir = r >= 0 ? 'позитивний' : 'негативний';
    if (a >= 0.8) return 'дуже сильний ' + dir + ' зв’язок';
    if (a >= 0.6) return 'сильний ' + dir + ' зв’язок';
    if (a >= 0.35) return 'помірний ' + dir + ' зв’язок';
    if (a >= 0.15) return 'слабкий ' + dir + ' зв’язок';
    return 'майже відсутній зв’язок';
  }

  function buildOption(data, opts = {}) {
    const isDark = Boolean(opts.isDark);
    const forPrint = Boolean(opts.forPrint);
    const donut = opts.donut !== undefined ? Boolean(opts.donut) : true;
    const t = themeColors(isDark);

    if (!data || !data.chart_type) {
      return {
        backgroundColor: t.bg,
        graphic: {
          type: 'text',
          left: 'center',
          top: 'middle',
          style: { text: 'Немає даних для відображення', fill: t.muted, fontSize: 14, fontFamily: 'Inter, sans-serif' },
        },
      };
    }

    const commonAnim = forPrint
      ? { animation: false }
      : { animation: true, animationDuration: 550, animationEasing: 'cubicOut' };

    const commonTooltip = (trigger) => ({
      trigger,
      backgroundColor: t.tooltipBg,
      borderColor: t.tooltipBorder,
      borderWidth: 1,
      padding: [10, 14],
      textStyle: { color: t.text, fontSize: 12, fontFamily: 'Inter, sans-serif' },
      extraCssText: 'box-shadow: 0 10px 25px -5px rgba(15, 23, 42, 0.18); border-radius: 10px;',
    });

    /* 1. BAR */
    if (data.chart_type === 'bar') {
      const labels = data.labels || [];
      const hasMulti = Array.isArray(data.series) && data.series.length > 0;
      const showSlider = !forPrint && labels.length > 10;
      const series = hasMulti
        ? data.series.map((s, idx) => ({
            name: s.name,
            type: 'bar',
            barMaxWidth: 34,
            itemStyle: { color: PALETTE[idx % PALETTE.length], borderRadius: [6, 6, 0, 0] },
            emphasis: { focus: 'series' },
            data: s.values,
          }))
        : [
            {
              name: data.y_field || 'Значення',
              type: 'bar',
              barMaxWidth: 46,
              itemStyle: {
                borderRadius: [7, 7, 0, 0],
                color: new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: '#6366f1' },
                  { offset: 1, color: '#4338ca' },
                ]),
              },
              emphasis: { itemStyle: { color: '#06b6d4' } },
              data: data.values || [],
            },
          ];

      return Object.assign({}, commonAnim, {
        color: PALETTE,
        backgroundColor: t.bg,
        toolbox: baseToolbox(opts.title || 'bar_chart', isDark, forPrint),
        tooltip: Object.assign(commonTooltip('axis'), { axisPointer: { type: 'shadow' } }),
        legend: {
          show: true,
          type: 'scroll',
          top: 2,
          left: 0,
          right: forPrint ? 0 : 75,
          textStyle: { color: t.muted, fontSize: 12 },
          selectedMode: true,
        },
        grid: { left: 56, right: 20, top: 44, bottom: showSlider ? 78 : 48, containLabel: true },
        xAxis: {
          type: 'category',
          data: labels,
          axisLine: { lineStyle: { color: t.axis } },
          axisLabel: { color: t.muted, fontSize: 11, rotate: labels.length > 8 ? 28 : 0, interval: 0 },
        },
        yAxis: {
          type: 'value',
          splitLine: { lineStyle: { color: t.grid, type: 'dashed' } },
          axisLabel: { color: t.muted, fontSize: 11, formatter: (v) => fmt(v) },
        },
        dataZoom: forPrint
          ? []
          : [
              { type: 'inside', xAxisIndex: 0 },
              ...(showSlider
                ? [{ type: 'slider', xAxisIndex: 0, height: 18, bottom: 8, borderColor: 'transparent', fillerColor: 'rgba(99,102,241,0.18)' }]
                : []),
            ],
        series,
      });
    }

    /* 2. LINE (+ SMA + OLS Trend) */
    if (data.chart_type === 'line') {
      const labels = data.labels || [];
      const hasMulti = Array.isArray(data.series) && data.series.length > 0;
      const showSlider = !forPrint && labels.length > 10;
      const series = [];

      if (hasMulti) {
        data.series.forEach((s, idx) => {
          series.push({
            name: s.name,
            type: 'line',
            smooth: 0.25,
            symbolSize: 6,
            lineStyle: { width: 2.5, color: PALETTE[idx % PALETTE.length] },
            itemStyle: { color: PALETTE[idx % PALETTE.length] },
            emphasis: { focus: 'series' },
            data: s.values,
          });
        });
      } else {
        series.push({
          name: data.y_field || 'Значення',
          type: 'line',
          smooth: 0.28,
          symbolSize: 6,
          lineStyle: { width: 2.8, color: '#4f46e5' },
          itemStyle: { color: '#4f46e5' },
          areaStyle: {
            color: new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: 'rgba(79, 70, 229, 0.24)' },
              { offset: 1, color: 'rgba(79, 70, 229, 0.01)' },
            ]),
          },
          data: data.values || [],
        });
        if (Array.isArray(data.moving_average) && data.moving_average.some((v) => v !== null)) {
          series.push({
            name: 'SMA-' + (data.ma_window || 3),
            type: 'line',
            smooth: 0.3,
            showSymbol: false,
            lineStyle: { width: 2.2, type: 'dashed', color: '#f59e0b' },
            itemStyle: { color: '#f59e0b' },
            data: data.moving_average,
          });
        }
        if (Array.isArray(data.trend_values) && data.trend_values.length >= 2) {
          const r2Label = data.trend && data.trend.r2 !== undefined ? ' (R²=' + data.trend.r2.toFixed(3) + ')' : '';
          series.push({
            name: 'Тренд OLS' + r2Label,
            type: 'line',
            showSymbol: false,
            lineStyle: { width: 2, type: 'dotted', color: '#10b981' },
            itemStyle: { color: '#10b981' },
            data: data.trend_values,
          });
        }
      }

      return Object.assign({}, commonAnim, {
        color: PALETTE,
        backgroundColor: t.bg,
        toolbox: baseToolbox(opts.title || 'line_chart', isDark, forPrint),
        tooltip: commonTooltip('axis'),
        legend: {
          show: true,
          type: 'scroll',
          top: 2,
          left: 0,
          right: forPrint ? 0 : 75,
          textStyle: { color: t.muted, fontSize: 12 },
          selectedMode: true,
        },
        grid: { left: 56, right: 24, top: 44, bottom: showSlider ? 78 : 48, containLabel: true },
        xAxis: {
          type: 'category',
          boundaryGap: false,
          data: labels,
          axisLine: { lineStyle: { color: t.axis } },
          axisLabel: { color: t.muted, fontSize: 11, rotate: labels.length > 10 ? 28 : 0 },
        },
        yAxis: {
          type: 'value',
          scale: true,
          splitLine: { lineStyle: { color: t.grid, type: 'dashed' } },
          axisLabel: { color: t.muted, fontSize: 11, formatter: (v) => fmt(v) },
        },
        dataZoom: forPrint
          ? []
          : [
              { type: 'inside', xAxisIndex: 0 },
              ...(showSlider
                ? [{ type: 'slider', xAxisIndex: 0, height: 18, bottom: 8, borderColor: 'transparent', fillerColor: 'rgba(99,102,241,0.18)' }]
                : []),
            ],
        series,
      });
    }

    /* 3. PIE / DOUGHNUT */
    if (data.chart_type === 'pie') {
      const items = (data.labels || []).map((lbl, idx) => ({
        name: lbl,
        value: (data.values || [])[idx] || 0,
      }));
      return Object.assign({}, commonAnim, {
        color: PALETTE,
        backgroundColor: t.bg,
        toolbox: baseToolbox(opts.title || 'pie_chart', isDark, forPrint),
        tooltip: Object.assign(commonTooltip('item'), {
          formatter: (p) =>
            '<div style="font-weight:600;margin-bottom:4px;">' + p.name + '</div>' +
            '<div>Значення: <b>' + fmt(p.value) + '</b></div>' +
            '<div>Частка: <b>' + p.percent + '%</b></div>',
        }),
        legend: {
          type: 'scroll',
          bottom: 4,
          left: 'center',
          textStyle: { color: t.muted, fontSize: 12 },
          selectedMode: true,
        },
        series: [
          {
            name: data.y_field || 'Частка',
            type: 'pie',
            radius: donut ? ['44%', '72%'] : '70%',
            center: ['50%', '46%'],
            avoidLabelOverlap: true,
            itemStyle: {
              borderRadius: 6,
              borderColor: isDark ? '#0f172a' : '#ffffff',
              borderWidth: 2,
            },
            label: {
              show: true,
              color: t.text,
              fontSize: 11,
              formatter: '{b}: {d}%',
            },
            emphasis: {
              scale: true,
              scaleSize: 6,
              label: { show: true, fontWeight: 'bold', fontSize: 13 },
            },
            data: items,
          },
        ],
      });
    }

    /* 4. SCATTER (+ OLS Regression Line) */
    if (data.chart_type === 'scatter') {
      const pts = data.points || [];
      const groups = {};
      pts.forEach((p) => {
        const g = p.group || (data.y_field || 'Точки');
        if (!groups[g]) groups[g] = [];
        groups[g].push([p.x, p.y]);
      });
      const series = Object.entries(groups).map(([name, coords], idx) => ({
        name,
        type: 'scatter',
        symbolSize: 9,
        itemStyle: {
          color: PALETTE[idx % PALETTE.length],
          opacity: 0.85,
          borderColor: isDark ? '#0f172a' : '#ffffff',
          borderWidth: 1,
        },
        emphasis: { scale: 1.45, focus: 'series' },
        data: coords,
      }));

      if (data.regression && pts.length >= 2) {
        const xs = pts.map((p) => p.x);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const { slope, intercept, r2 } = data.regression;
        series.push({
          name: 'Регресія OLS (R²=' + Number(r2).toFixed(3) + ')',
          type: 'line',
          showSymbol: false,
          lineStyle: { width: 2.5, type: 'dashed', color: '#f43f5e' },
          itemStyle: { color: '#f43f5e' },
          data: [
            [minX, Number((intercept + slope * minX).toFixed(4))],
            [maxX, Number((intercept + slope * maxX).toFixed(4))],
          ],
          tooltip: { show: false },
        });
      }

      return Object.assign({}, commonAnim, {
        color: PALETTE,
        backgroundColor: t.bg,
        toolbox: baseToolbox(opts.title || 'scatter_ols', isDark, forPrint),
        tooltip: Object.assign(commonTooltip('item'), {
          formatter: (p) => {
            if (p.seriesType === 'line') return '';
            return (
              '<div style="font-weight:600;margin-bottom:4px;">' + p.seriesName + '</div>' +
              '<div>' + (data.x_field || 'X') + ': <b>' + fmt(p.data[0]) + '</b></div>' +
              '<div>' + (data.y_field || 'Y') + ': <b>' + fmt(p.data[1]) + '</b></div>'
            );
          },
        }),
        legend: {
          show: true,
          type: 'scroll',
          top: 2,
          left: 0,
          right: forPrint ? 0 : 75,
          textStyle: { color: t.muted, fontSize: 12 },
          selectedMode: true,
        },
        grid: { left: 60, right: 26, top: 46, bottom: 48, containLabel: true },
        xAxis: {
          type: 'value',
          name: data.x_field || '',
          nameLocation: 'middle',
          nameGap: 28,
          scale: true,
          nameTextStyle: { color: t.muted, fontWeight: 600 },
          splitLine: { lineStyle: { color: t.grid, type: 'dashed' } },
          axisLabel: { color: t.muted, fontSize: 11, formatter: (v) => fmt(v) },
        },
        yAxis: {
          type: 'value',
          name: data.y_field || '',
          nameTextStyle: { color: t.muted, fontWeight: 600 },
          scale: true,
          splitLine: { lineStyle: { color: t.grid, type: 'dashed' } },
          axisLabel: { color: t.muted, fontSize: 11, formatter: (v) => fmt(v) },
        },
        dataZoom: forPrint
          ? []
          : [
              { type: 'inside', xAxisIndex: 0 },
              { type: 'inside', yAxisIndex: 0 },
            ],
        series,
      });
    }

    /* 5. HISTOGRAM */
    if (data.chart_type === 'histogram') {
      const counts = data.counts || [];
      const labels = data.labels || [];
      const total = counts.reduce((acc, v) => acc + v, 0) || 1;
      return Object.assign({}, commonAnim, {
        backgroundColor: t.bg,
        toolbox: baseToolbox(opts.title || 'histogram', isDark, forPrint),
        tooltip: Object.assign(commonTooltip('axis'), {
          axisPointer: { type: 'shadow' },
          formatter: (params) => {
            const p = params[0];
            if (!p) return '';
            const pct = ((p.value / total) * 100).toFixed(1);
            return (
              '<div style="font-weight:600;margin-bottom:4px;">Інтервал: ' + p.name + '</div>' +
              '<div>Частота: <b>' + p.value + '</b> записів (' + pct + '%)</div>'
            );
          },
        }),
        legend: {
          show: true,
          top: 2,
          left: 0,
          textStyle: { color: t.muted, fontSize: 12 },
          selectedMode: true,
        },
        grid: { left: 50, right: 20, top: 44, bottom: 54, containLabel: true },
        xAxis: {
          type: 'category',
          name: data.field || '',
          nameLocation: 'middle',
          nameGap: 36,
          nameTextStyle: { color: t.muted, fontWeight: 600 },
          data: labels,
          axisLine: { lineStyle: { color: t.axis } },
          axisLabel: { color: t.muted, fontSize: 11, rotate: labels.length > 8 ? 22 : 0 },
        },
        yAxis: {
          type: 'value',
          name: 'Частота',
          nameTextStyle: { color: t.muted },
          splitLine: { lineStyle: { color: t.grid, type: 'dashed' } },
          axisLabel: { color: t.muted, fontSize: 11 },
        },
        dataZoom: forPrint ? [] : [{ type: 'inside', xAxisIndex: 0 }],
        series: [
          {
            name: 'Частота (' + (data.field || '') + ')',
            type: 'bar',
            barWidth: '94%',
            itemStyle: {
              borderRadius: [5, 5, 0, 0],
              color: new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: '#06b6d4' },
                { offset: 1, color: '#0284c7' },
              ]),
            },
            data: counts,
          },
        ],
      });
    }

    /* 6. HEATMAP (Кореляційна матриця Пірсона) */
    if (data.chart_type === 'heatmap') {
      const corr = data.correlation || { fields: [], matrix: [] };
      const fields = corr.fields || [];
      const matrix = corr.matrix || [];
      if (!fields.length) {
        return {
          backgroundColor: t.bg,
          graphic: {
            type: 'text',
            left: 'center',
            top: 'middle',
            style: { text: 'Недостатньо числових полів для кореляційної матриці', fill: t.muted, fontSize: 13 },
          },
        };
      }
      const heatData = [];
      for (let i = 0; i < fields.length; i++) {
        for (let j = 0; j < fields.length; j++) {
          const v = matrix[i] && matrix[i][j] !== null && matrix[i][j] !== undefined ? Number(matrix[i][j]) : null;
          heatData.push([j, fields.length - 1 - i, v]);
        }
      }

      return Object.assign({}, commonAnim, {
        backgroundColor: t.bg,
        toolbox: baseToolbox(opts.title || 'correlation_heatmap', isDark, forPrint),
        tooltip: Object.assign(commonTooltip('item'), {
          formatter: (p) => {
            const xField = fields[p.data[0]];
            const yField = fields[fields.length - 1 - p.data[1]];
            const r = p.data[2];
            return (
              '<div style="font-weight:600;margin-bottom:4px;">' + yField + ' × ' + xField + '</div>' +
              '<div>Коефіцієнт Пірсона (r): <b>' + (r === null ? '—' : r.toFixed(4)) + '</b></div>' +
              '<div style="opacity:0.85;">' + interpretCorrelation(r) + '</div>'
            );
          },
        }),
        grid: { left: 96, right: 64, top: 28, bottom: 80, containLabel: true },
        xAxis: {
          type: 'category',
          data: fields,
          splitArea: { show: false },
          axisLabel: { color: t.muted, fontSize: 11, rotate: fields.length > 5 ? 28 : 0 },
          axisLine: { lineStyle: { color: t.axis } },
        },
        yAxis: {
          type: 'category',
          data: fields.slice().reverse(),
          splitArea: { show: false },
          axisLabel: { color: t.muted, fontSize: 11 },
          axisLine: { lineStyle: { color: t.axis } },
        },
        visualMap: {
          min: -1,
          max: 1,
          calculable: !forPrint,
          orient: 'vertical',
          right: 8,
          top: 'center',
          text: ['+1', '-1'],
          textStyle: { color: t.muted, fontSize: 11 },
          inRange: {
            color: ['#e11d48', '#fda4af', '#f1f5f9', '#93c5fd', '#4f46e5'],
          },
        },
        series: [
          {
            name: 'Пірсон r',
            type: 'heatmap',
            data: heatData,
            itemStyle: { borderColor: isDark ? '#0f172a' : '#ffffff', borderWidth: 2, borderRadius: 4 },
            label: {
              show: fields.length <= 9,
              fontSize: 11,
              fontWeight: 600,
              color: '#0f172a',
              formatter: (p) => (p.data[2] === null || p.data[2] === undefined ? '—' : Number(p.data[2]).toFixed(2)),
            },
            emphasis: {
              itemStyle: { shadowBlur: 10, shadowColor: 'rgba(15,23,42,0.35)' },
            },
          },
        ],
      });
    }

    return { backgroundColor: t.bg };
  }

  /* Генерація світлого PNG для друкованого PDF-звіту незалежно від теми UI */
  function renderLightPrintPng(data, opts = {}) {
    return new Promise((resolve) => {
      try {
        const container = document.createElement('div');
        container.style.position = 'fixed';
        container.style.left = '-9999px';
        container.style.top = '0';
        container.style.width = (opts.width || 900) + 'px';
        container.style.height = (opts.height || 400) + 'px';
        document.body.appendChild(container);
        const chart = window.echarts.init(container, null, { renderer: 'canvas' });
        const option = buildOption(data, Object.assign({}, opts, { isDark: false, forPrint: true }));
        chart.setOption(option);
        setTimeout(() => {
          const url = chart.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#ffffff' });
          chart.dispose();
          container.remove();
          resolve(url);
        }, 120);
      } catch (e) {
        resolve('');
      }
    });
  }

  window.AnalytixCharts = {
    PALETTE,
    buildOption,
    interpretCorrelation,
    renderLightPrintPng,
  };
})();
