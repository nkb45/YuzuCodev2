import { AppearanceOverrides, GlobalSettings, ThemeColors, ThemeDefinition } from '../types';

export const OFFICIAL_THEMES: ThemeDefinition[] = [
  {
    id: 'yuzu-light',
    name: 'Yuzu Light',
    author: 'YuzuCode Team',
    description:
      'Signature warm ivory canvas with crisp botanical ink typography and vibrant yuzu amber accents.',
    origin: 'official',
    tone: 'light',
    version: '3.0.0',
    updatedAt: '2026-12-09',
    tags: ['official', 'ivory', 'default', 'high-contrast'],
    colors: {
      background: '#FCFBF7',
      surface: '#FFFFFF',
      surfaceAlt: '#F5F2E8',
      surfaceHover: '#EDE8D5',
      border: '#E2DBC5',
      borderStrong: '#CFC5A6',
      text: '#1B211A',
      textMuted: '#5C6358',
      textSubtle: '#858C80',
      accent: '#D97706',
      accentHover: '#B45309',
      accentSoft: '#FEF3C7',
      accentText: '#FFFFFF',
      sidebarBg: '#F3EFE1',
      headerBg: '#FAF7EE',
      editorBg: '#FFFFFF',
      terminalBg: '#161A15',
      terminalText: '#EAECE6',
      green: '#15803D',
      red: '#DC2626',
      syntaxKeyword: '#B45309',
      syntaxString: '#C2410C',
      syntaxComment: '#7A8276',
      syntaxFunction: '#1D4ED8',
      syntaxVariable: '#1B211A',
    },
  },
  {
    id: 'yuzu-dark',
    name: 'Yuzu Dark',
    author: 'YuzuCode Team',
    description:
      'Low-glare charcoal olive workspace with golden yuzu syntax highlights tailored for late-night contests.',
    origin: 'official',
    tone: 'dark',
    version: '3.0.0',
    updatedAt: '2026-12-09',
    tags: ['official', 'dark', 'olive', 'night'],
    colors: {
      background: '#111411',
      surface: '#181C17',
      surfaceAlt: '#20261F',
      surfaceHover: '#293128',
      border: '#2D352B',
      borderStrong: '#3E4A3B',
      text: '#F2F3EE',
      textMuted: '#A9B2A5',
      textSubtle: '#788275',
      accent: '#F59E0B',
      accentHover: '#FBBF24',
      accentSoft: 'rgba(245, 158, 11, 0.16)',
      accentText: '#111411',
      sidebarBg: '#141813',
      headerBg: '#161A15',
      editorBg: '#151914',
      terminalBg: '#0D100D',
      terminalText: '#ECF0E8',
      green: '#4ADE80',
      red: '#F87171',
      syntaxKeyword: '#FBBF24',
      syntaxString: '#FB923C',
      syntaxComment: '#788275',
      syntaxFunction: '#93C5FD',
      syntaxVariable: '#F2F3EE',
    },
  },
  {
    id: 'yuzu-citrus',
    name: 'Yuzu Citrus',
    author: 'YuzuCode Team',
    description:
      'Sunlit golden cream palette infused with energetic tangerine accents and warm editorial borders.',
    origin: 'official',
    tone: 'colorful',
    version: '3.0.0',
    updatedAt: '2026-12-09',
    tags: ['official', 'citrus', 'warm', 'colorful'],
    colors: {
      background: '#FFF9EB',
      surface: '#FFFDF7',
      surfaceAlt: '#FEF3D6',
      surfaceHover: '#FDE7B2',
      border: '#EED9A4',
      borderStrong: '#DEC078',
      text: '#221D13',
      textMuted: '#665B43',
      textSubtle: '#8C7F61',
      accent: '#EA580C',
      accentHover: '#C2410C',
      accentSoft: '#FFEDD5',
      accentText: '#FFFFFF',
      sidebarBg: '#FDF0CE',
      headerBg: '#FFF5DC',
      editorBg: '#FFFDF8',
      terminalBg: '#1E1A12',
      terminalText: '#FBF6E8',
      green: '#16A34A',
      red: '#DC2626',
      syntaxKeyword: '#C2410C',
      syntaxString: '#B45309',
      syntaxComment: '#8C7F61',
      syntaxFunction: '#0369A1',
      syntaxVariable: '#221D13',
    },
  },
];

