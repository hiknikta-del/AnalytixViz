/* AnalytixViz v2.0 — панель адміністратора (користувачі, журнал аудиту, усі набори) */
(function () {
  const { useState, useEffect } = React;
  const { Icons } = window.Analytix;
  const { apiFetch, ROLE_META, fmtDateTime } = window.AnalytixAPI;

  window.Analytix.AdminView = function AdminView({
    user,
    datasets,
    onToggleVisibility,
    onDeleteDataset,
    onNotify,
  }) {
    const [tab, setTab] = useState('users');
    const [users, setUsers] = useState([]);
    const [logs, setLogs] = useState([]);
    const [actionFilter, setActionFilter] = useState('');
    const [logSearch, setLogSearch] = useState('');
    const [loading, setLoading] = useState(false);

    const isAdmin = Boolean(user && user.role === 'admin');

    const loadUsers = async () => {
      setLoading(true);
      try {
        const res = await apiFetch('/api/users');
        setUsers(res.users || []);
      } catch (err) {
        onNotify(err.message || 'Помилка завантаження користувачів.', 'error');
      } finally {
        setLoading(false);
      }
    };

    const loadLogs = async () => {
      setLoading(true);
      try {
        const qs = actionFilter ? '?action=' + encodeURIComponent(actionFilter) : '';
        const res = await apiFetch('/api/audit' + qs);
        setLogs(res.logs || []);
      } catch (err) {
        onNotify(err.message || 'Помилка завантаження журналу аудиту.', 'error');
      } finally {
        setLoading(false);
      }
    };

    useEffect(() => {
      if (!isAdmin) return;
      if (tab === 'users') loadUsers();
      if (tab === 'audit') loadLogs();
    }, [isAdmin, tab, actionFilter]);

    if (!isAdmin) {
      return (
        <div className="max-w-xl mx-auto mt-10 p-8 bg-white dark:bg-slate-900 rounded-2xl border border-rose-200 dark:border-rose-900 text-center space-y-2 view-animate">
          <Icons.Lock className="w-8 h-8 text-rose-500 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Доступ заборонено (403)</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Адмін-панель доступна виключно користувачам із роллю <b>admin</b>.
          </p>
        </div>
      );
    }

    const handleRoleChange = async (targetUser, newRole) => {
      if (targetUser.role === newRole) return;
      try {
        await apiFetch('/api/users/' + targetUser.id + '/role', {
          method: 'PATCH',
          body: JSON.stringify({ role: newRole }),
        });
        onNotify('Роль «' + targetUser.username + '» змінено на ' + newRole + '.', 'success');
        loadUsers();
      } catch (err) {
        onNotify(err.message || 'Не вдалося змінити роль.', 'error');
      }
    };

    const handleDeleteUser = async (targetUser) => {
      if (!confirm('Видалити користувача «' + targetUser.username + '» та всі його набори?')) return;
      try {
        await apiFetch('/api/users/' + targetUser.id, { method: 'DELETE' });
        onNotify('Користувача видалено.', 'success');
        loadUsers();
      } catch (err) {
        onNotify(err.message || 'Помилка видалення користувача.', 'error');
      }
    };

    const filteredLogs = logs.filter((l) => {
      if (!logSearch.trim()) return true;
      const q = logSearch.trim().toLowerCase();
      return (
        String(l.username).toLowerCase().includes(q) ||
        String(l.action).toLowerCase().includes(q) ||
        String(l.details).toLowerCase().includes(q)
      );
    });

    const uniqueActions = Array.from(new Set(logs.map((l) => l.action))).sort();

    return (
      <div className="space-y-5 view-animate">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            Панель адміністратора
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Керування ролями RBAC, перегляд журналу аудиту та контроль усіх наборів даних
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800 gap-1">
          {[
            { id: 'users', label: 'Користувачі', icon: Icons.Users },
            { id: 'audit', label: 'Журнал аудиту', icon: Icons.FileText },
            { id: 'datasets', label: 'Усі набори (' + datasets.length + ')', icon: Icons.Database },
          ].map((t) => {
            const IconCmp = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={
                  'inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all ' +
                  (tab === t.id
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900')
                }
              >
                <IconCmp className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {tab === 'users' && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Користувач</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Роль (RBAC)</th>
                    <th className="px-3 py-3 text-right">Наборів</th>
                    <th className="px-3 py-3 text-right">Графіків</th>
                    <th className="px-4 py-3">Створено</th>
                    <th className="px-4 py-3 text-right">Дія</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {users.map((u) => {
                    const rm = ROLE_META[u.role] || ROLE_META.viewer;
                    const isSelf = u.id === user.id;
                    return (
                      <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 tabular-nums text-slate-400">#{u.id}</td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">
                          {u.username}
                          {isSelf && <span className="ml-1.5 text-[10px] text-brand-500">(ви)</span>}
                        </td>
                        <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400">{u.email}</td>
                        <td className="px-4 py-2.5">
                          <select
                            disabled={isSelf}
                            value={u.role}
                            onChange={(e) => handleRoleChange(u, e.target.value)}
                            className={'px-2.5 py-1 text-xs font-semibold rounded-lg border disabled:opacity-60 ' + rm.badgeClass}
                          >
                            <option value="admin">admin</option>
                            <option value="analyst">analyst</option>
                            <option value="viewer">viewer</option>
                          </select>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{u.datasets_count}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{u.charts_count}</td>
                        <td className="px-4 py-2.5 text-xs text-slate-500">{fmtDateTime(u.created_at)}</td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => handleDeleteUser(u)}
                            className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-30"
                            title="Видалити користувача"
                          >
                            <Icons.Trash className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {!loading && users.length === 0 && (
                    <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400">Користувачів не знайдено.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'audit' && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Пошук у журналі аудиту..."
                className="flex-1 min-w-[200px] px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                className="px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="">Усі події</option>
                {uniqueActions.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
              <button
                type="button"
                onClick={loadLogs}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Icons.Refresh className="w-3.5 h-3.5" />
                Оновити
              </button>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
              <div className="overflow-x-auto max-h-[540px]">
                <table className="w-full text-xs text-left">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="px-4 py-3">ID</th>
                      <th className="px-4 py-3">Час</th>
                      <th className="px-4 py-3">Користувач</th>
                      <th className="px-4 py-3">Подія</th>
                      <th className="px-4 py-3">Об’єкт</th>
                      <th className="px-4 py-3">Деталі</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredLogs.map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-2 tabular-nums text-slate-400">#{l.id}</td>
                        <td className="px-4 py-2 whitespace-nowrap text-slate-500">{fmtDateTime(l.created_at)}</td>
                        <td className="px-4 py-2 font-semibold text-slate-900 dark:text-white">{l.username}</td>
                        <td className="px-4 py-2">
                          <span className="px-2 py-0.5 rounded-md font-mono text-[11px] bg-slate-100 dark:bg-slate-800 text-brand-700 dark:text-brand-300">
                            {l.action}
                          </span>
                        </td>
                        <td className="px-4 py-2 text-slate-500">{l.entity_type}{l.entity_id ? ' #' + l.entity_id : ''}</td>
                        <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{l.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {tab === 'datasets' && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Назва</th>
                    <th className="px-4 py-3">Власник</th>
                    <th className="px-4 py-3">Видимість</th>
                    <th className="px-3 py-3 text-right">Рядків</th>
                    <th className="px-4 py-3 text-right">Дії</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {datasets.map((ds) => (
                    <tr key={ds.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 tabular-nums text-slate-400">#{ds.id}</td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">{ds.name}</td>
                      <td className="px-4 py-2.5 text-slate-500">{ds.owner_name}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={
                            'inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-full ' +
                            (ds.is_public
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300')
                          }
                        >
                          {ds.is_public ? <Icons.Globe className="w-3 h-3" /> : <Icons.Lock className="w-3 h-3" />}
                          {ds.is_public ? 'Публічний' : 'Приватний'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{ds.row_count}</td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onToggleVisibility(ds)}
                            className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            {ds.is_public ? 'Приховати' : 'Опублікувати'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteDataset(ds)}
                            className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <Icons.Trash className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  };
})();