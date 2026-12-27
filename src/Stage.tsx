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

interface ActorViewProps {
  info: ShowcaseCharacterInfo;
  active: boolean;
  bubble?: StageBubble;
  onSelect: () => void;
  register: (id: string, character: ShowcaseCharacter | null) => void;
}

const ActorView: React.FC<ActorViewProps> = ({
  info,
  active,
  bubble,
  onSelect,
  register,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<ActorStatus>('loading');
  const [attempt, setAttempt] = useState(0);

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
      <canvas ref={canvasRef} className="actor-canvas" aria-hidden="true" />

      {status === 'loading' && (
        <div className="actor-state" aria-hidden="true">
          <span className="actor-spinner" />
          <span>加载中…</span>
        </div>
      )}
      {status === 'error' && (
        <div className="actor-state actor-state-error" role="status">
          <span>没有加载出来</span>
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
          {bubble.text}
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
        <span className="actor-pick-dot" aria-hidden="true" />
        <span className="actor-pick-name">{info.name}</span>
        <span className="actor-pick-outfit">{info.outfit}</span>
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
      <div className="stage-decor" aria-hidden="true">
        <span className="stage-arc" />
        <span className="stage-arc stage-arc-outer" />
        <span className="stage-petal stage-petal-a" />
        <span className="stage-petal stage-petal-b" />
        <span className="stage-petal stage-petal-c" />
      </div>
      <div className="stage-actors">
        {characters.map((info) => (
          <ActorView
            key={info.id}
            info={info}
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