export const BUILTIN_COMMUNITY_THEMES: ThemeDefinition[] = [
  {
    id: 'comm-midnight-matcha',
    name: 'Midnight Matcha',
    author: 'kenji.dev',
    description:
      'Deep ceremonial matcha dark theme balanced with warm amber highlights and crisp sage comments.',
    origin: 'community',
    tone: 'dark',
    version: '1.4.0',
    updatedAt: '2026-11-18',
    tags: ['community', 'dark', 'green', 'matcha'],
    colors: {
      background: '#0F1713',
      surface: '#15201B',
      surfaceAlt: '#1B2922',
      surfaceHover: '#23352C',
      border: '#2A3F34',
      borderStrong: '#395547',
      text: '#ECF4EE',
      textMuted: '#A7BCB0',
      textSubtle: '#738A7D',
      accent: '#EAB308',
      accentHover: '#FACC15',
      accentSoft: 'rgba(234, 179, 8, 0.16)',
      accentText: '#0F1713',
      sidebarBg: '#111A15',
      headerBg: '#141E19',
      editorBg: '#121C17',
      terminalBg: '#0A100D',
      terminalText: '#E2EFE6',
      green: '#4ADE80',
      red: '#F87171',
      syntaxKeyword: '#FACC15',
      syntaxString: '#6EE7B7',
      syntaxComment: '#6F8B7A',
      syntaxFunction: '#7DD3FC',
      syntaxVariable: '#ECF4EE',
    },
  },
  {
    id: 'comm-nordic-slate',
    name: 'Nordic Slate',
    author: 'astrid_cpp',
    description:
      'Cool Scandinavian slate surfaces paired with high-legibility frost text and warm copper focus markers.',
    origin: 'community',
    tone: 'dark',
    version: '1.2.1',
    updatedAt: '2026-11-04',
    tags: ['community', 'dark', 'slate', 'minimal'],
    colors: {
      background: '#141820',
      surface: '#1B212C',
      surfaceAlt: '#222936',
      surfaceHover: '#2B3444',
      border: '#2E384A',
      borderStrong: '#404D64',
      text: '#EDF2F7',
      textMuted: '#A0AEC0',
      textSubtle: '#718096',
      accent: '#F97316',
      accentHover: '#FB923C',
      accentSoft: 'rgba(249, 115, 22, 0.18)',
      accentText: '#FFFFFF',
      sidebarBg: '#161B24',
      headerBg: '#19202B',
      editorBg: '#171D27',
      terminalBg: '#0E1218',
      terminalText: '#E2E8F0',
      green: '#34D399',
      red: '#FB7185',
      syntaxKeyword: '#FB923C',
      syntaxString: '#A7F3D0',
      syntaxComment: '#64748B',
      syntaxFunction: '#60A5FA',
      syntaxVariable: '#E2E8F0',
    },
  },
  {
    id: 'comm-solarized-ivory',
    name: 'Solarized Ivory',
    author: 'm_takahashi',
    description:
      'Eye-friendly parchment light theme inspired by classic terminal typography with terracotta keywords.',
    origin: 'community',
    tone: 'light',
    version: '2.0.0',
    updatedAt: '2026-10-29',
    tags: ['community', 'light', 'paper', 'reading'],
    colors: {
      background: '#FDF6E3',
      surface: '#FFFBF0',
      surfaceAlt: '#EEE8D5',
      surfaceHover: '#E4DDC7',
      border: '#DCD3B8',
      borderStrong: '#C5BA99',
      text: '#2B363A',
      textMuted: '#586E75',
      textSubtle: '#839496',
      accent: '#CB4B16',
      accentHover: '#A83B0E',
      accentSoft: '#FDE8DF',
      accentText: '#FFFFFF',
      sidebarBg: '#F4EEDB',
      headerBg: '#F9F3E1',
      editorBg: '#FFFDF7',
      terminalBg: '#002B36',
      terminalText: '#EEE8D5',
      green: '#2AA198',
      red: '#DC322F',
      syntaxKeyword: '#CB4B16',
      syntaxString: '#2AA198',
      syntaxComment: '#93A1A1',
      syntaxFunction: '#268BD2',
      syntaxVariable: '#2B363A',
    },
  },
  {
    id: 'comm-sakura-ink',
    name: 'Sakura Ink',
    author: 'hana.ui',
    description:
      'Warm rice-paper light palette accented by crisp coral vermilion and deep indigo syntax tokens.',
    origin: 'community',
    tone: 'colorful',
    version: '1.1.0',
    updatedAt: '2026-11-22',
    tags: ['community', 'light', 'colorful', 'coral'],
    colors: {
      background: '#FFF8F6',
      surface: '#FFFFFF',
      surfaceAlt: '#FBECE8',
      surfaceHover: '#F6DDD7',
      border: '#EAD2CB',
      borderStrong: '#D9B6AC',
      text: '#241B1C',
      textMuted: '#685557',
      textSubtle: '#917D80',
      accent: '#E11D48',
      accentHover: '#BE123C',
      accentSoft: '#FFE4E6',
      accentText: '#FFFFFF',
      sidebarBg: '#FDF0ED',
      headerBg: '#FFF4F1',
      editorBg: '#FFFFFF',
      terminalBg: '#23181B',
      terminalText: '#FCEEEB',
      green: '#15803D',
      red: '#DC2626',
      syntaxKeyword: '#BE123C',
      syntaxString: '#D97706',
      syntaxComment: '#8D7B7E',
      syntaxFunction: '#4338CA',
      syntaxVariable: '#241B1C',
    },
  },
  {
    id: 'comm-cobalt-citrus',
    name: 'Cobalt Citrus',
    author: 'alex_icpc',
    description:
      'High-energy cobalt midnight backdrop paired with luminous tangerine accents for rapid code scanning.',
    origin: 'community',
    tone: 'colorful',
    version: '1.3.2',
    updatedAt: '2026-11-27',
    tags: ['community', 'dark', 'colorful', 'cobalt'],
    colors: {
      background: '#0D1526',
      surface: '#131E36',
      surfaceAlt: '#1A2847',
      surfaceHover: '#22345C',
      border: '#293D6B',
      borderStrong: '#3B5694',
      text: '#F1F5FF',
      textMuted: '#A8B8DC',
      textSubtle: '#7387B5',
      accent: '#FF7A18',
      accentHover: '#FF9442',
      accentSoft: 'rgba(255, 122, 24, 0.2)',
      accentText: '#FFFFFF',
      sidebarBg: '#101A2E',
      headerBg: '#121D34',
      editorBg: '#0F182C',
      terminalBg: '#080D1A',
      terminalText: '#E8EFFF',
      green: '#34D399',
      red: '#FB7185',
      syntaxKeyword: '#FF8A34',
      syntaxString: '#FDE047',
      syntaxComment: '#6F84B3',
      syntaxFunction: '#38BDF8',
      syntaxVariable: '#F1F5FF',
    },
  },
  {
    id: 'comm-monokai-charcoal',
    name: 'Citrus Monokai',
    author: 'ryo_algo',
    description:
      'Classic competitive programmer charcoal contrast tuned with bright yuzu gold, lime, and sky tokens.',
    origin: 'community',
    tone: 'dark',
    version: '1.5.0',
    updatedAt: '2026-12-03',
    tags: ['community', 'dark', 'monokai', 'cp'],
    colors: {
      background: '#191916',
      surface: '#22221E',
      surfaceAlt: '#2B2B26',
      surfaceHover: '#35352E',
      border: '#3A3A33',
      borderStrong: '#4F4F46',
      text: '#F8F8F2',
      textMuted: '#B8B8AA',
      textSubtle: '#848477',
      accent: '#F59E0B',
      accentHover: '#FBBF24',
      accentSoft: 'rgba(245, 158, 11, 0.18)',
      accentText: '#191916',
      sidebarBg: '#1D1D1A',
      headerBg: '#20201C',
      editorBg: '#1E1E1A',
      terminalBg: '#121210',
      terminalText: '#F8F8F2',
      green: '#A6E22E',
      red: '#F92672',
      syntaxKeyword: '#F92672',
      syntaxString: '#E6DB74',
      syntaxComment: '#75715E',
      syntaxFunction: '#66D9EF',
      syntaxVariable: '#F8F8F2',
    },
  },
];

