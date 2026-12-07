/** Public export allowlist. Imported/private packs are never eligible. */
export const PUBLIC_CHARACTER_OPTIONS = /** @type {const} */ ([
  { id: 'little-vivi', label: 'Little Vivi' },
  { id: 'jingjing', label: 'Jingjing' },
  { id: 'gugugaga', label: 'Gugugaga' },
  { id: 'vivi', label: 'Vivi (Desktop Dev model)' },
]);
export const DEFAULT_PUBLIC_CHARACTERS = ['little-vivi', 'jingjing', 'gugugaga'];

/** @param {unknown} ids @param {unknown} starter */
export function publicCharacterSelection(ids, starter) {
  if (ids === undefined && starter === undefined) {
    return { characterIds: [...DEFAULT_PUBLIC_CHARACTERS], defaultCharacterId: 'little-vivi' };
  }
  if (!Array.isArray(ids) || !ids.includes('little-vivi') ||
    ids.some(id => !PUBLIC_CHARACTER_OPTIONS.some(option => option.id === id)) ||
    new Set(ids).size !== ids.length || typeof starter !== 'string' || !ids.includes(starter)) {
    return null;
  }
  return {
    characterIds: PUBLIC_CHARACTER_OPTIONS.filter(option => ids.includes(option.id)).map(option => String(option.id)),
    defaultCharacterId: starter,
  };
}
