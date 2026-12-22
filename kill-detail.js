const KILLBOARD_REGIONS = { eu: 'eu', west: 'us', east: 'as' };
const DEFAULT_KILLBOARD_BASE = 'https://killboard-1.com';

export function killboardRegion(region) {
  return KILLBOARD_REGIONS[region] || null;
}

export function inventoryItems(value) {
  const list = Array.isArray(value) ? value : Object.values(value || {});
  return list
    .filter(item => item && typeof item.Type === 'string' && /^[A-Z0-9_@.-]{2,100}$/.test(item.Type))
    .map(item => ({
      Type: item.Type,
      Count: Math.max(1, Math.floor(Number(item.Count) || 1)),
      Quality: Math.max(0, Math.min(5, Math.floor(Number(item.Quality) || 0)))
    }));
}

export function parseEventTemplate(html, server, eventId) {
  if (typeof html !== 'string') return false;
  const body = html.trim();
  if (!body || /^\s*\{\s*"error"\s*:/.test(body)) return false;
  return body.includes(`/${server}/event/${eventId}`) && body.includes('events-list__event-short');
}

export function createKillDetailService({
  regions,
  killboardBase = DEFAULT_KILLBOARD_BASE,
  waitMinutes = 5,
  cacheTtl = 30 * 60 * 1000,
  fetchImpl = globalThis.fetch,
  now = () => Date.now()
} = {}) {
  const cache = new Map();
  const inflight = new Map();

  async function isIndexed(region, eventId) {
    const server = killboardRegion(region);
    const response = await fetchImpl(`${killboardBase}/${server}/api/getEventTemplate`, {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Accept: 'text/html'
      },
      body: JSON.stringify({ eventId: Number(eventId) })
    });
    if (response.status === 404) return false;
    if (!response.ok) throw new Error(`KillBoard#1 вернул ${response.status}`);
    return parseEventTemplate(await response.text(), server, eventId);
  }

  async function load(region, eventId) {
    const server = killboardRegion(region);
    const killboardUrl = `${killboardBase}/${server}/event/${eventId}`;
    if (!(await isIndexed(region, eventId))) {
      return { status: 'pending', eventId: Number(eventId), retryMinutes: waitMinutes, killboardUrl };
    }
    const response = await fetchImpl(`${regions[region].game}/events/${eventId}`, {
      signal: AbortSignal.timeout(15000),
      headers: { Accept: 'application/json' }
    });
    if (!response.ok) throw new Error(`Игровой API вернул ${response.status}`);
    const event = await response.json();
    const value = {
      status: 'ready',
      eventId: Number(eventId),
      retryMinutes: 0,
      killboardUrl,
      victim: {
        name: typeof event?.Victim?.Name === 'string' ? event.Victim.Name : '',
        inventory: inventoryItems(event?.Victim?.Inventory)
      }
    };
    cache.set(region + ':' + eventId, { expires: now() + cacheTtl, value });
    return value;
  }

  async function detail(region, rawId) {
    const eventId = String(rawId);
    if (!/^\d{1,20}$/.test(eventId)) throw new Error('Некорректный ID события');
    if (!regions?.[region] || !killboardRegion(region)) throw new Error('Неизвестный регион');
    const key = region + ':' + eventId;
    const cached = cache.get(key);
    if (cached && cached.expires > now()) return cached.value;
    if (inflight.has(key)) return inflight.get(key);
    const task = load(region, eventId).finally(() => inflight.delete(key));
    inflight.set(key, task);
    return task;
  }

  return { detail, clear() { cache.clear(); inflight.clear(); } };
}
