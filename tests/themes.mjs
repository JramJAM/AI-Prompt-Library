// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
// Synthetic schema-2 themes for import, layout and persistence tests only.
function sample(id, name, appearance, ink, paper, accent) {
  const roles = {};
  for (const role of ['appBackground', 'surface', 'alternateSurface', 'elevatedSurface', 'inputBackground',
    'onPrimaryAction', 'onPrimaryHover', 'onPrimaryPressed', 'onSecondaryAction', 'navigationText',
    'navigationFocus', 'selectedForeground', 'successBackground', 'warningBackground', 'errorBackground',
    'informationBackground']) roles[role] = 's2';
  for (const role of ['primaryText', 'secondaryText', 'disabledText', 'decorativeBorder', 'controlBorder',
    'selectedBorder', 'focusIndicator', 'inputText', 'placeholder', 'inputBorder', 'modalScrim',
    'successForeground', 'warningForeground', 'errorForeground', 'informationForeground']) roles[role] = 's1';
  for (const role of ['navigationBackground', 'primaryAction', 'primaryHover', 'primaryPressed',
    'secondaryAction', 'selectedBackground', 'linkText', 'linkHover', 'graphicAccent']) roles[role] = 's3';
  return {
    schemaVersion: 2, id, name, appearance, description: name + ' preview',
    swatches: { s1: ink, s2: paper, s3: accent, s4: '#668877', s5: '#aa8866' },
    roles, treatments: { scrimOpacity: 0.5 }, metadata: { Source: 'Synthetic sample' },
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

// Paired variants for exercising an optional second file in disposable profiles.
export const pairedCatalog = {
  Source: 'https://github.com/JramJAM',
  themes: ['Strawberry', 'Apple', 'Cloud', 'Forest', 'Ocean', 'River'].flatMap(name =>
    ['light', 'dark'].map((mode, index) => {
      const { schemaVersion, treatments, ...theme } = catalog.themes[index];
      const key = 'sample-' + name.toLowerCase() + '-';
      return { ...theme, id: key + mode, name, description: name + ' sample',
        pairedThemeId: key + (index ? 'light' : 'dark'), scrimOpacity: treatments.scrimOpacity };
    })),
};
