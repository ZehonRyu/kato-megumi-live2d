import type { CharacterRenderConfig } from 'banana-live2d-player';

export interface PackCopy {
  readonly name: string;
  readonly studioTitle: string;
  readonly tagline: string;
  readonly featureHint: string;
  readonly keywords: string;
}

/** Shape of the on-disk character pack JSON (only the fields this showcase reads). */
export interface RawCharacterPack {
  readonly schema: number;
  readonly id: string;
  readonly order: number;
  readonly accent: string;
  readonly assetBase: string;
  readonly rig?: string;
  readonly avatar: {
    readonly candidates: readonly string[];
    readonly badgeStyle?: string;
  };
  readonly render?: unknown;
  readonly i18n: Readonly<Record<string, PackCopy>> & {
    readonly 'zh-CN': PackCopy;
  };
  /** Opt-in chat endpoint; only packs declaring it take the stage. */
  readonly agentChat?: { readonly endpoint: string };
  /** Still-portrait packs set `staticHead` so the head and body never sway. */
  readonly motion?: { readonly staticHead?: boolean };
}

export interface CharacterPack {
  readonly id: string;
  readonly order: number;
  readonly accent: string;
  readonly assetBase: string;
  readonly rigUrl: string;
  readonly avatar: {
    readonly candidates: readonly string[];
    readonly badgeStyle: 'icon' | 'portrait';
  };
  readonly render?: CharacterRenderConfig;
  readonly i18n: Readonly<Record<string, PackCopy>> & {
    readonly 'zh-CN': PackCopy;
  };
  readonly agentChat?: { readonly endpoint: string };
  readonly motion?: { readonly staticHead?: boolean };
}
