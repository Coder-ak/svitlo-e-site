import { useCallback, useEffect, useState } from 'preact/hooks';
import { apiUrl } from '../../api/client';
import { GROUPS } from '../../api/types';
import {
  startAuthentication,
  startRegistration,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import './Admin.less';

const TOKEN_KEY = 'svitlo-admin-token';

type Target = { kind: 'all' } | { kind: 'scope'; area: 'raduzhnyi'; part: string } | { kind: 'scope'; area: 'raduzhnyi'; group: string };
type Message = { title: string; body: string };
type AdminStats = Record<string, unknown>;
type MessageStatus = {
  status?: string;
  accepted?: number;
  failed?: number;
  expired?: number;
  pending?: number;
  total?: number;
  recipientCount?: number;
  messageId?: string;
};

const PREFERENCE_LABELS: Record<string, string> = {
  actualState: 'Світло зникло або з’явилось',
  scheduleChanges: 'Зміна графіка',
  reminders: 'Попередження про відключення',
  reminderLeadMinutes: 'Попередити за, хвилин',
  quietHours: 'Тихі години',
};

function fromBase64Url(value: string): ArrayBuffer {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  const raw = atob(padded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes.buffer;
}

function credentialChallenge(credential: AuthenticationResponseJSON): string {
  const clientData = JSON.parse(new TextDecoder().decode(fromBase64Url(credential.response.clientDataJSON))) as { challenge?: unknown };
  if (typeof clientData.challenge !== 'string') throw new Error('Passkey не повернув challenge у відповіді браузера.');
  return clientData.challenge;
}

function canonicalBase64Url(value: string): string {
  return value.replace(/=+$/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function cleanCredentialHints(options: Record<string, any>, key: 'allowCredentials' | 'excludeCredentials'): Record<string, any> {
  const cleaned = { ...options };
  if (!Array.isArray(options[key])) {
    delete cleaned[key];
  } else {
    cleaned[key] = options[key].map((item: Record<string, any>) => {
      const { transports, ...descriptor } = item;
      return {
        ...descriptor,
        ...(Array.isArray(transports) ? { transports: transports.filter((value: unknown) => typeof value === 'string') } : {}),
      };
    });
  }
  return cleaned;
}

function decodeError(data: unknown, fallback: string): string {
  return typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'string'
    ? data.error
    : fallback;
}

class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(apiUrl(path), { ...init, headers, signal: AbortSignal.timeout(15_000) });
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(decodeError(data, `Помилка сервера (${response.status})`), response.status);
  return data as T;
}

function jsonBody(value: unknown): RequestInit {
  return { method: 'POST', body: JSON.stringify(value) };
}

function readToken(): string {
  try {
    return sessionStorage.getItem(TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
}

function rows(value: unknown): [string, string][] {
  if (Array.isArray(value)) {
    return value.map((entry, index) => {
      if (typeof entry === 'object' && entry !== null) {
        const row = entry as Record<string, unknown>;
        return [String(row.name ?? row.key ?? row.value ?? index), formatStatValue(row.count ?? row.total ?? row.value ?? '—')];
      }
      return [String(index + 1), formatStatValue(entry)];
    });
  }
  if (typeof value === 'object' && value !== null) {
    return flattenStatRows(value as Record<string, unknown>);
  }
  return [];
}

function formatStatValue(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'Так' : 'Ні';
  if (value === null || value === undefined) return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function flattenStatRows(value: Record<string, unknown>, parent = ''): [string, string][] {
  const result: [string, string][] = [];
  for (const [key, child] of Object.entries(value)) {
    // `restored` is a server-side compatibility flag rather than an independent
    // setting, and IDs do not help explain aggregate preference statistics.
    if (key === '_id' || key === 'restored') continue;
    const label = PREFERENCE_LABELS[key] ?? (key === 'true' ? 'Увімкнено' : key === 'false' ? 'Вимкнено' : key);
    const path = parent ? `${parent} · ${label}` : label;
    if (typeof child === 'object' && child !== null && !Array.isArray(child)) {
      const counts = child as Record<string, unknown>;
      const onCount = counts.true ?? counts.on ?? counts.enabled;
      const offCount = counts.false ?? counts.off ?? counts.disabled;
      if (PREFERENCE_LABELS[key] && (onCount !== undefined || offCount !== undefined)) {
        result.push([path, `on/off ${formatStatValue(onCount ?? 0)}/${formatStatValue(offCount ?? 0)}`]);
        continue;
      }
      result.push(...flattenStatRows(child as Record<string, unknown>, path));
      continue;
    }
    if (Array.isArray(child)) {
      child.forEach((entry, index) => {
        const arrayPath = `${path} · ${index + 1}`;
        if (typeof entry === 'object' && entry !== null && !Array.isArray(entry)) {
          result.push(...flattenStatRows(entry as Record<string, unknown>, arrayPath));
        } else {
          result.push([arrayPath, formatStatValue(entry)]);
        }
      });
      continue;
    }
    result.push([path, formatStatValue(child)]);
  }
  return result;
}

function StatRows({ title, value, showTotal = false }: { title: string; value: unknown; showTotal?: boolean }) {
  const entries = rows(value);
  if (!entries.length) return null;
  const hasPairedCounts = entries.some(([, count]) => count.startsWith('on/off '));
  return (
    <section class="card admin-card">
      <h2>{title}</h2>
      <div class="admin-stat-list">
        {hasPairedCounts && (
          <div class="admin-stat-row admin-stat-column-header" aria-hidden="true">
            <span />
            <b>on/off</b>
          </div>
        )}
        {entries.map(([key, count]) => {
          const pairedCounts = count.startsWith('on/off ');
          return (
            <div class="admin-stat-row" key={key}>
              <span>{key}</span>
              <b>{pairedCounts ? count.slice('on/off '.length) : count}</b>
            </div>
          );
        })}
        {showTotal && (
          <div class="admin-stat-row">
            <span>Всього</span>
            <b>{entries.reduce((sum, [, count]) => sum + Number(count), 0)}</b>
          </div>
        )}
      </div>
    </section>
  );
}

function Login({ onLogin }: { onLogin: (token: string) => void }) {
  const [stage, setStage] = useState<'login' | 'enroll'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [setupCode, setSetupCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const returnToLogin = () => {
    setStage('login');
    setPassword('');
    setSetupCode('');
    setError('');
  };

  const run = async (event: Event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (stage === 'enroll') {
        if (!window.PublicKeyCredential || !navigator.credentials) throw new Error('Цей браузер не підтримує passkeys.');
        const start = await request<{ flowId: string; options: Record<string, any> }>(
          '/admin/auth/passkey/register/options',
          jsonBody({ username, password, setupCode })
        );
        const optionsJSON = cleanCredentialHints(start.options, 'excludeCredentials') as PublicKeyCredentialCreationOptionsJSON;
        const response = await startRegistration({ optionsJSON });
        const result = await request<{ enrolled: boolean }>(
          '/admin/auth/passkey/register/verify',
          jsonBody({ flowId: start.flowId, response })
        );
        if (result.enrolled !== true) throw new Error('Сервер не підтвердив створення passkey.');
        setSetupCode('');
        setPassword('');
        setStage('login');
        setNotice('Passkey успішно створено. Тепер увійдіть за допомогою нового passkey.');
      } else {
        if (!window.PublicKeyCredential || !navigator.credentials) throw new Error('Цей браузер не підтримує passkeys.');
        let start: { flowId?: string; options?: Record<string, any> };
        try {
          start = await request<{ flowId?: string; options?: Record<string, any> }>(
            '/admin/auth/login', jsonBody({ username, password })
          );
        } catch (loginError) {
          if (loginError instanceof ApiError && loginError.status === 409 && loginError.message.toLowerCase() === 'passkey not enrolled') {
            setStage('enroll');
            setNotice('Для цього облікового запису потрібно створити passkey. Введіть пароль і одноразовий код налаштування.');
            return;
          }
          throw loginError;
        }
        if (!('flowId' in start) || !('options' in start)) {
          throw new Error('Сервер не повернув параметри passkey для входу.');
        }
        const optionsJSON = cleanCredentialHints(start.options, 'allowCredentials') as PublicKeyCredentialRequestOptionsJSON;
        const response = await startAuthentication({ optionsJSON });

        // Confirm that the authenticator signed the fresh challenge returned
        // by this login flow before sending the assertion to the BE.
        if (canonicalBase64Url(credentialChallenge(response)) !== canonicalBase64Url(start.options.challenge)) {
          throw new Error('Браузер повернув інший passkey challenge. Почніть вхід ще раз.');
        }
        try {
          const result = await request<{ token: string }>(
            '/admin/auth/passkey/login/verify',
            jsonBody({ flowId: start.flowId, response })
          );
          if (!result.token) throw new Error('Сервер не повернув токен доступу.');
          onLogin(result.token);
        } catch (verifyError) {
          const message = verifyError instanceof Error ? verifyError.message : '';
          if (/challenge/i.test(message) && /(invalid|expired|consumed|used)/i.test(message)) {
            throw new Error('Сервер відхилив щойно виданий challenge. Спробуйте ще раз; якщо повториться, потрібно перевірити збереження та перевірку challenge на BE.');
          }
          throw verifyError;
        }
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Не вдалося виконати запит.';
      if (e instanceof ApiError && e.status === 409 && /already enrolled/i.test(message)) {
        setError('Для цього облікового запису passkey вже створено. Поверніться до входу й увійдіть за допомогою passkey.');
      } else if (e instanceof ApiError && (e.status === 410 || /(expired|flow|registration)/i.test(message))) {
        setError('Спроба створення passkey завершилася або стала недійсною. Поверніться до входу та почніть налаштування ще раз.');
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section class="card admin-card admin-auth">
      <h1>Панель адміністратора</h1>
      {stage === 'login' ? <>
        <p class="admin-help">Увійдіть за допомогою імені адміністратора та пароля.</p>
        <form onSubmit={run}>
          <label class="admin-field">Ім’я адміністратора<input autoComplete="username" required value={username} onInput={(e) => setUsername((e.currentTarget as HTMLInputElement).value)} /></label>
          <label class="admin-field">Пароль<input type="password" autoComplete="current-password" required value={password} onInput={(e) => setPassword((e.currentTarget as HTMLInputElement).value)} /></label>
          {error && <p class="admin-alert" role="alert">{error}</p>}
          {notice && <p class="admin-notice" role="status">{notice}</p>}
          <button class="btn-primary" disabled={busy}>{busy ? 'Зачекайте…' : 'Увійти'}</button>
        </form>
      </> : stage === 'enroll' ? <>
        <p class="admin-help">Для цього облікового запису потрібно створити passkey. Введіть пароль і одноразовий код налаштування.</p>
        <form onSubmit={run}>
          <label class="admin-field">Ім’я адміністратора<input autoComplete="username" required readOnly value={username} /></label>
          <label class="admin-field">Пароль<input type="password" autoComplete="current-password" required value={password} onInput={(e) => setPassword((e.currentTarget as HTMLInputElement).value)} /></label>
          <label class="admin-field">Одноразовий код налаштування<input autoComplete="off" required value={setupCode} onInput={(e) => setSetupCode((e.currentTarget as HTMLInputElement).value)} /></label>
          {error && <p class="admin-alert" role="alert">{error}</p>}
          <button class="btn-primary" disabled={busy}>{busy ? 'Зачекайте…' : 'Створити passkey'}</button>
          <button type="button" class="admin-text-button" disabled={busy} onClick={returnToLogin}>Повернутися до входу</button>
        </form>
      </> : <>
        <p class="admin-help">Для першого входу потрібно створити passkey. Після цього відкриється панель адміністратора.</p>
        <form onSubmit={run}>
          {error && <p class="admin-alert" role="alert">{error}</p>}
          <button class="btn-primary" disabled={busy}>{busy ? 'Зачекайте…' : 'Створити passkey'}</button>
        </form>
      </>}
    </section>
  );
}

export function Admin() {
  const [token, setToken] = useState(readToken);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [statsBusy, setStatsBusy] = useState(false);
  const [statsError, setStatsError] = useState('');
  const [targetKind, setTargetKind] = useState<'all' | 'part' | 'group'>('all');
  const [part, setPart] = useState('0');
  const [group, setGroup] = useState('3.1');
  const [title, setTitle] = useState('Світло є, чи нема?');
  const [body, setBody] = useState('');
  const [previewCount, setPreviewCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [messageError, setMessageError] = useState('');
  const [messageStatus, setMessageStatus] = useState<MessageStatus | null>(null);
  const [messageId, setMessageId] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [siteHtml, setSiteHtml] = useState('');
  const [siteBusy, setSiteBusy] = useState(false);
  const [siteError, setSiteError] = useState('');
  const [siteNotice, setSiteNotice] = useState('');

  const saveToken = (next: string) => {
    try { sessionStorage.setItem(TOKEN_KEY, next); } catch { /* session storage may be disabled */ }
    setToken(next);
  };
  const logout = useCallback(() => {
    try { sessionStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
    setToken(''); setStats(null); setMessageStatus(null); setMessageId('');
  }, []);
  const loadStats = useCallback(async () => {
    if (!token) return;
    setStatsBusy(true); setStatsError('');
    try {
      setStats(await request<AdminStats>('/admin/subscriptions/stats', {}, token));
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Не вдалося завантажити статистику.';
      setStatsError(message);
      if (/401|403|unauthor/i.test(message)) logout();
    } finally { setStatsBusy(false); }
  }, [token, logout]);

  useEffect(() => {
    if (!token) return;
    void request<{ html?: string | null }>('/site-message').then((r) => setSiteHtml(r?.html ?? ''), () => { /* ignore */ });
  }, [token]);
  const saveSiteMessage = async (clear: boolean) => {
    setSiteBusy(true); setSiteError(''); setSiteNotice('');
    try {
      if (clear || !siteHtml.trim()) {
        await request('/admin/site-message', { method: 'DELETE' }, token);
        setSiteHtml('');
        setSiteNotice('Повідомлення прибрано з сайту.');
      } else {
        await request('/admin/site-message', { method: 'PUT', body: JSON.stringify({ html: siteHtml }) }, token);
        setSiteNotice('Повідомлення збережено.');
      }
    } catch (e) { setSiteError(e instanceof Error ? e.message : 'Не вдалося зберегти повідомлення.'); }
    finally { setSiteBusy(false); }
  };

  useEffect(() => { document.title = 'Адміністрування · Світло є, чи нема?'; }, []);
  useEffect(() => { if (token) void loadStats(); }, [loadStats, token]);
  const messageStatusKey = String(messageStatus?.status ?? '').toLowerCase();
  const shouldPollMessage = Boolean(token && messageId && ['queued', 'pending', 'sending', 'processing'].includes(messageStatusKey));
  useEffect(() => {
    if (!shouldPollMessage) return;
    let active = true;
    const poll = window.setInterval(() => {
      void request<MessageStatus>(`/admin/messages/${encodeURIComponent(messageId)}`, {}, token)
        .then((status) => { if (active) setMessageStatus(status); })
        .catch((e) => { if (active) setMessageError(e instanceof Error ? e.message : 'Не вдалося оновити стан надсилання.'); });
    }, 3000);
    return () => { active = false; window.clearInterval(poll); };
  }, [token, messageId, shouldPollMessage]);

  const target = (): Target => targetKind === 'all'
    ? { kind: 'all' }
    : targetKind === 'part'
      ? { kind: 'scope', area: 'raduzhnyi', part }
      : { kind: 'scope', area: 'raduzhnyi', group };

  const payloadTooLarge = new TextEncoder().encode(JSON.stringify({ title, body })).byteLength > 4096;
  const preview = async () => {
    setBusy(true); setMessageError(''); setPreviewCount(null); setMessageStatus(null); setMessageId('');
    try {
      const result = await request<{ recipientCount: number }>('/admin/messages/preview', jsonBody({ target: target(), message: { title, body } }), token);
      setPreviewCount(result.recipientCount);
    } catch (e) { setMessageError(e instanceof Error ? e.message : 'Не вдалося підготувати попередній перегляд.'); }
    finally { setBusy(false); }
  };
  const send = async () => {
    if (previewCount === null || previewCount === 0 || busy) return;
    if (!window.confirm(`Надіслати повідомлення ${previewCount} підписникам?`)) return;
    setBusy(true); setMessageError('');
    try {
      const key = idempotencyKey || crypto.randomUUID();
      if (!idempotencyKey) setIdempotencyKey(key);
      const result = await request<{ messageId: string; status: string; recipientCount: number }>(
        '/admin/messages',
        { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ target: target(), message: { title, body } }) },
        token
      );
      setMessageId(result.messageId);
      setMessageStatus({ ...result, total: result.recipientCount });
      setPreviewCount(null);
      setIdempotencyKey('');
    } catch (e) { setMessageError(e instanceof Error ? e.message : 'Не вдалося надіслати повідомлення.'); }
    finally { setBusy(false); }
  };

  if (!token) return <main class="admin-page"><Login onLogin={saveToken} /></main>;

  const active = typeof stats?.active === 'object' && stats.active !== null ? stats.active as Record<string, unknown> : null;
  const activeTotal = Number(stats?.totalActive ?? stats?.activeTotal ?? active?.total ?? stats?.active ?? stats?.total ?? 0);
  const byPart = stats?.byPart ?? stats?.partCounts ?? active?.byPart ?? stats?.part ?? stats?.parts;
  const byGroup = stats?.byGroup ?? stats?.groupCounts ?? active?.byGroup ?? stats?.group ?? stats?.groups;
  const byPlatform = stats?.byPlatform;
  const prefs = stats?.preferences ?? stats?.preferenceCounts ?? stats?.byPreference;
  const leads = stats?.reminderLeadMinutes ?? stats?.byReminderLeadMinutes;
  const quiet = stats?.quietHours ?? stats?.byQuietHours;
  const preferenceStats = {
    ...(typeof prefs === 'object' && prefs !== null && !Array.isArray(prefs) ? prefs as Record<string, unknown> : prefs === undefined ? {} : { preferences: prefs }),
    ...(quiet === undefined ? {} : { quietHours: quiet }),
  };

  return (
    <main class="admin-page">
      <section class="admin-heading">
        <div><h1>Панель адміністратора</h1><p class="admin-help">Підписки та push-повідомлення</p></div>
        <button type="button" class="admin-text-button" onClick={logout}>Вийти</button>
      </section>
      <section class="card admin-card admin-total">
        <div><h2>Активні підписки</h2><p class="admin-help">Стан на {String(stats?.generatedAt ?? 'останнє оновлення')}</p></div>
        <strong>{statsBusy ? '…' : activeTotal}</strong>
      </section>
      {statsError && <section class="card admin-alert" role="alert">{statsError}<button type="button" onClick={() => void loadStats()}>Спробувати ще</button></section>}
      <div class="admin-actions"><button type="button" class="btn-secondary" disabled={statsBusy} onClick={() => void loadStats()}>{statsBusy ? 'Оновлюється…' : 'Оновити статистику'}</button></div>
      <StatRows title="За частиною" value={byPart} showTotal />
      <StatRows title="За групою" value={byGroup} />
      <StatRows title="За платформою" value={byPlatform} />
      <StatRows title="Параметри сповіщень" value={preferenceStats} />
      <StatRows title="Нагадування, хвилин до відключення" value={leads} />

      <section class="card admin-card admin-composer">
        <h2>Нове повідомлення</h2>
        <label class="admin-field">Кому
          <select value={targetKind} onChange={(e) => { setTargetKind((e.currentTarget as HTMLSelectElement).value as typeof targetKind); setPreviewCount(null); setIdempotencyKey(''); }}>
            <option value="all">Усім підписникам</option><option value="part">Частина району</option><option value="group">Група графіка</option>
          </select>
        </label>
        {targetKind === 'part' && <label class="admin-field">Частина<select value={part} onChange={(e) => { setPart((e.currentTarget as HTMLSelectElement).value); setPreviewCount(null); setIdempotencyKey(''); }}><option value="0">Райдужний 0</option><option value="1">Райдужний 1</option><option value="2">Райдужний 2</option></select></label>}
        {targetKind === 'group' && <label class="admin-field">Група графіка<select value={group} onChange={(e) => { setGroup((e.currentTarget as HTMLSelectElement).value); setPreviewCount(null); setIdempotencyKey(''); }}>{GROUPS.map((value) => <option value={value} key={value}>{value}</option>)}</select></label>}
        <label class="admin-field">Заголовок<input maxLength={120} value={title} onInput={(e) => { setTitle((e.currentTarget as HTMLInputElement).value); setPreviewCount(null); setIdempotencyKey(''); }} /></label>
        <label class="admin-field">Текст повідомлення<textarea rows={4} value={body} onInput={(e) => { setBody((e.currentTarget as HTMLTextAreaElement).value); setPreviewCount(null); setIdempotencyKey(''); }} /></label>
        <p class="admin-help">Заголовок і текст разом мають вкладатися у 4 КБ UTF-8. Push може бути прийнятий сервісом, але не показаний або не прочитаний.</p>
        {payloadTooLarge && <p class="admin-alert" role="alert">Повідомлення перевищує ліміт 4 КБ.</p>}
        {messageError && <p class="admin-alert" role="alert">{messageError}</p>}
        <button type="button" class="btn-secondary" disabled={busy || !title.trim() || !body.trim() || payloadTooLarge} onClick={() => void preview()}>{busy && previewCount === null ? 'Перевіряється…' : 'Порахувати отримувачів'}</button>
        {previewCount !== null && <div class="admin-preview" role="status"><b>Буде надіслано: {previewCount}</b><p>{title}</p><p>{body}</p><button type="button" class="btn-primary" disabled={busy || previewCount === 0} onClick={() => void send()}>{busy ? 'Надсилається…' : 'Підтвердити надсилання'}</button></div>}
        {messageStatus && <div class="admin-result" role="status"><b>Стан: {messageStatus.status ?? 'queued'}</b><div>Отримувачів: {messageStatus.total ?? messageStatus.recipientCount ?? '—'}</div><div>Прийнято сервісом: {messageStatus.accepted ?? '—'}</div><div>Помилки: {messageStatus.failed ?? '—'}</div><div>Недійсні підписки: {messageStatus.expired ?? '—'}</div><div>У черзі: {messageStatus.pending ?? '—'}</div></div>}
      </section>
      <section class="card admin-card admin-composer">
        <h2>Повідомлення на головній сторінці</h2>
        <label class="admin-field">HTML-текст<textarea rows={6} value={siteHtml} onInput={(e) => { setSiteHtml((e.currentTarget as HTMLTextAreaElement).value); setSiteNotice(''); }} /></label>
        <p class="admin-help">Підтримуються HTML-теги. Порожнє значення прибирає повідомлення.</p>
        {siteHtml.trim() && <div class="admin-preview"><b>Попередній перегляд</b><div class="message-card" dangerouslySetInnerHTML={{ __html: siteHtml }} /></div>}
        {siteError && <p class="admin-alert" role="alert">{siteError}</p>}
        {siteNotice && <p class="admin-notice" role="status">{siteNotice}</p>}
        <div class="admin-actions">
          <button type="button" class="btn-primary" disabled={siteBusy} onClick={() => void saveSiteMessage(false)}>{siteBusy ? 'Зберігається…' : 'Зберегти'}</button>
          <button type="button" class="btn-secondary" disabled={siteBusy} onClick={() => void saveSiteMessage(true)}>Прибрати</button>
        </div>
      </section>
      <p class="admin-footer">Доступні статистика та негайне надсилання. Перегляд окремих пристроїв і заплановані повідомлення наразі не підтримуються API.</p>
    </main>
  );
}
