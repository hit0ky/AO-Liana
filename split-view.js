import {calculateSplit,validateSplit} from './loot-split.js';
import {translate,localeOf} from './i18n.js';
const number=(n,lang)=>n.toLocaleString(localeOf(lang));
const errors={
  total:'Введите положительную сумму серебра.',
  people:'Количество людей должно быть от 1 до 10 000.',
  treasury:'Доля казны должна быть от 0 до 100%.',
  positions:'Укажите уникальные номера участников в пределах их количества.'
};
export function splitResult(state,lang,limit=200){
  const t=s=>translate(s,lang),error=validateSplit(state);
  if(error==='bonus')return '<div class="empty"></div>';
  if(error)return '<div class="empty">'+t(error==='total'&&!state.total?'Введите сумму лута.':errors[error])+'</div>';
  const r=calculateSplit(state),n=v=>number(v,lang);
  return '<div class="split-main"><span>'+t('Казна')+'</span><strong>'+n(r.treasury)+'</strong><small>'+t('серебра')+'</small></div>'+
    '<div class="split-breakdown"><div><span>'+t('Общий лут')+'</span><b>'+n(r.total)+'</b></div>'+
    '<div><span>'+t('На выплаты')+'</span><b>'+n(r.pool)+'</b></div></div>'+
    '<div class="split-payouts">'+r.rows.slice(0,limit).map(p=>'<div class="split-payout '+(p.bonus?'bonus':'')+'">'+
      '<span>'+p.position+'. '+t('Участник')+(p.bonus?'+':'')+'</span><b>'+n(p.amount)+'</b></div>').join('')+'</div>'+
    (r.rows.length>limit?'<button class="btn" data-action="split-more">'+t('Показать ещё')+'</button>':'')+
    '<button class="btn primary" data-action="split-copy">'+t('Скопировать результат')+'</button>';
}
export function splitBody(state,lang,{heading,button,esc,I},saves,limit=200){
  const field=(key,label,attrs='')=>'<label class="field">'+label+'<input data-split="'+key+'" value="'+esc(state[key])+'" '+attrs+'></label>';
  return heading('','Лут-сплитер','',button('Очистить','trash','split-reset'))+
    '<div class="split-layout"><section class="panel"><div class="panel-head"><div class="panel-title">'+I('chest')+'Параметры дележа</div></div>'+
    '<div class="panel-body split-fields">'+
    field('people','Всего игроков','type="number" min="1" max="10000" step="1" placeholder="10"')+
    '<div class="split-percent">'+field('bonus','Бонус, %','type="text" inputmode="decimal" maxlength="6" placeholder="20"')+field('treasury','Казна, %','type="text" inputmode="decimal" maxlength="6" placeholder="10"')+'</div>'+
    field('total','Всего серебра','inputmode="numeric" maxlength="30" placeholder="Например, 804 006 000"')+
    field('positions','Loot+ позиции','maxlength="60000" placeholder="1 6 4"')+
    '<div class="muted split-help">Бонусные игроки получают указанное число процентов сверх обычной доли. Казна считается от всей суммы.</div>'+
    '<div class="split-actions">'+button('Рассчитать','chart','split-calculate','primary')+button('Сохранить','download','split-save')+'</div></div></section>'+
    '<section class="panel" id="split-panel"><div class="panel-head"><div class="panel-title">'+I('chart')+'Результат</div></div>'+
    '<div class="panel-body" id="split-result">'+splitResult(state,lang,limit)+'</div></section></div>'+
    '<section class="panel below"><div class="panel-head"><div class="panel-title">'+I('layers')+'Сохранённые расчёты</div></div>'+
    '<div class="panel-body">'+(saves.length?saves.map(s=>'<div class="split-saved"><b>'+esc(s.name)+'</b>'+
      '<button class="btn" data-action="split-load-'+esc(s.id)+'">Открыть</button><button class="btn icon-btn" aria-label="Удалить" data-action="split-delete-'+esc(s.id)+'">'+I('trash')+'</button></div>').join(''):
      '<div class="empty">Сохранённых расчётов пока нет.</div>')+'</div></section>';
}
