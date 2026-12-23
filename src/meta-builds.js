export const FILTERS = ['all', 'solo', 'group', 'zvz', 'avalon'];
export const SLOTS = ['MainHand', 'OffHand', 'Head', 'Armor', 'Shoes', 'Cape'];
export const MAX_BUILDS = 5;
const ITEM_TYPE = /^T\d+_[A-Z0-9_@.-]{2,90}$/;
const WEAPON_FAMILY = /^[A-Z0-9_]{2,80}$/;

export function normalizeWeapon(value) {
  const id = String(value || '').trim().toUpperCase().replace(/^T\d+_/, '').replace(/@\d+$/, '');
  return WEAPON_FAMILY.test(id) ? id : '';
}

export function itemFamily(id) {
  return String(id || '').replace(/^T\d+_/, '').replace(/@\d+$/, '').toUpperCase();
}

export function isAvalonGear(id) {
  return /_AVALON(?:$|_)/.test(itemFamily(id));
}

export function eventBucket(event) {
  const groupSize = Math.max(
    Number(event?.groupMemberCount) || 0,
    Array.isArray(event?.GroupMembers) ? event.GroupMembers.length : 0
  );
  if (groupSize <= 1) return 'solo';
  if (groupSize >= 10) return 'zvz';
  return 'group';
}

function validType(value) {
  return typeof value === 'string' && ITEM_TYPE.test(value) ? value : '';
}

function playerKey(player) {
  return String(player?.Id || player?.Name || '');
}

export function extractSets(event) {
  if (!event || typeof event !== 'object') return [];
  const groupMembers = Array.isArray(event.GroupMembers) ? event.GroupMembers : [];
  const players = [event.Killer, ...(Array.isArray(event.Participants) ? event.Participants : []), ...groupMembers, event.Victim];
  const seen = new Set();
  const sets = [];
  for (const player of players) {
    if (!player || typeof player !== 'object') continue;
    const key = playerKey(player);
    if (key) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    const equipment = player.Equipment || {};
    const main = validType(equipment.MainHand?.Type);
    if (!main) continue;
    const items = {};
    for (const slot of SLOTS) items[slot] = slot === 'MainHand' ? main : validType(equipment[slot]?.Type) || null;
    const ip = Math.max(0, Number(player.AverageItemPower) || 0);
    sets.push({ items, ip });
  }
  return sets;
}

export function aggregateEvents(events, { fetchedAt = Date.now() } = {}) {
  const byWeapon = new Map();
  const seenEvents = new Set();
  let eventCount = 0;
  let setCount = 0;
  let from = Infinity;
  let to = -Infinity;

  for (const event of Array.isArray(events) ? events : []) {
    if (!event || typeof event !== 'object') continue;
    if (event.EventId != null) {
      if (seenEvents.has(event.EventId)) continue;
      seenEvents.add(event.EventId);
    }
    eventCount++;
    const time = Date.parse(event.TimeStamp);
    if (Number.isFinite(time)) {
      if (time < from) from = time;
      if (time > to) to = time;
    }
    const bucket = eventBucket(event);
    for (const set of extractSets(event)) {
      setCount++;
      const weapon = itemFamily(set.items.MainHand);
      if (!weapon) continue;
      const buildKey = SLOTS.map(slot => set.items[slot] ? itemFamily(set.items[slot]) : '-').join('|');
      const filters = ['all', bucket];
      if (SLOTS.some(slot => set.items[slot] && isAvalonGear(set.items[slot]))) filters.push('avalon');
      let weaponEntry = byWeapon.get(weapon);
      if (!weaponEntry) {
        weaponEntry = {};
        byWeapon.set(weapon, weaponEntry);
      }
      for (const filter of filters) {
        let bucketMap = weaponEntry[filter];
        if (!bucketMap) {
          bucketMap = new Map();
          weaponEntry[filter] = bucketMap;
        }
        let build = bucketMap.get(buildKey);
        if (!build) {
          build = {
            count: 0,
            ipSum: 0,
            ipCount: 0,
            variants: Object.fromEntries(SLOTS.map(slot => [slot, new Map()]))
          };
          bucketMap.set(buildKey, build);
        }
        build.count++;
        if (set.ip > 0) {
          build.ipSum += set.ip;
          build.ipCount++;
        }
        for (const slot of SLOTS) {
          const exact = set.items[slot];
          if (!exact) continue;
          const variants = build.variants[slot];
          variants.set(exact, (variants.get(exact) || 0) + 1);
        }
      }
    }
  }

  return {
    events: eventCount,
    sets: setCount,
    from: Number.isFinite(from) ? new Date(from).toISOString() : null,
    to: Number.isFinite(to) ? new Date(to).toISOString() : null,
    fetchedAt,
    byWeapon
  };
}

