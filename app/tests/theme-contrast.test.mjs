import assert from 'node:assert/strict';
import { test } from 'node:test';
import { colors as palettes } from '../src/theme/colors.ts';

function luminance(hex) {
  const channels = hex.slice(1).match(/../g).map((value) => {
    const c = parseInt(value, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

for (const [scheme, colors] of Object.entries(palettes)) {
  test(scheme + ' text and controls meet 4.5:1 contrast', () => {
    const pairs = [[colors.button, '#FFFFFF'], [colors.cover, '#EAE0FF']];
    for (const ink of [colors.text, colors.textSecondary, colors.textTertiary, colors.primary]) {
      for (const paper of [colors.background, colors.surface, colors.surfaceVariant]) {
        pairs.push([ink, paper]);
      }
    }
    for (const [ink, paper] of pairs) {
      const [low, high] = [luminance(ink), luminance(paper)].sort((a, b) => a - b);
      assert.ok((high + 0.05) / (low + 0.05) >= 4.5, ink + ' on ' + paper);
    }
  });
}
