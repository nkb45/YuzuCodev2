import test from 'node:test';
import assert from 'node:assert/strict';
import { computeEffectiveThemeColors, OFFICIAL_THEMES } from '../data/themes';
import { mergeGlobalSettings } from './storage';
import {
  deriveCustomTheme,
  formatKeyboardEventToShortcut,
  isValidColorString,
  matchesShortcut,
  searchSettingsItems,
  serializeThemeExportJson,
  validateThemeDefinition,
} from './themeUtils';

test('isValidColorString accepts safe hex/rgba and rejects CSS injection', () => {
  assert.equal(isValidColorString('#D97706'), true);
  assert.equal(isValidColorString('#fff'), true);
  assert.equal(isValidColorString('rgba(245, 158, 11, 0.16)'), true);
  assert.equal(isValidColorString('url(javascript:alert(1))'), false);
  assert.equal(isValidColorString('#D97706; color: red'), false);
  assert.equal(isValidColorString('rgb(300, 0, 0)'), false);
});

test('validateThemeDefinition validates exported themes and rejects malformed/unsafe JSON', () => {
  const validJson = JSON.parse(serializeThemeExportJson(OFFICIAL_THEMES[0]));
  const okRes = validateThemeDefinition(validJson);
  assert.equal(okRes.valid, true);
  if (okRes.valid) {
    assert.equal(okRes.theme.name, 'Yuzu Light');
    assert.notEqual(okRes.theme.origin, 'official');
    assert.notEqual(okRes.theme.id, 'yuzu-light');
  }

  const badColorRes = validateThemeDefinition({
    name: 'Broken',
    colors: {
      background: '#ffffff',
      surface: '#ffffff',
      border: '#cccccc',
      text: '#111111',
      accent: 'expression(alert(1))',
    },
  });
  assert.equal(badColorRes.valid, false);

  const missingNameRes = validateThemeDefinition({ colors: {} });
  assert.equal(missingNameRes.valid, false);
});

test('deriveCustomTheme clones official theme without mutating source', () => {
  const official = OFFICIAL_THEMES[1];
  const derived = deriveCustomTheme(official, 'My Custom Dark', 'custom_123');
  assert.equal(derived.origin, 'custom');
  assert.equal(derived.derivedFromId, 'yuzu-dark');
  assert.equal(derived.name, 'My Custom Dark');
  derived.colors.accent = '#10B981';
  assert.notEqual(official.colors.accent, '#10B981');
});

test('shortcut formatting and matching work across Ctrl/Meta/Shift combos', () => {
  const combo = formatKeyboardEventToShortcut({
    key: 'p',
    ctrlKey: true,
    metaKey: false,
    shiftKey: true,
    altKey: false,
  });
  assert.equal(combo, 'Ctrl+Shift+P');
  assert.equal(
    matchesShortcut(
      { key: 'P', ctrlKey: false, metaKey: true, shiftKey: true, altKey: false },
      'Ctrl+Shift+P'
    ),
    true
  );
  assert.equal(
    formatKeyboardEventToShortcut({
      key: 'a',
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      altKey: false,
    }),
    null
  );
});

test('searchSettingsItems matches category items by keyword', () => {
  const hits = searchSettingsItems('minimap');
  assert.ok(hits.some((h) => h.category === 'editor'));
  const shortcutHits = searchSettingsItems('hotkey');
  assert.ok(shortcutHits.some((h) => h.category === 'shortcuts'));
});

test('mergeGlobalSettings safely upgrades legacy settings without data loss', () => {
  const upgraded = mergeGlobalSettings({
    theme: 'yuzu-dark',
    editorFontSize: 16,
    editorTabSize: 2,
  });
  assert.equal(upgraded.theme, 'yuzu-dark');
  assert.equal(upgraded.editorFontSize, 16);
  assert.equal(upgraded.editorTabSize, 2);
  assert.ok(upgraded.installedThemeIds.includes('yuzu-light'));
  assert.ok(upgraded.installedThemeIds.includes('yuzu-dark'));
  assert.ok(upgraded.installedThemeIds.includes('yuzu-citrus'));
  assert.equal(upgraded.appearance.borderRadius, 0);
  assert.equal(upgraded.shortcuts['run-active'], 'Ctrl+Enter');
});

test('computeEffectiveThemeColors applies overrides without mutating base theme', () => {
  const res = computeEffectiveThemeColors(OFFICIAL_THEMES[0], { accentColor: '#2563EB' });
  assert.equal(res.colors.accent, '#2563EB');
  assert.equal(res.isDark, false);
  assert.equal(OFFICIAL_THEMES[0].colors.accent, '#D97706');
});

