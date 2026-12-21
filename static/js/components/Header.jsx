/* AnalytixViz v2.0 — стабільна уніфікована навігаційна панель (хедер) на всіх сторінках */
(function () {
  const { Icons } = window.Analytix;
  const { ROLE_META } = window.AnalytixAPI;

  window.Analytix.Header = function Header({
    user,
    datasets,
    currentDataset,
    onSelectDataset,
    onOpenAuth,
    onLogout,
    isDark,
    onToggleTheme,
    onOpenReport,
    onExport,
    onToggleMobileNav,
  }) {
    const canExport = Boolean(user && (user.role === 'admin' || user.role === 'analyst'));
    const roleMeta = user ? ROLE_META[user.role] || ROLE_META.viewer : null;

    return (
      <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-3 sm:px-5 flex items-center justify-between gap-3 no-print">
        {/* Ліва частина: мобільне меню + бренд + вибір активного набору */}
        <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
          <button
            type="button"
            onClick={onToggleMobileNav}
            className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Меню навігації"
          >
            <Icons.Menu className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 rounded-xl bg-brand-600 text-white flex items-center justify-center shadow-sm">
              <Icons.Logo className="w-5 h-5" />
            </div>
            <div className="hidden sm:block leading-tight">
              <div className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
                Analytix<span className="text-brand-600 dark:text-brand-400">Viz</span>
              </div>
              <div className="text-[10px] font-medium text-slate-400 dark:text-slate-500">v2.0 · Аналітика</div>
            </div>
          </div>

          <div className="h-6 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block" />

          <div className="flex items-center gap-2 min-w-0">
            <select
              aria-label="Активний набір даних"
              value={currentDataset ? String(currentDataset.id) : ''}
              onChange={(e) => onSelectDataset(Number(e.target.value))}
              className="max-w-[180px] sm:max-w-[290px] truncate text-xs sm:text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              {datasets.length === 0 && <option value="">Немає доступних наборів</option>}
              {datasets.map((ds) => (
                <option key={ds.id} value={String(ds.id)}>
                  {ds.is_public ? '' : '🔒 '}{ds.name}
                </option>
              ))}
            </select>

            {currentDataset && (
              <span className="hidden xl:inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shrink-0">
                {currentDataset.is_public ? (
                  <Icons.Globe className="w-3 h-3 text-emerald-500" />
                ) : (
                  <Icons.Lock className="w-3 h-3 text-amber-500" />
                )}
                {currentDataset.row_count} ряд. · {currentDataset.columns.length} пол.
              </span>
            )}
          </div>
        </div>

        {/* Права частина: дії зі звітом/експортом + тема + стабільний блок авторизації */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {canExport && currentDataset && (
            <div className="hidden md:flex items-center gap-1">
              <button
                type="button"
                onClick={() => onExport('csv')}
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title="Експортувати відфільтровані дані у CSV"
              >
                CSV
              </button>
              <button
                type="button"
                onClick={() => onExport('json')}
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title="Експортувати відфільтровані дані у JSON"
              >
                JSON
              </button>
            </div>
          )}

          {currentDataset && (
            <button
              type="button"
              onClick={onOpenReport}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-xl bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition-colors"
              title="Сформувати друкований звіт (PDF / Друк)"
            >
              <Icons.Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Звіт (PDF)</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title={isDark ? 'Увімкнути світлу тему' : 'Увімкнути темну тему'}
            aria-label="Перемкнути тему"
          >
            {isDark ? <Icons.Sun className="w-4 h-4" /> : <Icons.Moon className="w-4 h-4" />}
          </button>

          <div className="h-6 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block" />

          {/* Чітка логіка авторизації: Гість vs Авторизований */}
          {!user ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Icons.Login className="w-3.5 h-3.5" />
                <span>Увійти</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 transition-opacity"
              >
                <Icons.UserPlus className="w-3.5 h-3.5" />
                <span>Реєстрація</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                <div className="w-6 h-6 rounded-full bg-brand-600 text-white text-xs font-bold flex items-center justify-center uppercase">
                  {user.username.slice(0, 1)}
                </div>
                <span className="hidden sm:inline text-xs font-semibold text-slate-800 dark:text-slate-100 max-w-[110px] truncate">
                  {user.username}
                </span>
                <span className={'inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded-md border ' + roleMeta.badgeClass}>
                  <span className={'w-1.5 h-1.5 rounded-full ' + roleMeta.dotClass} />
                  {user.role}
                </span>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-rose-200 dark:border-rose-900/70 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                title="Вийти з облікового запису"
              >
                <Icons.Logout className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Вийти</span>
              </button>
            </div>
          )}
        </div>
      </header>
    );
  };
})();
