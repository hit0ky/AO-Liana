const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function retryButton(icon, label) {
  return '<button class="btn small kill-retry" type="button" data-kill-retry>' + icon + '<span>' + label + '</span></button>';
}

function inventoryItem(item, h) {
  const type = item.Type;
  const count = Math.max(1, Math.floor(Number(item.Count) || 1));
  const quality = Math.floor(Number(item.Quality) || 0);
  const tier = h.tierLabel?.(type) || '';
  const qualityName = quality > 1 ? (h.qualityLabel?.(quality) || '') : '';
  const meta = [tier, qualityName].filter(Boolean).join(' · ');
  const label = h.itemLabel?.(type) || type;
  const tooltip = [label, meta].filter(Boolean).join(' · ');
  return '<div class="kill-inventory-item" title="' + esc(tooltip) + '" aria-label="' + esc(tooltip) + '">' +
    h.itemImage(type) +
    '<span class="kill-inventory-qty">' + count + '</span>' +
    '</div>';
}

export function killDetailHtml(state, language, h) {
  const { I } = h;
  const status = state?.status || 'idle';
  if (status === 'idle' || status === 'loading') {
    return '<div class="kill-details kill-detail-loading"><div class="kill-detail-state">' + I('clock') +
      '<span>Загрузка информации с KillBoard#1…</span></div></div>';
  }
  if (status === 'pending') {
    const minutes = Math.max(1, Math.round(Number(state.retryMinutes) || 5));
    return '<div class="kill-details kill-detail-pending">' +
      '<div class="kill-detail-head"><span class="section-label">Инвентарь жертвы</span></div>' +
      '<div class="notice kill-detail-wait">' +
      '<span>В данный момент информация ещё не обновлена. Подождите <b>' + minutes + '</b> <span class="kill-wait-unit">мин.</span></span>' +
      retryButton(I('clock'), 'Проверить снова') +
      '</div></div>';
  }
  if (status === 'error') {
    return '<div class="kill-details kill-detail-error"><div class="notice kill-detail-wait">' +
      '<span>Не удалось загрузить информацию с KillBoard#1.</span>' +
      retryButton(I('search'), 'Повторить') +
      '</div></div>';
  }
  const victim = state.victim && typeof state.victim === 'object' ? state.victim : {};
  const inventory = (Array.isArray(victim.inventory) ? victim.inventory : [])
    .filter(item => item && typeof item.Type === 'string' && /^[A-Z0-9_@.-]{2,100}$/.test(item.Type));
  const name = typeof victim.name === 'string' ? victim.name : '';
  const url = typeof state.killboardUrl === 'string' && /^https:\/\/killboard-1\.com\/(eu|us|as)\/event\/\d{1,20}$/.test(state.killboardUrl)
    ? state.killboardUrl : '';
  return '<div class="kill-details kill-detail-ready">' +
    '<div class="kill-inventory-panel">' +
    '<div class="kill-detail-title"><span class="kill-detail-title-main">Инвентарь жертвы</span>' +
    (name ? '<span class="kill-detail-title-sep">·</span><b>' + esc(name) + '</b>' : '') + '</div>' +
    (inventory.length
      ? '<div class="kill-inventory">' + inventory.map(item => inventoryItem(item, h)).join('') + '</div>'
      : '<div class="notice kill-inventory-empty">Инвентарь жертвы пуст.</div>') +
    '</div>' +
    '<div class="kill-detail-foot">' +
    '<span class="muted kill-detail-count">Позиций: ' + inventory.length + '</span>' +
    (url ? '<a class="kill-source-link" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' +
      I('link') + '<span>Открыть на KillBoard#1</span></a>' : '') +
    '</div>' +
    '</div>';
}
