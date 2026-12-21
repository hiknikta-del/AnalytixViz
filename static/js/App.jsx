/* AnalytixViz v2.0 — кореневий компонент SPA-додатку */
(function () {
  const { useState, useEffect, useCallback } = React;
  const {
    Header,
    SidebarNav,
    FiltersBar,
    AuthModal,
    DashboardView,
    BuilderView,
    StatsView,
    TableView,
    ImportView,
    SavedChartsView,
    AdminView,
    PrintReportModal,
  } = window.Analytix;
  const { apiFetch, setToken, downloadDatasetExport } = window.AnalytixAPI;

  function App() {
    const [isDark, setIsDark] = useState(() => {
      try { return localStorage.getItem('analytix_theme') === 'dark'; } catch { return false; }
    });
    const [user, setUser] = useState(null);
    const [datasets, setDatasets] = useState([]);
    const [currentDataset, setCurrentDataset] = useState(null);
    const [distinctValues, setDistinctValues] = useState({});
    const [view, setView] = useState('dashboard');
    const [mobileNavOpen, setMobileNavOpen] = useState(false);
    const [sidebarOpen, setSidebarOpen] = useState(true);

    // Чернетка та застосовані фільтри
    const [search, setSearch] = useState('');
    const [eqFilters, setEqFilters] = useState({});
    const [appliedFilters, setAppliedFilters] = useState({ search: '', eq: {} });

    const [builderInitialConfig, setBuilderInitialConfig] = useState(null);
    const [reportChartSnapshot, setReportChartSnapshot] = useState(null);
    const [reportOpen, setReportOpen] = useState(false);
    const [authModal, setAuthModal] = useState({ open: false, mode: 'login' });
    const [toast, setToast] = useState(null);

    const notify = useCallback((message, type = 'info') => {
      setToast({ message, type, id: Date.now() });
    }, []);

    useEffect(() => {
      if (!toast) return;
      const t = setTimeout(() => setToast(null), 3600);
      return () => clearTimeout(t);
    }, [toast]);

    useEffect(() => {
      document.documentElement.classList.toggle('dark', isDark);
      try { localStorage.setItem('analytix_theme', isDark ? 'dark' : 'light'); } catch {}
    }, [isDark]);

    const loadDistinct = async (dsId) => {
      try {
        const res = await apiFetch('/api/datasets/' + dsId + '/distinct');
        setDistinctValues(res.values || {});
      } catch {
        setDistinctValues({});
      }
    };

    const selectDataset = useCallback(async (dsId, listOverride = null) => {
      const list = listOverride || datasets;
      const found = list.find((d) => d.id === Number(dsId));
      if (!found) return;
      setCurrentDataset(found);
      setSearch('');
      setEqFilters({});
      setAppliedFilters({ search: '', eq: {} });
      setReportChartSnapshot(null);
      await loadDistinct(found.id);
    }, [datasets]);

    const loadDatasets = useCallback(async (preferredId = null) => {
      try {
        const res = await apiFetch('/api/datasets');
        const list = res.datasets || [];
        setDatasets(list);
        if (!list.length) {
          setCurrentDataset(null);
          setDistinctValues({});
          return;
        }
        const target = list.find((d) => d.id === Number(preferredId)) || list[0];
        setCurrentDataset(target);
        setSearch('');
        setEqFilters({});
        setAppliedFilters({ search: '', eq: {} });
        setReportChartSnapshot(null);
        await loadDistinct(target.id);
      } catch (err) {
        notify(err.message || 'Не вдалося завантажити список наборів.', 'error');
      }
    }, [notify]);

    useEffect(() => {
      (async () => {
        try {
          const me = await apiFetch('/api/auth/me');
          setUser(me.user || null);
        } catch {
          setUser(null);
        }
        await loadDatasets();
      })();
    }, []);

    const handleAuthSuccess = async (loggedUser, message) => {
      setUser(loggedUser);
      notify(message, 'success');
      await loadDatasets(currentDataset?.id);
    };

    const handleLogout = async () => {
      try {
        await apiFetch('/api/auth/logout', { method: 'POST' });
      } catch {}
      setToken('');
      setUser(null);
      if (view === 'import' || view === 'admin' || view === 'settings') setView('dashboard');
      notify('Ви вийшли з облікового запису.', 'info');
      await loadDatasets();
    };

    const handleDeleteDataset = async (ds) => {
      if (!confirm('Видалити набір даних «' + ds.name + '» разом з усіма записами та графіками?')) return;
      try {
        await apiFetch('/api/datasets/' + ds.id, { method: 'DELETE' });
        notify('Набір «' + ds.name + '» видалено.', 'success');
        await loadDatasets();
      } catch (err) {
        notify(err.message || 'Помилка видалення набору.', 'error');
      }
    };

    const handleToggleVisibility = async (ds) => {
      try {
        const res = await apiFetch('/api/datasets/' + ds.id, {
          method: 'PATCH',
          body: JSON.stringify({ is_public: !ds.is_public }),
        });
        notify(
          res.dataset.is_public ? 'Набір тепер публічний.' : 'Набір переведено у приватний режим.',
          'success'
        );
        await loadDatasets(ds.id);
      } catch (err) {
        notify(err.message || 'Помилка зміни видимості.', 'error');
      }
    };

    const handleExport = async (format) => {
      if (!currentDataset) return;
      try {
        await downloadDatasetExport(currentDataset.id, format, appliedFilters.search, appliedFilters.eq, {});
        notify('Експортовано ' + format.toUpperCase() + '.', 'success');
      } catch (err) {
        notify(err.message || 'Помилка експорту.', 'error');
      }
    };

    const handleOpenSavedInBuilder = async (chart) => {
      if (!currentDataset || currentDataset.id !== chart.dataset_id) {
        await selectDataset(chart.dataset_id);
      }
      setBuilderInitialConfig(chart);
      setView('builder');
    };

    const showFilters = ['dashboard', 'builder', 'stats', 'table'].includes(view);
    const SettingsViewComp = window.Analytix.SettingsView;

    return (
      <>
        <div id="app-shell" className="min-h-screen flex flex-col">
          <Header
            user={user}
            datasets={datasets}
            currentDataset={currentDataset}
            onSelectDataset={(id) => selectDataset(id)}
            onOpenAuth={(mode) => setAuthModal({ open: true, mode })}
            onLogout={handleLogout}
            isDark={isDark}
            onToggleTheme={() => setIsDark((d) => !d)}
            onOpenReport={() => setReportOpen(true)}
            onExport={handleExport}
            onToggleMobileNav={() => setMobileNavOpen(true)}
          />

          <div className="flex flex-1 min-h-0">
            <div
              className={
                'shrink-0 transition-all duration-200 ' +
                (sidebarOpen ? '' : 'md:w-0 md:overflow-hidden md:pointer-events-none')
              }
            >
              <SidebarNav
                activeView={view}
                onSelectView={(v) => setView(v)}
                user={user}
                mobileOpen={mobileNavOpen}
                onCloseMobile={() => setMobileNavOpen(false)}
              />
            </div>

            <main className="flex-1 min-w-0 p-4 sm:p-6 max-w-[1600px] mx-auto w-full">
              <div className="flex items-center justify-between gap-2 mb-4 no-print">
                <button
                  type="button"
                  onClick={() => setSidebarOpen((o) => !o)}
                  className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <span>{sidebarOpen ? '«' : '»'}</span>
                  <span>{sidebarOpen ? 'Згорнути панель' : 'Показати панель'}</span>
                </button>

                {user && (
                  <button
                    type="button"
                    onClick={() => setView(view === 'settings' ? 'dashboard' : 'settings')}
                    className={
                      'ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ' +
                      (view === 'settings'
                        ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800')
                    }
                  >
                    <span>{view === 'settings' ? '← До дашборду' : 'Налаштування акаунту'}</span>
                  </button>
                )}
              </div>

              {showFilters && (
                <FiltersBar
                  dataset={currentDataset}
                  distinctValues={distinctValues}
                  search={search}
                  setSearch={setSearch}
                  eqFilters={eqFilters}
                  setEqFilters={setEqFilters}
                  onApply={() => setAppliedFilters({ search, eq: Object.assign({}, eqFilters) })}
                  onReset={() => {
                    setSearch('');
                    setEqFilters({});
                    setAppliedFilters({ search: '', eq: {} });
                  }}
                />
              )}

              {view === 'dashboard' && (
                <DashboardView
                  dataset={currentDataset}
                  user={user}
                  appliedFilters={appliedFilters}
                  isDark={isDark}
                  onDeleteDataset={handleDeleteDataset}
                  onToggleVisibility={handleToggleVisibility}
                  onPrimaryChartUpdate={(snap) => setReportChartSnapshot(snap)}
                />
              )}

              {view === 'builder' && (
                <BuilderView
                  dataset={currentDataset}
                  user={user}
                  appliedFilters={appliedFilters}
                  isDark={isDark}
                  initialConfig={builderInitialConfig}
                  onConsumeInitialConfig={() => setBuilderInitialConfig(null)}
                  onChartBuilt={(snap) => setReportChartSnapshot(snap)}
                  onNotify={notify}
                />
              )}

              {view === 'stats' && (
                <StatsView dataset={currentDataset} appliedFilters={appliedFilters} isDark={isDark} />
              )}

              {view === 'table' && (
                <TableView dataset={currentDataset} appliedFilters={appliedFilters} />
              )}

              {view === 'saved' && (
                <SavedChartsView
                  user={user}
                  currentDataset={currentDataset}
                  onOpenInBuilder={handleOpenSavedInBuilder}
                  onNotify={notify}
                />
              )}

              {view === 'import' && (
                <ImportView
                  user={user}
                  onImported={async (newDsId) => {
                    await loadDatasets(newDsId);
                    setView('dashboard');
                  }}
                  onNotify={notify}
                />
              )}

              {view === 'admin' && (
                <AdminView
                  user={user}
                  datasets={datasets}
                  onToggleVisibility={handleToggleVisibility}
                  onDeleteDataset={handleDeleteDataset}
                  onNotify={notify}
                />
              )}

              {view === 'settings' && (
                SettingsViewComp ? (
                  <SettingsViewComp
                    user={user}
                    onUserUpdated={async (updatedUser) => {
                      setUser(updatedUser);
                      await loadDatasets(currentDataset?.id);
                    }}
                    onNotify={notify}
                    onOpenAuth={(mode) => setAuthModal({ open: true, mode })}
                  />
                ) : (
                  <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-600 dark:text-slate-300">
                    Файл <b>SettingsView.jsx</b> ще не підключено в <b>index.html</b>.
                  </div>
                )
              )}
            </main>
          </div>
        </div>

        <AuthModal
          open={authModal.open}
          initialMode={authModal.mode}
          onClose={() => setAuthModal((m) => Object.assign({}, m, { open: false }))}
          onSuccess={handleAuthSuccess}
        />

        <PrintReportModal
          open={reportOpen}
          onClose={() => setReportOpen(false)}
          dataset={currentDataset}
          user={user}
          appliedFilters={appliedFilters}
          currentChartSnapshot={reportChartSnapshot}
        />

        {toast && (
          <div className="fixed bottom-5 right-5 z-50 no-print view-animate">
            <div
              className={
                'px-4 py-2.5 rounded-xl shadow-xl text-sm font-medium border ' +
                (toast.type === 'error'
                  ? 'bg-rose-600 text-white border-rose-500'
                  : toast.type === 'success'
                  ? 'bg-emerald-600 text-white border-emerald-500'
                  : 'bg-slate-900 text-white border-slate-700')
              }
            >
              {toast.message}
            </div>
          </div>
        )}
      </>
    );
  }

  const root = ReactDOM.createRoot(document.getElementById('root'));
  root.render(<App />);
})();