export interface ThemeColorPreset {
  id: string;
  name: string;
  tone: 'light' | 'dark' | 'colorful';
  colors: ThemeColors;
}

export const CUSTOM_THEME_PRESETS: ThemeColorPreset[] = [
  { id: 'preset-yuzu-ivory', name: 'Yuzu Ivory', tone: 'light', colors: OFFICIAL_THEMES[0].colors },
  { id: 'preset-yuzu-dark', name: 'Yuzu Charcoal', tone: 'dark', colors: OFFICIAL_THEMES[1].colors },
  { id: 'preset-yuzu-citrus', name: 'Citrus Zest', tone: 'colorful', colors: OFFICIAL_THEMES[2].colors },
  { id: 'preset-matcha', name: 'Matcha Dusk', tone: 'dark', colors: BUILTIN_COMMUNITY_THEMES[0].colors },
  { id: 'preset-nordic', name: 'Nordic Copper', tone: 'dark', colors: BUILTIN_COMMUNITY_THEMES[1].colors },
  { id: 'preset-solarized', name: 'Parchment', tone: 'light', colors: BUILTIN_COMMUNITY_THEMES[2].colors },
  { id: 'preset-sakura', name: 'Sakura Ink', tone: 'colorful', colors: BUILTIN_COMMUNITY_THEMES[3].colors },
  { id: 'preset-cobalt', name: 'Cobalt Citrus', tone: 'colorful', colors: BUILTIN_COMMUNITY_THEMES[4].colors },
];

