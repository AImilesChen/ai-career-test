// This tab stores a short-lived rendezvous ID only. No resume or payment data.
const key = 'builder-return';
const valid = (value: string | null) => value && /^[a-f0-9-]{36}$/.test(value);
export function onBuilderLanding() {
  const url = new URL(location.href);
  const id = url.searchParams.get('builder');
  if (!valid(id)) return;
  if (url.pathname === '/workspace') return signalEditor(id!);
  if (url.pathname !== '/pricing') return;
  try {
    sessionStorage.setItem(key, JSON.stringify([id, Date.now() + 3600000]));
  } catch { /* Editor refreshes on focus even if storage is disabled. */ }
}
export function onBuilderPurchase() {
  try {
    const [id, expires] = JSON.parse(sessionStorage.getItem(key) || '[]');
    sessionStorage.removeItem(key);
    if (valid(id) && expires > Date.now()) signalEditor(id);
  } catch { /* Storage disabled. */ }
}
function signalEditor(id: string) {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel('builder-' + id);
  channel.onmessage = ({data}) => {
    if (data === 'received') {
      channel.close();
      window.close();
    }
  };
  channel.postMessage('check');
  setTimeout(() => channel.close(), 15000);
}
