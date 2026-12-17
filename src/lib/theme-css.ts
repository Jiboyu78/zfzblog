/**
 * 主题 CSS 变量生成
 *
 * 机制：
 *   1. Tailwind v4 的 `@theme inline` 把工具类指向运行时变量
 *      （如 `bg-primary` → `background-color: var(--t-primary)`）。
 *   2. 本模块把 config/theme.ts 里的预设展开成两套变量，由 BaseLayout
 *      以内联 <style> 注入 <html>：
 *        --t-*   旧版色板（sakura / snow / mono / shirone 都有）
 *        --m3-*  Material 3 角色色 + 形状 / 间距 / 字阶（新组件用）
 *   3. 换 preset = 换一份变量，不需要重新编译 Tailwind 工具类。
 *
 * 旧预设没有显式 M3 角色色时，从 Palette 派生一套，
 * 保证新组件切回旧预设也不会变成无色。
 */

import { getPreset } from '@/config/theme';
import { site } from '@/config/site';
import type { Palette, M3Roles } from '@/config/theme';

function paletteVars(p: Palette) {
  return {
    '--t-primary': p.primary,
    '--t-primary-light': p.primaryLight,
    '--t-primary-dark': p.primaryDark,
    '--t-accent': p.accent,
    '--t-accent-alt': p.accentAlt,
    '--t-bg': p.bg,
    '--t-bg-soft': p.bgSoft,
    '--t-bg-card': p.bgCard,
    '--t-ink': p.ink,
    '--t-ink-strong': p.inkStrong,
    '--t-ink-mute': p.inkMute,
    '--t-line': p.line,
    '--t-line-soft': p.lineSoft,
    '--t-code': p.code,
    '--t-code-bg': p.codeBg,
    '--t-shadow-color': p.shadowColor,
    '--t-gradient-from': p.gradientFrom,
    '--t-gradient-to': p.gradientTo,
  };
}

const mix = (a: string, b: string, pct: number) =>
  `color-mix(in srgb, ${a} ${pct}%, ${b})`;

/** 从旧版 Palette 派生 M3 角色色（近似映射，只求不出错，不求色阶精确） */
function deriveM3(p: Palette, dark: boolean): M3Roles {
  return {
    primary: p.primary,
    onPrimary: dark ? p.bg : '#ffffff',
    primaryContainer: mix(p.primary, p.bgCard, 22),
    onPrimaryContainer: dark ? p.primaryLight : p.primaryDark,
    secondary: p.accentAlt,
    onSecondary: dark ? p.bg : '#ffffff',
    secondaryContainer: mix(p.accentAlt, p.bgCard, 18),
    onSecondaryContainer: p.inkStrong,
    tertiary: p.accent,
    onTertiary: dark ? p.bg : '#ffffff',
    tertiaryContainer: mix(p.accent, p.bgCard, 20),
    onTertiaryContainer: p.inkStrong,
    surface: p.bgCard,
    surfaceDim: p.bgSoft,
    surfaceBright: p.bgCard,
    surfaceContainerLowest: p.bgCard,
    surfaceContainerLow: p.bg,
    surfaceContainer: p.bgSoft,
    surfaceContainerHigh: mix(p.bgSoft, p.ink, 6),
    surfaceContainerHighest: mix(p.bgSoft, p.ink, 10),
    surfaceVariant: p.bgSoft,
    onSurface: p.ink,
    onSurfaceVariant: p.inkMute,
    outline: p.inkMute,
    outlineVariant: p.line,
    inverseSurface: p.inkStrong,
    inverseOnSurface: p.bgCard,
    inversePrimary: p.primaryLight,
    error: dark ? '#f97386' : '#b3261e',
    onError: dark ? '#490013' : '#ffffff',
    errorContainer: dark ? '#871c34' : '#ffdad6',
    onErrorContainer: dark ? '#ff97a3' : '#410002',
    shadow: `rgba(${p.shadowColor}, 0.12)`,
    scrim: `rgba(${p.shadowColor}, 0.32)`,
    pageBg: p.bg,
    cardBg: p.bgCard,
    codeBlockBg: p.bgSoft,
    inlineCodeBg: p.codeBg,
    fieldFilledBg: p.bgSoft,
  };
}

/** camelCase → --m3-kebab-case */
function m3Vars(roles: M3Roles): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(roles)) {
    const name = key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
    out[`--m3-${name}`] = value;
  }
  return out;
}

