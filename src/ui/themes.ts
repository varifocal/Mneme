// AOSP Material You (Monet) dynamic color palettes

import type { AccentTheme, SurfaceTheme } from '../types';

interface MonetPalette {
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  surface: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
  onSurface: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  error: string;
  errorContainer: string;
  onErrorContainer: string;
}

const DARK_PALETTES: Record<AccentTheme, MonetPalette> = {
  pixel: {
    primary: '#A8C7FA',
    onPrimary: '#062E6F',
    primaryContainer: '#0842A0',
    onPrimaryContainer: '#D3E3FD',
    secondary: '#C2E7FF',
    secondaryContainer: '#004A77',
    onSecondaryContainer: '#C2E7FF',
    tertiary: '#6DD58C',
    tertiaryContainer: '#0F5223',
    onTertiaryContainer: '#C4EED0',
    surface: '#111318',
    surfaceContainerLowest: '#0C0E13',
    surfaceContainerLow: '#191C20',
    surfaceContainer: '#1D2024',
    surfaceContainerHigh: '#282A2F',
    surfaceContainerHighest: '#33353A',
    onSurface: '#E2E2E9',
    onSurfaceVariant: '#C4C6D0',
    outline: '#8E9099',
    outlineVariant: '#44474F',
    error: '#FFB4AB',
    errorContainer: '#93000A',
    onErrorContainer: '#FFDAD6',
  },
  sage: {
    primary: '#A6D396',
    onPrimary: '#12380B',
    primaryContainer: '#295020',
    onPrimaryContainer: '#C1EFB0',
    secondary: '#BCCBB0',
    secondaryContainer: '#3D4B36',
    onSecondaryContainer: '#D8E7CB',
    tertiary: '#A0CFD0',
    tertiaryContainer: '#1E4E4F',
    onTertiaryContainer: '#BCEBEC',
    surface: '#11140F',
    surfaceContainerLowest: '#0C0F0A',
    surfaceContainerLow: '#191D17',
    surfaceContainer: '#1D211B',
    surfaceContainerHigh: '#272B25',
    surfaceContainerHighest: '#32362F',
    onSurface: '#E1E4DA',
    onSurfaceVariant: '#C3C8BC',
    outline: '#8D9387',
    outlineVariant: '#43483F',
    error: '#FFB4AB',
    errorContainer: '#93000A',
    onErrorContainer: '#FFDAD6',
  },
  terracotta: {
    primary: '#FFB59D',
    onPrimary: '#561E0B',
    primaryContainer: '#72341F',
    onPrimaryContainer: '#FFDBD0',
    secondary: '#E7BDB0',
    secondaryContainer: '#5D4036',
    onSecondaryContainer: '#FFDBD0',
    tertiary: '#D6C68D',
    tertiaryContainer: '#51461A',
    onTertiaryContainer: '#F3E2A7',
    surface: '#171210',
    surfaceContainerLowest: '#110D0C',
    surfaceContainerLow: '#201A18',
    surfaceContainer: '#241E1C',
    surfaceContainerHigh: '#2F2826',
    surfaceContainerHighest: '#3A3331',
    onSurface: '#ECE0DC',
    onSurfaceVariant: '#D4C3BD',
    outline: '#9C8E88',
    outlineVariant: '#504440',
    error: '#FFB4AB',
    errorContainer: '#93000A',
    onErrorContainer: '#FFDAD6',
  },
  iris: {
    primary: '#CFBCFF',
    onPrimary: '#381E72',
    primaryContainer: '#4F378B',
    onPrimaryContainer: '#E9DDFF',
    secondary: '#CCC2DC',
    secondaryContainer: '#4A4458',
    onSecondaryContainer: '#E8DEF8',
    tertiary: '#EFB8C8',
    tertiaryContainer: '#633B48',
    onTertiaryContainer: '#FFD8E4',
    surface: '#141218',
    surfaceContainerLowest: '#0F0D13',
    surfaceContainerLow: '#1D1B20',
    surfaceContainer: '#211F26',
    surfaceContainerHigh: '#2B2930',
    surfaceContainerHighest: '#36343B',
    onSurface: '#E6E0E9',
    onSurfaceVariant: '#CAC4D0',
    outline: '#938F99',
    outlineVariant: '#49454F',
    error: '#FFB4AB',
    errorContainer: '#93000A',
    onErrorContainer: '#FFDAD6',
  },
};

