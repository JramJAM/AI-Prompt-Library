// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
// Synthetic schema-2 themes for import, layout and persistence tests only.
function sample(id, name, appearance, ink, paper, accent) {
  const roles = {};
  for (const role of ['appBackground', 'surface', 'alternateSurface', 'elevatedSurface', 'inputBackground',
    'onPrimaryAction', 'onPrimaryHover', 'onPrimaryPressed', 'onSecondaryAction', 'navigationText',
    'navigationFocus', 'selectedForeground', 'successBackground', 'warningBackground', 'errorBackground',
    'informationBackground']) roles[role] = 'paper';
  for (const role of ['primaryText', 'secondaryText', 'disabledText', 'decorativeBorder', 'controlBorder',
    'selectedBorder', 'focusIndicator', 'inputText', 'placeholder', 'inputBorder', 'modalScrim',
    'successForeground', 'warningForeground', 'errorForeground', 'informationForeground']) roles[role] = 'ink';
  for (const role of ['navigationBackground', 'primaryAction', 'primaryHover', 'primaryPressed',
    'secondaryAction', 'selectedBackground', 'linkText', 'linkHover', 'graphicAccent']) roles[role] = 'accent';
  return {
    schemaVersion: 2, id, name, appearance, description: name + ' preview',
    swatches: { ink, paper, accent }, roles, treatments: { scrimOpacity: 0.5 },
  };
}

export const catalog = {
  schemaVersion: 2,
  themes: [
    sample('test-blue', 'Blue ink', 'light', '#112233', '#ffffff', '#124599'),
    sample('test-gold', 'Gold leaf', 'dark', '#ffffdd', '#151515', '#ffd955'),
    sample('test-pink', 'Berry', 'light', '#181818', '#fffafa', '#801542'),
    sample('test-mint', 'Mint', 'dark', '#ffffff', '#002222', '#aaffcc'),
  ],
};

export const themeFile = (data = catalog, name = 'themes.json') => ({
  name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
});
