/** An empty value keeps the workspace theme. */
export function isPreviewBackgroundColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

export function getPreviewColors(background: string) {
  if (!isPreviewBackgroundColor(background)) return undefined;

  const rgb = [1, 3, 5].map((index) => parseInt(background.slice(index, index + 2), 16));
  const linear = rgb.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  // Choose the foreground with the higher contrast ratio against the selected background.
  const light = luminance > Math.sqrt(0.05 * 1.05) - 0.05;
  const ink = light ? 0 : 255;
  const solidInk = [ink, ink, ink].join(' ');
  const mix = (amount: number) => rgb.map((channel) => Math.round(channel + (ink - channel) * amount)).join(' ');
  const tint = (channels: number[]) => channels.map((channel) => Math.round(ink * 0.78 + channel * 0.22)).join(' ');
  const base = rgb.join(' ');

  return {
    scheme: light ? 'light' : 'dark',
    tokens: {
      '--color-canvas': base, '--color-surface': base, '--color-panel': mix(0.05),
      '--color-elevated': mix(0.07), '--color-muted': mix(0.06),
      '--color-control': mix(0.1), '--color-control-hover': mix(0.16),
      '--color-hover': mix(0.09), '--color-selected': mix(0.13),
      '--color-line': mix(0.2), '--color-line-strong': mix(0.35),
      '--color-fg': solidInk, '--color-fg-muted': solidInk,
      '--color-fg-subtle': mix(0.85), '--color-fg-faint': mix(0.75),
      '--color-accent': tint([0, 120, 255]), '--color-violet': tint([160, 55, 255]),
      '--color-success': tint([0, 180, 55]), '--color-warning': tint([220, 135, 0]),
      '--color-danger': tint([255, 35, 35]),
    },
  } as const;
}