export function getAllAvailableThemes(
  settings: Pick<GlobalSettings, 'communityThemes' | 'customThemes'>
): ThemeDefinition[] {
  const byId = new Map<string, ThemeDefinition>();
  for (const t of OFFICIAL_THEMES) byId.set(t.id, t);
  for (const t of BUILTIN_COMMUNITY_THEMES) byId.set(t.id, t);
  for (const t of settings.communityThemes || []) byId.set(t.id, t);
  for (const t of settings.customThemes || []) byId.set(t.id, t);
  return Array.from(byId.values());
}

export function resolveEffectiveTheme(
  themeId: string,
  settings: Pick<GlobalSettings, 'communityThemes' | 'customThemes'>
): ThemeDefinition {
  const all = getAllAvailableThemes(settings);
  return all.find((t) => t.id === themeId) || OFFICIAL_THEMES[0];
}

function parseHexRgb(hex: string): { r: number; g: number; b: number } | null {
  const cleaned = hex.trim().replace('#', '');
  if (cleaned.length !== 3 && cleaned.length !== 6) return null;
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
  return { r, g, b };
}

function isHexDark(hex: string): boolean {
  const rgb = parseHexRgb(hex);
  if (!rgb) return false;
  const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return luminance < 0.5;
}

export function deriveAccentTokens(accentHex: string): { accentSoft: string; accentText: string } | null {
  const rgb = parseHexRgb(accentHex);
  if (!rgb) return null;
  const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return {
    accentSoft: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.16)`,
    accentText: luminance > 0.62 ? '#111411' : '#FFFFFF',
  };
}

export function computeEffectiveThemeColors(
  themeDef: ThemeDefinition,
  appearance?: Partial<AppearanceOverrides>
): { colors: ThemeColors; isDark: boolean } {
  const c = { ...themeDef.colors };
  if (appearance?.accentColor) {
    c.accent = appearance.accentColor;
    c.accentHover = appearance.accentColor;
    const derived = deriveAccentTokens(appearance.accentColor);
    if (derived) {
      c.accentSoft = derived.accentSoft;
      c.accentText = derived.accentText;
    }
  }
  if (appearance?.backgroundColor) {
    c.background = appearance.backgroundColor;
  }
  if (appearance?.surfaceColor) {
    c.surface = appearance.surfaceColor;
  }
  if (appearance?.borderColor) {
    c.border = appearance.borderColor;
  }
  if (appearance?.textColor) {
    c.text = appearance.textColor;
  }
  if (appearance?.sidebarBgColor) {
    c.sidebarBg = appearance.sidebarBgColor;
  }
  if (appearance?.editorBgColor) {
    c.editorBg = appearance.editorBgColor;
  }
  if (appearance?.terminalBgColor) {
    c.terminalBg = appearance.terminalBgColor;
  }
  const isDark = isHexDark(c.background) || (themeDef.tone === 'dark' && !appearance?.backgroundColor);
  return { colors: c, isDark };
}

export function applyThemeToDocument(
  themeDef: ThemeDefinition,
  appearance?: AppearanceOverrides
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const { colors, isDark } = computeEffectiveThemeColors(themeDef, appearance);

  root.setAttribute('data-theme', themeDef.id);
  if (isDark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  root.style.setProperty('--yuzu-bg', colors.background);
  root.style.setProperty('--yuzu-surface', colors.surface);
  root.style.setProperty('--yuzu-surface-alt', colors.surfaceAlt);
  root.style.setProperty('--yuzu-surface-secondary', colors.surfaceAlt);
  root.style.setProperty('--yuzu-surface-hover', colors.surfaceHover);
  root.style.setProperty('--yuzu-border', colors.border);
  root.style.setProperty('--yuzu-border-strong', colors.borderStrong);
  root.style.setProperty('--yuzu-text', colors.text);
  root.style.setProperty('--yuzu-text-muted', colors.textMuted);
  root.style.setProperty('--yuzu-text-subtle', colors.textSubtle);
  root.style.setProperty('--yuzu-accent', colors.accent);
  root.style.setProperty('--yuzu-accent-hover', colors.accentHover);
  root.style.setProperty('--yuzu-accent-soft', colors.accentSoft);
  root.style.setProperty('--yuzu-accent-text', colors.accentText);
  root.style.setProperty('--yuzu-sidebar-bg', colors.sidebarBg);
  root.style.setProperty('--yuzu-header-bg', colors.headerBg);
  root.style.setProperty('--yuzu-editor-bg', colors.editorBg);
  root.style.setProperty('--yuzu-terminal-bg', colors.terminalBg);
  root.style.setProperty('--yuzu-terminal-text', colors.terminalText);
  root.style.setProperty('--yuzu-green', colors.green);
  root.style.setProperty('--yuzu-red', colors.red);
  root.style.setProperty('--yuzu-syntax-keyword', colors.syntaxKeyword);
  root.style.setProperty('--yuzu-syntax-string', colors.syntaxString);
  root.style.setProperty('--yuzu-syntax-comment', colors.syntaxComment);
  root.style.setProperty('--yuzu-syntax-function', colors.syntaxFunction);
  root.style.setProperty('--yuzu-syntax-variable', colors.syntaxVariable);

  const radius = appearance ? Math.max(0, Math.min(16, appearance.borderRadius)) : 0;
  root.style.setProperty('--yuzu-radius', `${radius}px`);

  const density = appearance?.uiDensity || 'comfortable';
  root.setAttribute('data-density', density);
  const densityScale = density === 'compact' ? '0.85' : density === 'spacious' ? '1.15' : '1';
  root.style.setProperty('--yuzu-density-scale', densityScale);

  const panelGap = typeof appearance?.panelGap === 'number' ? Math.max(0, Math.min(16, appearance.panelGap)) : 0;
  root.style.setProperty('--yuzu-panel-gap', `${panelGap}px`);

  const spacingScale = typeof appearance?.spacingScale === 'number' ? Math.max(0.75, Math.min(1.4, appearance.spacingScale)) : 1;
  root.style.setProperty('--yuzu-spacing-scale', `${spacingScale}`);

  const borderWidth = typeof appearance?.borderWidth === 'number' ? Math.max(0, Math.min(3, appearance.borderWidth)) : 1;
  root.style.setProperty('--yuzu-border-width', `${borderWidth}px`);

  const shadowCss =
    appearance?.shadowLevel === 'md'
      ? '0 4px 14px rgba(0, 0, 0, 0.10)'
      : appearance?.shadowLevel === 'sm'
      ? '0 1px 4px rgba(0, 0, 0, 0.06)'
      : 'none';
  root.style.setProperty('--yuzu-shadow', shadowCss);

  if (appearance?.uiFontFamily) {
    root.style.setProperty('--yuzu-ui-font-family', appearance.uiFontFamily);
  }
  const uiFontSize = typeof appearance?.uiFontSize === 'number' ? Math.max(11, Math.min(18, appearance.uiFontSize)) : 13;
  root.style.setProperty('--yuzu-ui-font-size', `${uiFontSize}px`);

  const uiLineHeight = typeof appearance?.uiLineHeight === 'number' ? Math.max(1.2, Math.min(2, appearance.uiLineHeight)) : 1.5;
  root.style.setProperty('--yuzu-ui-line-height', `${uiLineHeight}`);

  const uiFontWeight = typeof appearance?.uiFontWeight === 'number' ? Math.max(300, Math.min(700, appearance.uiFontWeight)) : 400;
  root.style.setProperty('--yuzu-ui-font-weight', `${uiFontWeight}`);

  const animEnabled = appearance?.animationsEnabled !== false;
  root.setAttribute('data-animations', animEnabled ? 'on' : 'off');
  const speedMs = typeof appearance?.animationSpeedMs === 'number' ? Math.max(0, Math.min(400, appearance.animationSpeedMs)) : 160;
  root.style.setProperty('--yuzu-motion-ms', animEnabled ? `${speedMs}ms` : '0ms');

  const panelAnim = appearance?.panelAnimationsEnabled !== false && animEnabled;
  root.setAttribute('data-panel-animations', panelAnim ? 'on' : 'off');
}
