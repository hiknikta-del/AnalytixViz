/* AnalytixViz v2.0 — модальне вікно входу та реєстрації */
(function () {
  const { useState, useEffect } = React;
  const { Icons } = window.Analytix;
  const { apiFetch, setToken } = window.AnalytixAPI;

  window.Analytix.AuthModal = function AuthModal({ open, initialMode = 'login', onClose, onSuccess }) {
    const [mode, setMode] = useState(initialMode);
    const [username, setUsername] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
      if (open) {
        setMode(initialMode);
        setError('');
        setUsername('');
        setEmail('');
        setPassword('');
      }
    }, [open, initialMode]);

    if (!open) return null;

    const handleSubmit = async (e) => {
      e.preventDefault();
      setError('');
      setLoading(true);
      try {
        if (mode === 'login') {
          const data = await apiFetch('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ username, password }),
          });
          setToken(data.token);
          onSuccess(data.user, 'Вітаємо, ' + data.user.username + ' (' + data.user.role + ')!');
        } else {
          const data = await apiFetch('/api/auth/register', {
            method: 'POST',
            body: JSON.stringify({ username, email, password }),
          });
          setToken(data.token);
          onSuccess(data.user, 'Акаунт створено з роллю viewer. Адміністратор може змінити права.');
        }
        onClose();
      } catch (err) {
        setError(err.message || 'Помилка автентифікації.');
      } finally {
        setLoading(false);
      }
    };

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm" onClick={onClose} />
        <div className="relative z-10 w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 view-animate">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {mode === 'login' ? 'Вхід до системи' : 'Створення акаунта'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Icons.Close className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 mb-5">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(''); }}
              className={'py-2 text-xs font-semibold rounded-lg transition-all ' + (mode === 'login' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400')}
            >
              Увійти
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(''); }}
              className={'py-2 text-xs font-semibold rounded-lg transition-all ' + (mode === 'register' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400')}
            >
              Реєстрація
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} autoComplete="on" className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {mode === 'login' ? 'Логін або email' : 'Ім’я користувача'}
              </label>
              <input
                type="text"
                name="username"
                autoComplete="username"
                required
                minLength={mode === 'register' ? 3 : 1}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={mode === 'login' ? 'Введіть логін або email' : 'Мінімум 3 символи'}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Email</label>
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Пароль</label>
              <input
                type="password"
                name="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
                minLength={mode === 'register' ? 6 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'Мінімум 6 символів' : 'Введіть пароль'}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>

            {mode === 'register' && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                З міркувань безпеки нові акаунти отримують роль <b>viewer</b> (спостерігач).
                Ви можете підвищити рівень до <b>analyst</b> у налаштуваннях акаунту або звернутися до адміністратора.
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl text-sm font-semibold bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white shadow-sm transition-colors"
            >
              {loading ? 'Обробка…' : mode === 'login' ? 'Увійти' : 'Створити акаунт'}
            </button>
          </form>
        </div>
      </div>
    );
  };
})();