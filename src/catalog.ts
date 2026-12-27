import { CHARACTER_PACKS } from './packs';
import type { CharacterPack } from './types';

export interface ShowcaseCharacterInfo {
  readonly id: string;
  readonly name: string;
  readonly outfit: string;
  readonly avatar: string;
  readonly pack: CharacterPack;
}

function splitDisplayName(fullName: string): { name: string; outfit: string } {
  const sep = fullName.indexOf('·');
  if (sep <= 0) return { name: fullName, outfit: '' };
  return { name: fullName.slice(0, sep).trim(), outfit: fullName.slice(sep + 1).trim() };
}

/** Characters shown on the stage, in pack order. */
export function getShowcaseCharacters(): ShowcaseCharacterInfo[] {
  return CHARACTER_PACKS.map((pack) => {
    const copy = pack.i18n['zh-CN'];
    const { name, outfit } = splitDisplayName(copy.name);
    return {
      id: pack.id,
      name,
      outfit: outfit || copy.name,
      avatar: pack.avatar.candidates[0],
      pack,
    };
  });
}
