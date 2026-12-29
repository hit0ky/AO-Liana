import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

test('sidebar renders collapsible nav groups with persisted state', () => {
  assert.ok(app.includes("const NAV_GROUPS_KEY='avalon-nav-groups'"));
  assert.ok(app.includes('function readNavCollapsed()'));
  assert.ok(app.includes('function writeNavCollapsed(set)'));
  assert.ok(app.includes('function toggleNavGroup(button)'));
  assert.ok(app.includes('data-nav-group-toggle="'));
  assert.ok(app.includes('aria-expanded="'));
  assert.ok(app.includes('aria-controls="nav-group-'));
  assert.ok(app.includes('class="nav-group-items" id="nav-group-'));
  assert.ok(app.includes("e.target.closest('[data-nav-group-toggle]')"));
});

test('nav groups keep all views and route ids', () => {
  const start = app.indexOf('function navGroups(){');
  const end = app.indexOf('function navMarkup');
  assert.ok(start !== -1 && end > start);
  const block = app.slice(start, end);
  for (const id of ['overview', 'economy', 'combat', 'tools']) assert.ok(block.includes("id:'" + id + "'"), id);
  for (const view of ['map', 'routes', 'craft', 'market', 'split', 'trades', 'loot', 'dps', 'builds', 'stats', 'macros', 'overlay']) {
    assert.ok(block.includes("['" + view + "'"), view);
  }
  assert.ok(app.includes("data-view=\"'+n[0]+'\""));
  assert.ok(app.includes('id="topbar-region"'));
});

test('styles collapse groups on desktop and flatten them on mobile', () => {
  assert.ok(css.includes('.nav-group.collapsed .nav-group-items{display:none}'));
  assert.ok(css.includes('.nav-group-toggle{display:flex;'));
  assert.ok(css.includes('.nav-group-chevron .icon{'));
  assert.ok(css.includes('.app-nav .nav-group.collapsed>.nav-group-items{display:contents}'));
  assert.ok(css.includes('.topbar-region{'));
  assert.ok(css.includes('.brand-card{'));
});

test('nav groups use distinct soft icon colors and chips while active stays accent', () => {
  assert.ok(app.includes('class="nav-icon" aria-hidden="true">'));
  for (const name of ['overview', 'economy', 'combat', 'tools']) {
    assert.ok(css.includes('--nav-' + name + ':#'), 'missing --nav-' + name);
    assert.ok(css.includes('.nav-group[data-nav-group="' + name + '"]{--nav-color:var(--nav-' + name + ')}'), name);
  }
  assert.ok(css.includes('.nav-group-toggle::before{content:\'\';'));
  assert.ok(css.includes('.nav-icon{display:inline-flex;'));
  assert.ok(css.includes('var(--nav-color,var(--muted))'));
  assert.ok(css.includes('.app-tab.active .nav-icon{color:var(--accent);'));
  assert.ok(css.includes('.app-tab .nav-icon .icon,'));
  const macroView = fs.readFileSync(new URL('../src/macro-view.js', import.meta.url), 'utf8');
  assert.ok(macroView.includes('data-clicker-preset-rename="'));
  assert.ok(macroView.includes('data-clicker-preset-delete="'));
  assert.ok(macroView.includes('data-clicker-preset="'));
  assert.ok(macroView.includes('data-macro-rotation-select="'));
  assert.ok(app.includes('function openClickerSaveModal()'));
  assert.ok(app.includes('async function selectClickerPreset(id)'));
  assert.ok(app.includes('async function deleteClickerPreset(id)'));
  assert.ok(app.includes('async function selectMacroRotation(id)'));
  assert.ok(app.includes("f.dataset.form==='clicker-save'"));
  assert.ok(app.includes("f.dataset.form==='clicker-preset-delete'"));
  assert.ok(app.includes("f.dataset.form==='macro-rotation'"));
  assert.ok(app.includes("e.target.closest('[data-macro-rotation-select]')"));
  assert.ok(css.includes('.clicker-presets{'));
  assert.ok(css.includes('.macro-quick-pick{'));
});