const LIGHT_PALETTES: Record<AccentTheme, MonetPalette> = {
  pixel: {
    primary: '#0B57D0',
    onPrimary: '#FFFFFF',
    primaryContainer: '#D3E3FD',
    onPrimaryContainer: '#041E49',
    secondary: '#00639B',
    secondaryContainer: '#C2E7FF',
    onSecondaryContainer: '#001D35',
    tertiary: '#146C2E',
    tertiaryContainer: '#C4EED0',
    onTertiaryContainer: '#072711',
    surface: '#F8F9FA',
    surfaceContainerLowest: '#FFFFFF',
    surfaceContainerLow: '#F1F3F6',
    surfaceContainer: '#ECEFF4',
    surfaceContainerHigh: '#E4E8EE',
    surfaceContainerHighest: '#DCE1E8',
    onSurface: '#1B1C1F',
    onSurfaceVariant: '#44474F',
    outline: '#74777F',
    outlineVariant: '#C4C6D0',
    error: '#B3261E',
    errorContainer: '#F9DEDC',
    onErrorContainer: '#410E0B',
  },
  sage: {
    primary: '#3B6939',
    onPrimary: '#FFFFFF',
    primaryContainer: '#BCF0B4',
    onPrimaryContainer: '#002204',
    secondary: '#52634F',
    secondaryContainer: '#D5E8CF',
    onSecondaryContainer: '#111F0F',
    tertiary: '#38656A',
    tertiaryContainer: '#BCEBF0',
    onTertiaryContainer: '#002023',
    surface: '#F7FBF1',
    surfaceContainerLowest: '#FFFFFF',
    surfaceContainerLow: '#F1F5EB',
    surfaceContainer: '#EBEFE5',
    surfaceContainerHigh: '#E5E9DF',
    surfaceContainerHighest: '#DFE4DA',
    onSurface: '#181D17',
    onSurfaceVariant: '#424940',
    outline: '#72796F',
    outlineVariant: '#C2C9BD',
    error: '#B3261E',
    errorContainer: '#F9DEDC',
    onErrorContainer: '#410E0B',
  },
  terracotta: {
    primary: '#8F4C35',
    onPrimary: '#FFFFFF',
    primaryContainer: '#FFDBD0',
    onPrimaryContainer: '#3A0B00',
    secondary: '#77574C',
    secondaryContainer: '#FFDBD0',
    onSecondaryContainer: '#2C150D',
    tertiary: '#6A5E2F',
    tertiaryContainer: '#F3E2A7',
    onTertiaryContainer: '#221B00',
    surface: '#FFF8F6',
    surfaceContainerLowest: '#FFFFFF',
    surfaceContainerLow: '#FCF1EE',
    surfaceContainer: '#F6EBE8',
    surfaceContainerHigh: '#F0E5E2',
    surfaceContainerHighest: '#EADFD9',
    onSurface: '#231917',
    onSurfaceVariant: '#53433E',
    outline: '#85736D',
    outlineVariant: '#D8C2BB',
    error: '#B3261E',
    errorContainer: '#F9DEDC',
    onErrorContainer: '#410E0B',
  },
  iris: {
    primary: '#6750A4',
    onPrimary: '#FFFFFF',
    primaryContainer: '#EADDFF',
    onPrimaryContainer: '#21005D',
    secondary: '#625B71',
    secondaryContainer: '#E8DEF8',
    onSecondaryContainer: '#1D192B',
    tertiary: '#7D5260',
    tertiaryContainer: '#FFD8E4',
    onTertiaryContainer: '#31111D',
    surface: '#FEF7FF',
    surfaceContainerLowest: '#FFFFFF',
    surfaceContainerLow: '#F7F2FA',
    surfaceContainer: '#F3EDF7',
    surfaceContainerHigh: '#ECE6F0',
    surfaceContainerHighest: '#E6E0E9',
    onSurface: '#1D1B20',
    onSurfaceVariant: '#49454F',
    outline: '#79747E',
    outlineVariant: '#CAC4D0',
    error: '#B3261E',
    errorContainer: '#F9DEDC',
    onErrorContainer: '#410E0B',
  },
};

export function applyMonetTheme(accent: AccentTheme, surface: SurfaceTheme): void {
  const p = (surface === 'dark' ? DARK_PALETTES : LIGHT_PALETTES)[accent];
  const root = document.documentElement;
  root.dataset.theme = surface;
  root.dataset.accent = accent;

  const vars: Record<string, string> = {
    '--md-sys-color-primary': p.primary,
    '--md-sys-color-on-primary': p.onPrimary,
    '--md-sys-color-primary-container': p.primaryContainer,
    '--md-sys-color-on-primary-container': p.onPrimaryContainer,
    '--md-sys-color-secondary': p.secondary,
    '--md-sys-color-secondary-container': p.secondaryContainer,
    '--md-sys-color-on-secondary-container': p.onSecondaryContainer,
    '--md-sys-color-tertiary': p.tertiary,
    '--md-sys-color-tertiary-container': p.tertiaryContainer,
    '--md-sys-color-on-tertiary-container': p.onTertiaryContainer,
    '--md-sys-color-surface': p.surface,
    '--md-sys-color-surface-container-lowest': p.surfaceContainerLowest,
    '--md-sys-color-surface-container-low': p.surfaceContainerLow,
    '--md-sys-color-surface-container': p.surfaceContainer,
    '--md-sys-color-surface-container-high': p.surfaceContainerHigh,
    '--md-sys-color-surface-container-highest': p.surfaceContainerHighest,
    '--md-sys-color-on-surface': p.onSurface,
    '--md-sys-color-on-surface-variant': p.onSurfaceVariant,
    '--md-sys-color-outline': p.outline,
    '--md-sys-color-outline-variant': p.outlineVariant,
    '--md-sys-color-error': p.error,
    '--md-sys-color-error-container': p.errorContainer,
    '--md-sys-color-on-error-container': p.onErrorContainer,
  };

  for (const [k, v] of Object.entries(vars)) {
    root.style.setProperty(k, v);
  }
}
