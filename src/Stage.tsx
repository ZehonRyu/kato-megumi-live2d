import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type { ShowcaseCharacterInfo } from './catalog';
import { ShowcaseCharacter, type Framing } from './ShowcaseCharacter';
import type { Mood } from './persona';

export interface StageBubble {
  readonly text: string;
  readonly nonce: number;
}

export interface StageHandle {
  talk(characterId: string, mood: Mood, durationMs: number): void;
  silenceAll(): void;
  setMouthLevel(characterId: string, level: number | null): void;
}

interface StageProps {
  characters: readonly ShowcaseCharacterInfo[];
  activeId: string;
  framing: Framing;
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
  const [revealed, setRevealed] = useState('');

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

  // Reveal her line character by character, roughly in step with speech + lip sync.
  useEffect(() => {
    if (!active || !bubble) {
      setRevealed('');
      return;
    }
    const full = bubble.text;
    let cursor = 0;
    setRevealed('');
    const timer = window.setInterval(() => {
      cursor = Math.min(full.length, cursor + 1);
      setRevealed(full.slice(0, cursor));
      if (cursor >= full.length) window.clearInterval(timer);
    }, 92);
    return () => window.clearInterval(timer);
  }, [active, bubble?.nonce]);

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

      {active && bubble && (
        <div className="actor-bubble" key={bubble.nonce} role="status">
          <span className="actor-bubble-tag">
            <i className="actor-bubble-dot" aria-hidden="true" />
            {info.name} · {info.outfit}
          </span>
          <p>
            {revealed}
            {revealed.length < bubble.text.length && <span className="actor-bubble-caret" />}
          </p>
        </div>
      )}
    </div>
  );
};

export const Stage = forwardRef<StageHandle, StageProps>(function Stage(
  { characters, activeId, framing, onSelect, bubbles },
  ref
) {
  const actorsRef = useRef<Map<string, ShowcaseCharacter>>(new Map());
  const framingRef = useRef<Framing>(framing);
  framingRef.current = framing;

  const register = useCallback((id: string, character: ShowcaseCharacter | null) => {
    if (character) {
      character.setFraming(framingRef.current);
      actorsRef.current.set(id, character);
    } else {
      actorsRef.current.delete(id);
    }
  }, []);

  useEffect(() => {
    for (const actor of actorsRef.current.values()) actor.setFraming(framing);
  }, [framing]);

  useImperativeHandle(
    ref,
    () => ({
      talk(characterId, mood, durationMs) {
        actorsRef.current.get(characterId)?.talk(mood, durationMs);
      },
      silenceAll() {
        for (const actor of actorsRef.current.values()) actor.silence();
      },
      setMouthLevel(characterId, level) {
        actorsRef.current.get(characterId)?.setMouthLevel(level);
      },
    }),
    []
  );

  const active = characters.find((item) => item.id === activeId) ?? characters[0];

  return (
    <section className="stage-card" aria-label={`${active?.name ?? '加藤惠'} Live2D 舞台`}>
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
            {active ? `${active.outfit} · ${OUTFIT_EN[active.outfit] ?? 'MODEL'}` : ''}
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

      <div className="outfit-dock" role="tablist" aria-label="切换加藤惠造型">
        {characters.map((info) => {
          const selected = info.id === activeId;
          return (
            <button
              key={info.id}
              type="button"
              role="tab"
              aria-selected={selected}
              className={`outfit-pick${selected ? ' is-active' : ''}`}
              title={`切换到${info.outfit}造型`}
              onClick={() => onSelect(info.id)}
            >
              <span className="outfit-pick-avatar">
                <img src={info.avatar} alt="" draggable={false} />
              </span>
              <span className="outfit-pick-copy">
                <span className="outfit-pick-name">{info.name}</span>
                <span className="outfit-pick-outfit">{info.outfit}</span>
              </span>
              <span className="outfit-pick-glow" aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </section>
  );
});
