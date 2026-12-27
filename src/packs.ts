import type { CharacterRenderConfig } from 'banana-live2d-player';
import type { CharacterPack, RawCharacterPack } from './types';
import katoUniform from './packs/kato-megumi.json';
import katoCasual from './packs/kato-megumi-casual.json';

const RAW_PACKS = [katoUniform, katoCasual] as unknown as readonly RawCharacterPack[];

function resolvePack(raw: RawCharacterPack): CharacterPack {
  const assetBase = raw.assetBase.replace(/\/+$/, '');
  const rig = raw.rig && raw.rig.length > 0 ? raw.rig : 'rig.json';
  const candidates = raw.avatar.candidates.map((rel) =>
    rel.startsWith('./') || rel.startsWith('/') ? rel : `${assetBase}/${rel}`,
  );
  return {
    id: raw.id,
    order: raw.order,
    accent: raw.accent,
    assetBase,
    rigUrl: `${assetBase}/${rig}`,
    avatar: {
      candidates,
      badgeStyle: raw.avatar.badgeStyle === 'icon' ? 'icon' : 'portrait',
    },
    render: raw.render as CharacterRenderConfig | undefined,
    i18n: raw.i18n,
    agentChat: raw.agentChat,
    motion: raw.motion,
  };
}

/** Every pack that opts into the chat showcase and is a still-portrait rig. */
export const CHARACTER_PACKS: readonly CharacterPack[] = RAW_PACKS.map(resolvePack)
  .filter((pack) => Boolean(pack.agentChat) && pack.motion?.staticHead === true)
  .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
