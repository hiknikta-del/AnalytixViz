/* AnalytixViz v2.0 — API клієнт та допоміжні утиліти (без жодного хардкоду тестових даних) */
(function () {
  const TOKEN_KEY = 'analytix_token';

  const ROLE_META = {
    admin: {
      label: 'Адміністратор',
      shortLabel: 'admin',
      badgeClass: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800/70',
      dotClass: 'bg-rose-500',
    },
    analyst: {
      label: 'Аналітик',
      shortLabel: 'analyst',
      badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/70 dark:text-indigo-300 dark:border-indigo-800/70',
      dotClass: 'bg-indigo-500',
    },
    viewer: {
      label: 'Спостерігач',
      shortLabel: 'viewer',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800/70',
      dotClass: 'bg-emerald-500',
    },
  };

  const CHART_TYPE_LABELS = {
    bar: 'Стовпчикова (Bar)',
    line: 'Лінійна (Line + SMA)',
    pie: 'Кільцева / Секторна (Pie)',
    scatter: 'Розсіювання + OLS (Scatter)',
    histogram: 'Гістограма (Histogram)',
    heatmap: 'Матриця кореляцій (Heatmap)',
  };

  const AGG_LABELS = {
    sum: 'Сума (SUM)',
    avg: 'Середнє (AVG)',
    count: 'Кількість (COUNT)',
    median: 'Медіана (MEDIAN)',
    min: 'Мінімум (MIN)',
    max: 'Максимум (MAX)',
    none: 'Без агрегації',
  };

  function getToken() {
    try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
  }

  function setToken(token) {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {}
  }

  async function apiFetch(url, options = {}) {
    const token = getToken();
    const headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
    if (token) headers['Authorization'] = 'Bearer ' + token;

    const resp = await fetch(url, Object.assign({ credentials: 'same-origin' }, options, { headers }));
    const contentType = resp.headers.get('Content-Type') || '';
    if (!resp.ok) {
      let msg = 'Помилка запиту (' + resp.status + ')';
      if (contentType.includes('application/json')) {
        try {
          const data = await resp.json();
          if (data && data.error) msg = data.error;
        } catch {}
      }
      const err = new Error(msg);
      err.status = resp.status;
      throw err;
    }
    if (contentType.includes('application/json')) return resp.json();
    return resp.text();
  }

  function buildFilterParams(search, eqFilters, rangeFilters) {
    const p = new URLSearchParams();
    if (search && search.trim()) p.set('search', search.trim());
    const cleanEq = {};
    if (eqFilters) {
      Object.entries(eqFilters).forEach(([k, v]) => {
        if (v !== undefined && v !== null && String(v) !== '') cleanEq[k] = String(v);
      });
    }
    if (Object.keys(cleanEq).length > 0) p.set('filters', JSON.stringify(cleanEq));
    if (rangeFilters) {
      Object.entries(rangeFilters).forEach(([field, bounds]) => {
        if (bounds && bounds.min !== '' && bounds.min !== undefined && bounds.min !== null) {
          p.set('min_' + field, String(bounds.min));
        }
        if (bounds && bounds.max !== '' && bounds.max !== undefined && bounds.max !== null) {
          p.set('max_' + field, String(bounds.max));
        }
      });
    }
    return p;
  }

  /* Динамічний placeholder поля пошуку без жодного хардкоду із тестових наборів */
  function buildDynamicSearchPlaceholder(dataset, distinctValues) {
    if (!dataset || !Array.isArray(dataset.columns) || dataset.columns.length === 0) {
      return 'Пошук за всіма полями набору...';
    }
    const samples = [];
    if (distinctValues && typeof distinctValues === 'object') {
      const catCols = dataset.columns.filter((c) => c.type === 'categorical');
      for (const col of catCols) {
        const vals = distinctValues[col.name] || [];
        if (vals.length > 0 && samples.length < 2) {
          const sampleVal = String(vals[0]).trim();
          if (sampleVal && sampleVal.length <= 24) samples.push(sampleVal);
        }
      }
    }
    const colNames = dataset.columns.slice(0, 3).map((c) => c.name).join(', ');
    if (samples.length >= 2) {
      return 'Пошук за полями (' + colNames + '), напр.: ' + samples[0] + ', ' + samples[1] + '...';
    }
    if (samples.length === 1) {
      return 'Пошук за полями (' + colNames + '), напр.: ' + samples[0] + '...';
    }
    return 'Пошук за всіма полями (' + colNames + ')...';
  }

  function fmtNum(val, decimals = null) {
    if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) return '—';
    const num = Number(val);
    if (decimals !== null) {
      return num.toLocaleString('uk-UA', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    }
    if (Math.abs(num) >= 1000) {
      return num.toLocaleString('uk-UA', { maximumFractionDigits: 1 });
    }
    return num.toLocaleString('uk-UA', { maximumFractionDigits: 2 });
  }

  function fmtDateTime(isoStr) {
    if (!isoStr) return '—';
    try {
      return new Date(isoStr).toLocaleString('uk-UA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return String(isoStr);
    }
  }

  async function downloadDatasetExport(datasetId, format, search, eqFilters, rangeFilters) {
    const p = buildFilterParams(search, eqFilters, rangeFilters);
    p.set('format', format);
    const token = getToken();
    const headers = token ? { Authorization: 'Bearer ' + token } : {};
    const resp = await fetch('/api/datasets/' + datasetId + '/export?' + p.toString(), {
      credentials: 'same-origin',
      headers,
    });
    if (!resp.ok) {
      let msg = 'Не вдалося експортувати (' + resp.status + ')';
      try {
        const d = await resp.json();
        if (d.error) msg = d.error;
      } catch {}
      throw new Error(msg);
    }
    const blob = await resp.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = 'dataset_' + datasetId + '_export.' + format;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
  }

  window.AnalytixAPI = {
    ROLE_META,
    CHART_TYPE_LABELS,
    AGG_LABELS,
    getToken,
    setToken,
    apiFetch,
    buildFilterParams,
    buildDynamicSearchPlaceholder,
    fmtNum,
    fmtDateTime,
    downloadDatasetExport,
  };
})();
