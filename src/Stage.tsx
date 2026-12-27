import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type { ShowcaseCharacterInfo } from './catalog';
import { ShowcaseCharacter } from './ShowcaseCharacter';
import type { Mood } from './persona';

export interface StageBubble {
  readonly text: string;
  readonly nonce: number;
}

export interface StageHandle {
  talk(characterId: string, mood: Mood, durationMs: number): void;
  silenceAll(): void;
}

interface StageProps {
  characters: readonly ShowcaseCharacterInfo[];
  activeId: string;
  onSelect: (id: string) => void;
  bubbles: Readonly<Record<string, StageBubble | undefined>>;
}

type ActorStatus = 'loading' | 'ready' | 'error';

const OUTFIT_EN: Record<string, string> = {
  校服: 'UNIFORM',
  便装: 'CASUAL',
};

interface ActorViewProps {
  info: ShowcaseCharacterInfo;
  index: number;
  active: boolean;
  bubble?: StageBubble;
  onSelect: () => void;
  register: (id: string, character: ShowcaseCharacter | null) => void;
}

const ActorView: React.FC<ActorViewProps> = ({
  info,
  index,
  active,
  bubble,
  onSelect,
  register,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<ActorStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const outfitEn = OUTFIT_EN[info.outfit] ?? 'MODEL';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    setStatus('loading');
    const character = new ShowcaseCharacter(canvas, info.pack);
    register(info.id, character);
    character.load().then(
      () => {
        if (!cancelled) setStatus('ready');
      },
      () => {
        if (!cancelled) setStatus('error');
      }
    );
    return () => {
      cancelled = true;
      register(info.id, null);
      character.destroy();
    };
  }, [attempt, info.id, info.pack, register]);

  return (
    <div
      className={`stage-actor${active ? ' is-active' : ''}${status === 'ready' ? ' is-ready' : ''}`}
      data-actor={info.id}
      onClick={onSelect}
    >
      <span className="actor-halo" aria-hidden="true" />
      <canvas ref={canvasRef} className="actor-canvas" aria-hidden="true" />

      {status === 'loading' && (
        <div className="actor-state" aria-hidden="true">
          <span className="actor-loader">
            <span className="actor-loader-ring" />
            <span className="actor-loader-core" />
          </span>
          <span className="actor-state-title">载入角色模型</span>
          <span className="actor-state-sub">LOADING · RIG {String(index + 1).padStart(2, '0')}</span>
        </div>
      )}
      {status === 'error' && (
        <div className="actor-state actor-state-error" role="status">
          <span className="actor-state-sub">ERR · MODEL NOT FOUND</span>
          <span className="actor-state-title">没有加载出来</span>
          <button
            type="button"
            className="actor-retry"
            onClick={(event) => {
              event.stopPropagation();
              setAttempt((n) => n + 1);
            }}
          >
            再试一次
          </button>
        </div>
      )}

      {bubble && (
        <div className="actor-bubble" key={bubble.nonce} role="status">
          <span className="actor-bubble-tag">{info.name} · {info.outfit}</span>
          <p>{bubble.text}</p>
        </div>
      )}

      <button
        type="button"
        className="actor-pick"
        aria-pressed={active}
        aria-label={`和${info.name}（${info.outfit}）聊天`}
        onClick={(event) => {
          event.stopPropagation();
          onSelect();
        }}
      >
        <span className="actor-pick-index" aria-hidden="true">
          {String(index + 1).padStart(2, '0')}
        </span>
        <span className="actor-pick-dot" aria-hidden="true" />
        <span className="actor-pick-text">
          <span className="actor-pick-name">{info.name}</span>
          <span className="actor-pick-outfit">
            {info.outfit} · {outfitEn}
          </span>
        </span>
      </button>
    </div>
  );
};

export const Stage = forwardRef<StageHandle, StageProps>(function Stage(
  { characters, activeId, onSelect, bubbles },
  ref
) {
  const actorsRef = useRef<Map<string, ShowcaseCharacter>>(new Map());

  const register = useCallback((id: string, character: ShowcaseCharacter | null) => {
    if (character) actorsRef.current.set(id, character);
    else actorsRef.current.delete(id);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      talk(characterId, mood, durationMs) {
        actorsRef.current.get(characterId)?.talk(mood, durationMs);
      },
      silenceAll() {
        for (const actor of actorsRef.current.values()) actor.silence();
      },
    }),
    []
  );

  return (
    <section className="stage-card" aria-label="加藤惠 Live2D 舞台">
      <div className="stage-sky" aria-hidden="true">
        <span className="sky-glow sky-glow-moon" />
        <span className="sky-glow sky-glow-rose" />
        <span className="sky-glow sky-glow-cyan" />
        <span className="sky-grid" />
        <span className="sky-ring sky-ring-1" />
        <span className="sky-ring sky-ring-2" />
        <span className="sky-ring sky-ring-3" />
        <span className="sky-breath" />
      </div>

      <div className="stage-ghost" aria-hidden="true">
        <span className="stage-ghost-kanji">加藤惠</span>
        <span className="stage-ghost-romaji">KATO MEGUMI · 冴えない彼女の育てかた</span>
      </div>

      <div className="stage-hud" aria-hidden="true">
        <span className="hud-corner hud-tl" />
        <span className="hud-corner hud-tr" />
        <span className="hud-corner hud-bl" />
        <span className="hud-corner hud-br" />
        <div className="hud-row hud-row-top">
          <span className="hud-chip">
            <i className="hud-dot" />
            STAGE 01
          </span>
          <span className="hud-text">LIVE2D · REAL-TIME RENDER</span>
          <span className="hud-text hud-right">
            {String(characters.length).padStart(2, '0')} MODELS
          </span>
        </div>
        <div className="hud-row hud-row-bottom">
          <span className="hud-text hud-serif">「 路人女主的养成方法 」</span>
          <span className="hud-text hud-right">MEGUMI KATO · CHARACTER ARCHIVE</span>
        </div>
      </div>

      <div className="stage-actors">
        {characters.map((info, index) => (
          <ActorView
            key={info.id}
            info={info}
            index={index}
            active={info.id === activeId}
            bubble={info.id === activeId ? bubbles[info.id] : undefined}
            onSelect={() => onSelect(info.id)}
            register={register}
          />
        ))}
      </div>
    </section>
  );
});
