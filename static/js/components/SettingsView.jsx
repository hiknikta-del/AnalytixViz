/* AnalytixViz v2.0 — налаштування акаунту (статус доступу, пароль, демо-підписка analyst) */
(function () {
  const { useState } = React;
  const { Icons } = window.Analytix;
  const { apiFetch, ROLE_META } = window.AnalytixAPI;

  window.Analytix.SettingsView = function SettingsView({ user, onUserUpdated, onNotify, onOpenAuth }) {
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [savingPass, setSavingPass] = useState(false);
    const [savingSub, setSavingSub] = useState(false);

    if (!user) {
      return (
        <div className="max-w-xl mx-auto mt-10 p-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-center space-y-3 view-animate">
          <Icons.Lock className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Потрібна авторизація</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Увійдіть в акаунт, щоб переглядати статус доступу, змінювати пароль або керувати підпискою аналітика.
          </p>
          {onOpenAuth && (
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="px-4 py-2 text-sm font-semibold rounded-xl bg-brand-600 hover:bg-brand-700 text-white"
            >
              Увійти
            </button>
          )}
        </div>
      );
    }

    const rm = ROLE_META[user.role] || ROLE_META.viewer;

    const handleChangePassword = async (e) => {
      e.preventDefault();
      if (newPassword.length < 6) {
        onNotify('Новий пароль має містити щонайменше 6 символів.', 'error');
        return;
      }
      if (newPassword !== confirmPassword) {
        onNotify('Паролі не збігаються.', 'error');
        return;
      }
      setSavingPass(true);
      try {
        await apiFetch('/api/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({
            current_password: currentPassword,
            new_password: newPassword,
          }),
        });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        onNotify('Пароль успішно змінено.', 'success');
      } catch (err) {
        onNotify(err.message || 'Не вдалося змінити пароль.', 'error');
      } finally {
        setSavingPass(false);
      }
    };

    const handleSubscription = async (action) => {
      if (
        action === 'cancel' &&
        !confirm('Скасувати підписку Analyst і повернутися до рівня viewer?')
      ) {
        return;
      }
      setSavingSub(true);
      try {
        const res = await apiFetch('/api/auth/subscription', {
          method: 'POST',
          body: JSON.stringify({ action }), // 'activate' | 'cancel'
        });
        if (onUserUpdated && res.user) onUserUpdated(res.user);
        onNotify(
          action === 'activate'
            ? 'Підписку Analyst активовано (акція 100% OFF).'
            : 'Підписку скасовано. Поточний рівень — viewer.',
          'success'
        );
      } catch (err) {
        onNotify(err.message || 'Не вдалося оновити підписку.', 'error');
      } finally {
        setSavingSub(false);
      }
    };

    return (
      <div className="max-w-3xl space-y-5 view-animate">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            Налаштування акаунту
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Профіль, статус доступу RBAC, зміна пароля та керування підпискою аналітика
          </p>
        </div>

        {/* Перенесений блок: Статус доступу */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Статус доступу
              </div>
              <div className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                {user.username}{' '}
                <span className="text-sm font-normal text-slate-500">({user.email})</span>
              </div>
            </div>
            <span className={'px-3 py-1 text-xs font-semibold rounded-full border ' + rm.badgeClass}>
              {user.role}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {user.role === 'admin' && 'Повний доступ: усі набори даних, зміна ролей, видалення користувачів і перегляд журналу аудиту.'}
            {user.role === 'analyst' && 'Розширений доступ: імпорт і керування власними наборами (публічними та приватними), збереження графіків у конструкторі.'}
            {user.role === 'viewer' && 'Базовий доступ: перегляд публічних наборів, фільтрація та тимчасова побудова графіків без збереження.'}
          </p>
        </div>

        {/* Макетна підписка Analyst (100% OFF) */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Тариф «Analyst»
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Демо-заглушка платіжної системи: збереження графіків, імпорт власних і приватних наборів даних.
              </p>
            </div>
            <span className="px-2.5 py-1 text-[11px] font-bold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800">
              100% OFF · 0 грн
            </span>
          </div>

          {user.role === 'viewer' && (
            <button
              type="button"
              disabled={savingSub}
              onClick={() => handleSubscription('activate')}
              className="px-4 py-2 text-sm font-semibold rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white transition-colors"
            >
              {savingSub ? 'Активація…' : 'Отримати рівень Analyst (акція −100%)'}
            </button>
          )}

          {user.role === 'analyst' && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                Підписка Analyst активна.
              </span>
              <button
                type="button"
                disabled={savingSub}
                onClick={() => handleSubscription('cancel')}
                className="px-4 py-2 text-xs font-semibold rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 transition-colors"
              >
                {savingSub ? 'Скасування…' : 'Скасувати підписку (повернутися до viewer)'}
              </button>
            </div>
          )}

          {user.role === 'admin' && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Для адміністратора рівень доступу є постійним — підписка не потрібна.
            </p>
          )}
        </div>

        {/* Зміна пароля */}
        <form
          onSubmit={handleChangePassword}
          autoComplete="off"
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-3.5"
        >
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Зміна пароля</h2>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Поточний пароль
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Новий пароль
              </label>
              <input
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Мінімум 6 символів"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Підтвердження пароля
              </label>
              <input
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingPass}
            className="px-4 py-2 text-sm font-semibold rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50"
          >
            {savingPass ? 'Збереження…' : 'Оновити пароль'}
          </button>
        </form>
      </div>
    );
  };
})();