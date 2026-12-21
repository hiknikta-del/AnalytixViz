/* AnalytixViz v2.0 — модуль імпорту CSV / JSON (доступний для admin та analyst) */
(function () {
  const { useState, useMemo } = React;
  const { Icons } = window.Analytix;
  const { apiFetch } = window.AnalytixAPI;

  window.Analytix.ImportView = function ImportView({ user, onImported, onNotify }) {
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [sourceType, setSourceType] = useState('csv');
    const [isPublic, setIsPublic] = useState(true);
    const [content, setContent] = useState('');
    const [dragOver, setDragOver] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    const allowed = Boolean(user && (user.role === 'admin' || user.role === 'analyst'));

    // Попередній перегляд перших 5 рядків прямо в браузері
    const preview = useMemo(() => {
      const txt = content.trim();
      if (!txt) return null;
      try {
        if (sourceType === 'json') {
          let parsed = JSON.parse(txt);
          if (parsed && !Array.isArray(parsed)) parsed = parsed.records || parsed.data || [parsed];
          if (!Array.isArray(parsed) || !parsed.length || typeof parsed[0] !== 'object') return null;
          const cols = Object.keys(parsed[0]);
          return { cols, rows: parsed.slice(0, 5), totalHint: parsed.length };
        }
        const lines = txt.split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (lines.length < 2) return null;
        const first = lines[0];
        const delim = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length
          ? ';'
          : (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length
          ? '\t'
          : ',';
        const splitLine = (ln) => ln.split(delim).map((s) => s.trim().replace(/^"|"$/g, ''));
        const cols = splitLine(lines[0]);
        const rows = lines.slice(1, 6).map((ln) => {
          const cells = splitLine(ln);
          const obj = {};
          cols.forEach((c, i) => { obj[c] = cells[i] ?? ''; });
          return obj;
        });
        return { cols, rows, totalHint: lines.length - 1 };
      } catch {
        return null;
      }
    }, [content, sourceType]);

    if (!allowed) {
      return (
        <div className="max-w-xl mx-auto mt-10 p-8 bg-white dark:bg-slate-900 rounded-2xl border border-rose-200 dark:border-rose-900 text-center space-y-2 view-animate">
          <Icons.Lock className="w-8 h-8 text-rose-500 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Доступ обмежено (403)</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Імпортувати нові набори даних можуть лише користувачі з ролями <b>analyst</b> або <b>admin</b>.
          </p>
        </div>
      );
    }

    const loadFile = (file) => {
      if (!file) return;
      if (!name.trim()) setName(file.name.replace(/\.(csv|json|txt)$/i, ''));
      setSourceType(file.name.toLowerCase().endsWith('.json') ? 'json' : 'csv');
      const reader = new FileReader();
      reader.onload = () => setContent(String(reader.result || ''));
      reader.readAsText(file, 'UTF-8');
    };

    const handleSubmit = async (e) => {
      e.preventDefault();
      if (!name.trim() || !content.trim()) {
        onNotify('Вкажіть назву та додайте вміст файлу CSV/JSON.', 'error');
        return;
      }
      setSubmitting(true);
      try {
        const res = await apiFetch('/api/datasets', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            description: description.trim(),
            source_type: sourceType,
            is_public: isPublic,
            content,
          }),
        });
        onNotify('Успішно імпортовано «' + res.dataset.name + '» (' + res.dataset.row_count + ' рядків).', 'success');
        setName('');
        setDescription('');
        setContent('');
        onImported(res.dataset.id);
      } catch (err) {
        onNotify(err.message || 'Помилка імпорту.', 'error');
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <div className="space-y-5 max-w-4xl view-animate">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            Імпорт власного набору даних
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Підтримуються CSV (роздільник кома, крапка з комою або табуляція, UTF-8) та масиви JSON (до 25 000 рядків)
          </p>
        </div>

        <form onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-5 sm:p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Назва набору *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Введіть назву набору даних"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Формат</label>
              <select
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value="csv">CSV</option>
                <option value="json">JSON</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Видимість</label>
              <select
                value={isPublic ? '1' : '0'}
                onChange={(e) => setIsPublic(e.target.value === '1')}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value="1">Публічний</option>
                <option value="0">Приватний</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Опис набору</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Короткий опис структури або джерела даних"
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              loadFile(e.dataTransfer.files?.[0]);
            }}
            className={
              'border-2 border-dashed rounded-2xl p-6 text-center transition-colors ' +
              (dragOver
                ? 'border-brand-500 bg-brand-50/50 dark:bg-brand-950/30'
                : 'border-slate-300 dark:border-slate-700 hover:border-brand-400')
            }
          >
            <Icons.Upload className="w-7 h-7 text-brand-500 mx-auto mb-2" />
            <div className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Перетягніть файл сюди або оберіть з комп’ютера
            </div>
            <input
              type="file"
              accept=".csv,.json,.txt"
              onChange={(e) => loadFile(e.target.files?.[0])}
              className="mt-3 text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-brand-50 file:text-brand-700 dark:file:bg-brand-950 dark:file:text-brand-300 hover:file:bg-brand-100 cursor-pointer"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Або вставте текст даних ({sourceType.toUpperCase()})
            </label>
            <textarea
              rows={6}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={
                sourceType === 'csv'
                  ? 'col_date,col_group,col_metric\n2026-01,GroupA,100\n2026-02,GroupB,145'
                  : '[{"field_a": "Item1", "field_b": 100}, {"field_a": "Item2", "field_b": 145}]'
              }
              className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          {preview && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 p-3 space-y-2">
              <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                Попередній перегляд: ~{preview.totalHint} рядків, {preview.cols.length} колонок
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] text-left">
                  <thead>
                    <tr className="text-slate-500">
                      {preview.cols.map((c) => (
                        <th key={c} className="px-2 py-1 font-semibold whitespace-nowrap">{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((r, i) => (
                      <tr key={i} className="border-t border-emerald-200/50 dark:border-emerald-900/50">
                        {preview.cols.map((c) => (
                          <td key={c} className="px-2 py-1 whitespace-nowrap">{String(r[c] ?? '')}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white shadow-sm transition-colors"
            >
              <Icons.Upload className="w-4 h-4" />
              {submitting ? 'Імпортування…' : 'Завантажити до бази даних'}
            </button>
          </div>
        </form>
      </div>
    );
  };
})();