function topVariant(variants) {
  let best = null;
  let bestCount = -1;
  for (const [id, count] of variants || []) {
    if (count > bestCount || (count === bestCount && id < best)) {
      best = id;
      bestCount = count;
    }
  }
  return best;
}

export function buildResults(index, weapon, filter = 'all', { limit = MAX_BUILDS } = {}) {
  const family = normalizeWeapon(weapon);
  const selectedFilter = FILTERS.includes(filter) ? filter : 'all';
  const bucket = family ? index?.byWeapon?.get(family)?.[selectedFilter] : null;
  const raw = [];
  let total = 0;
  if (bucket) {
    for (const [key, build] of bucket) {
      total += build.count;
      raw.push({ key, build });
    }
  }
  raw.sort((a, b) => b.build.count - a.build.count ||
    (b.build.ipCount ? b.build.ipSum / b.build.ipCount : 0) - (a.build.ipCount ? a.build.ipSum / a.build.ipCount : 0) ||
    a.key.localeCompare(b.key));

  const capped = Math.max(0, Math.min(MAX_BUILDS, Number(limit) || 0));
  const builds = raw.slice(0, capped).map(({ build }) => ({
    count: build.count,
    share: total > 0 ? build.count / total : 0,
    ip: build.ipCount > 0 ? Math.round(build.ipSum / build.ipCount) : null,
    items: Object.fromEntries(SLOTS.map(slot => [slot, topVariant(build.variants[slot])]))
  }));

  return {
    weapon: family,
    filter: selectedFilter,
    sample: {
      events: index?.events || 0,
      sets: index?.sets || 0,
      weaponSets: total,
      from: index?.from || null,
      to: index?.to || null,
      fetchedAt: index?.fetchedAt || null
    },
    builds
  };
}

export function createMetaBuildsService({
  regions,
  fetchImpl = fetch,
  ttlMs = 10 * 60 * 1000,
  maxPages = 6,
  pageSize = 51,
  pageDelayMs = 450,
  timeoutMs = 15000,
  now = Date.now,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
} = {}) {
  const cache = new Map();
  const inflight = new Map();

  function regionConfig(code) {
    const region = regions?.[code];
    if (!region?.game) {
      const error = new Error('unknown-region');
      error.code = 'unknown-region';
      throw error;
    }
    return region;
  }

  async function fetchPage(gameUrl, offset) {
    const url = `${gameUrl}/events?limit=${pageSize}&offset=${offset}&cb=${now()}`;
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!response.ok) {
      const error = new Error('upstream-status-' + response.status);
      error.status = response.status;
      throw error;
    }
    let data;
    try { data = JSON.parse(await response.text()); }
    catch { throw new Error('upstream-invalid-json'); }
    if (!Array.isArray(data)) throw new Error('upstream-invalid-response');
    return data;
  }

  async function fetchIndex(code) {
    const region = regionConfig(code);
    const collected = [];
    const seen = new Set();
    for (let page = 0; page < maxPages; page++) {
      if (page > 0 && pageDelayMs > 0) await sleep(pageDelayMs);
      let events;
      try { events = await fetchPage(region.game, page * pageSize); }
      catch (error) {
        if (page === 0) throw error;
        break;
      }
      let added = 0;
      for (const event of events) {
        if (!event || typeof event !== 'object') continue;
        if (event.EventId != null) {
          if (seen.has(event.EventId)) continue;
          seen.add(event.EventId);
        }
        collected.push(event);
        added++;
      }
      if (!events.length || !added) break;
    }
    if (!collected.length) throw new Error('upstream-empty');
    return aggregateEvents(collected, { fetchedAt: now() });
  }

  async function loadIndex(code) {
    const hit = cache.get(code);
    if (hit && now() - hit.fetchedAt < ttlMs) return { index: hit.index, stale: false };
    let pending = inflight.get(code);
    if (!pending) {
      pending = (async () => {
        try {
          const index = await fetchIndex(code);
          cache.set(code, { index, fetchedAt: index.fetchedAt });
          return { index, stale: false };
        } catch (error) {
          if (hit) return { index: hit.index, stale: true, error };
          throw error;
        } finally {
          inflight.delete(code);
        }
      })();
      inflight.set(code, pending);
    }
    return pending;
  }

  return {
    async get({ region = 'eu', weapon, filter = 'all', limit = MAX_BUILDS } = {}) {
      const code = String(region || 'eu');
      regionConfig(code);
      const family = normalizeWeapon(weapon);
      if (!family) {
        const error = new Error('invalid-weapon');
        error.code = 'invalid-weapon';
        throw error;
      }
      const selectedFilter = FILTERS.includes(filter) ? filter : 'all';
      const { index, stale } = await loadIndex(code);
      return {
        ...buildResults(index, family, selectedFilter, { limit }),
        region: code,
        stale: Boolean(stale)
      };
    }
  };
}