/** 形状：M3 圆角阶梯（控件 12 / 容器 16 / 对话框 28 / 胶囊 full） */
const SHAPE: Record<string, string> = {
  '--m3-shape-xs': '4px',
  '--m3-shape-s': '8px',
  '--m3-shape-m': '12px',
  '--m3-shape-l': '16px',
  '--m3-shape-l-increased': '20px',
  '--m3-shape-xl': '28px',
  '--m3-shape-xl-increased': '32px',
  '--m3-shape-full': '9999px',
};

/** 间距：8dp 网格 + 4dp 微步 */
const SPACE: Record<string, string> = {
  '--m3-space-1': '4px',
  '--m3-space-2': '8px',
  '--m3-space-3': '12px',
  '--m3-space-4': '16px',
  '--m3-space-5': '20px',
  '--m3-space-6': '24px',
  '--m3-space-8': '32px',
  '--m3-space-10': '40px',
};

/**
 * 字阶：M3 15 级（display / headline / title / body / label × lg / md / sm）+ code。
 * 写成 `font` 简写，用法：font: var(--m3-type-title-md);
 */
const TYPE: Record<string, string> = {
  '--m3-type-display-lg': '400 56px/64px var(--t-font-display)',
  '--m3-type-display-md': '400 45px/52px var(--t-font-display)',
  '--m3-type-display-sm': '400 36px/44px var(--t-font-display)',
  '--m3-type-headline-lg': '400 32px/40px var(--t-font-display)',
  '--m3-type-headline-md': '400 28px/36px var(--t-font-display)',
  '--m3-type-headline-sm': '400 24px/32px var(--t-font-display)',
  '--m3-type-title-lg': '400 22px/28px var(--t-font-sans)',
  '--m3-type-title-md': '500 16px/24px var(--t-font-sans)',
  '--m3-type-title-sm': '500 14px/20px var(--t-font-sans)',
  '--m3-type-body-lg': '400 16px/24px var(--t-font-sans)',
  '--m3-type-body-md': '400 14px/20px var(--t-font-sans)',
  '--m3-type-body-sm': '400 12px/16px var(--t-font-sans)',
  '--m3-type-label-lg': '500 14px/20px var(--t-font-sans)',
  '--m3-type-label-md': '500 12px/16px var(--t-font-sans)',
  '--m3-type-label-sm': '500 11px/16px var(--t-font-sans)',
  '--m3-type-code': '400 14px/24px var(--t-font-mono)',
};

/** 明亮模式下 :root 的变量 */
export function lightVars(): Record<string, string> {
  const preset = getPreset(site.preset);
  const roles = preset.m3?.light ?? deriveM3(preset.light, false);
  return {
    ...paletteVars(preset.light),
    ...m3Vars(roles),
    ...SHAPE,
    ...SPACE,
    ...TYPE,
    '--t-radius-sm': preset.radius.sm,
    '--t-radius-md': preset.radius.md,
    '--t-radius-lg': preset.radius.lg,
    '--t-radius-xl': preset.radius.xl,
    '--t-radius-full': preset.radius.full,
    '--t-shadow-card': preset.shadow.card,
    '--t-shadow-float': preset.shadow.float,
    '--t-shadow-button': preset.shadow.button,
    '--t-shadow-glow': preset.shadow.glow,
    '--t-reveal-distance': preset.motion.revealDistance,
    '--t-duration': preset.motion.duration,
    '--t-ease': preset.motion.ease,
    '--t-texture': preset.light.texture || 'none',
    // 字体族：此前漏发，导致所有 font: var(--t-font-*) / var(--m3-type-*) 简写失效
    '--t-font-sans': preset.font.sans,
    '--t-font-display': preset.font.display,
    '--t-font-mono': preset.font.mono,
  };
}

/** 暗色模式下 html.dark 的变量 */
export function darkVars(): Record<string, string> {
  const preset = getPreset(site.preset);
  const roles = preset.m3?.dark ?? deriveM3(preset.dark, true);
  return {
    ...paletteVars(preset.dark),
    ...m3Vars(roles),
    '--t-texture': preset.dark.texture || 'none',
  };
}

/** 生成完整的 <style> 文本 */
export function themeStyleText(): string {
  const decl = (vars: Record<string, string>) =>
    Object.entries(vars)
      .map(([k, v]) => `  ${k}: ${v};`)
      .join('\n');
  return `:root {\n${decl(lightVars())}\n}\n\nhtml.dark {\n${decl(darkVars())}\n}\n`;
}
