/* AnalytixViz v2.0 — бічна навігація з урахуванням прав доступу (RBAC) */
(function () {
  const { Icons } = window.Analytix;

  window.Analytix.SidebarNav = function SidebarNav({
    activeView,
    onSelectView,
    user,
    mobileOpen,
    onCloseMobile,
  }) {
    const canImport = Boolean(user && (user.role === 'admin' || user.role === 'analyst'));
    const isAdmin = Boolean(user && user.role === 'admin');

    const items = [
      { id: 'dashboard', label: 'Огляд (Дашборд)', icon: Icons.Dashboard, show: true },
      { id: 'builder', label: 'Конструктор графіків', icon: Icons.ChartBar, show: true },
      { id: 'stats', label: 'Статистика і кореляція', icon: Icons.Sigma, show: true },
      { id: 'table', label: 'Таблиця записів', icon: Icons.Table, show: true },
      { id: 'saved', label: 'Збережені графіки', icon: Icons.Bookmark, show: true },
      { id: 'import', label: 'Імпорт CSV / JSON', icon: Icons.Upload, show: canImport },
      { id: 'admin', label: 'Адмін-панель', icon: Icons.Shield, show: isAdmin },
    ].filter((item) => item.show);

    const navContent = (
      <div className="flex flex-col h-full py-4 px-3">
        <div className="flex items-center justify-between lg:hidden mb-4 px-1">
          <span className="text-sm font-bold text-slate-900 dark:text-white">Розділи</span>
          <button
            type="button"
            onClick={onCloseMobile}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Icons.Close className="w-4 h-4" />
          </button>
        </div>

        <nav className="space-y-1 flex-1">
          {items.map((item) => {
            const IconCmp = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectView(item.id);
                  onCloseMobile();
                }}
                className={
                  'w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-all text-left ' +
                  (active
                    ? 'bg-brand-600 text-white shadow-sm shadow-brand-600/20'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white')
                }
              >
                <IconCmp className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-4 p-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
          <div className="font-semibold text-slate-700 dark:text-slate-200">
            Рівень доступу: {user ? user.role : 'guest'}
          </div>
          {!user && <p>Перегляд публічних наборів, фільтрація, графіки та звіти.</p>}
          {user && user.role === 'viewer' && <p>Тільки перегляд, фільтрація, тимчасові графіки та звіти.</p>}
          {user && user.role === 'analyst' && <p>Імпорт, власні графіки, експорт CSV/JSON та звіти.</p>}
          {user && user.role === 'admin' && <p>Повний доступ: користувачі, аудит, усі набори та графіки.</p>}
        </div>
      </div>
    );

    return (
      <>
        {/* Десктопний сайдбар */}
        <aside className="hidden lg:block w-60 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 no-print">
          <div className="sticky top-16 h-[calc(100vh-4rem)]">{navContent}</div>
        </aside>

        {/* Мобільна шторка */}
        {mobileOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex no-print">
            <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={onCloseMobile} />
            <aside className="relative z-50 w-64 max-w-[80vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shadow-2xl h-full">
              {navContent}
            </aside>
          </div>
        )}
      </>
    );
  };
})();
