import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  History,
  Maximize2,
  Minimize2,
  RotateCcw,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Ambient } from './Ambient';
import { getShowcaseCharacters, type ShowcaseCharacterInfo } from './catalog';
import { ChatPanel, type ChatMessage } from './ChatPanel';
import { requestReply, type ChatTurn } from './chat';
import { greetingFor, offlineReply, type OfflineReply } from './persona';
import type { Framing } from './ShowcaseCharacter';
import { Stage, type StageBubble, type StageHandle } from './Stage';
import { AsrSession, TtsPlayer } from './voice';

const VOICE_STORAGE_KEY = 'megumi-showcase-voice';
const MEMORY_STORAGE_KEY = 'megumi-showcase-memory';
const BUBBLE_LIFETIME_MS = 9000;

function readMemory(): string[] {
  try {
    const raw = window.localStorage.getItem(MEMORY_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string').slice(-6)
      : [];
  } catch {
    return [];
  }
}

function saveMemory(items: readonly string[]): void {
  try {
    window.localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore private-mode storage errors.
  }
}

const MEMORY_PATTERNS: readonly [RegExp, (m: RegExpMatchArray) => string][] = [
  [/我叫([\p{L}\p{N}]{1,10})/u, (m) => `用户名叫${m[1]}`],
  [/我(?:正在|在)?(?:做|写|开发|搞)([\p{L}\p{N}\s/-]{2,20})/u, (m) => `用户正在做${m[1].trim()}`],
  [/我(?:是)?(?:程序员|开发|工程师|做开发的)/u, () => '用户从事开发工作'],
  [/我(?:喜欢|爱)([\p{L}\p{N}]{2,15})/u, (m) => `用户喜欢${m[1]}`],
  [/我(?:最近)?(?:好累|很累|压力大|焦虑|迷茫)/u, () => '用户最近状态有点累，需要被安抚'],
];

function extractMemory(text: string): string[] {
  const current = readMemory();
  const next = [...current];
  for (const [pattern, build] of MEMORY_PATTERNS) {
    const match = text.match(pattern);
    if (!match) continue;
    const item = build(match);
    if (!next.includes(item)) next.push(item);
  }
  const trimmed = next.slice(-6);
  if (trimmed.some((item, index) => item !== current[index])) saveMemory(trimmed);
  return trimmed;
}

function readVoicePreference(): boolean {
  try {
    return window.localStorage.getItem(VOICE_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

function estimateSpeechMs(text: string): number {
  const chars = [...text].length;
  return Math.max(900, Math.min(9000, 420 + chars * 215));
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function pickVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | undefined {
  const voices = synth.getVoices();
  const zh = voices.filter(
    (voice) => /^zh([-_](CN|Hans))?/i.test(voice.lang) || /chinese|普通话|中文/i.test(voice.name)
  );
  return (
    zh.find((voice) =>
      /xiaoxiao|xiaoyi|tingting|meijia|huihui|yaoyao|普通话|chinese/i.test(voice.name)
    ) ?? zh[0]
  );
}

const EqualizerIcon = () => (
  <span className="eq-bars" aria-hidden="true">
    <i />
    <i />
    <i />
    <i />
  </span>
);

export function ShowcaseApp() {
  const characters = useMemo<ShowcaseCharacterInfo[]>(() => getShowcaseCharacters(), []);
  const [activeId, setActiveId] = useState<string>(() => characters[0]?.id ?? '');
  const nextIdRef = useRef(1);
  const nextMessageId = () => nextIdRef.current++;

  const makeGreeting = useCallback(
    (info: ShowcaseCharacterInfo): ChatMessage => {
      const greeting = greetingFor(info.outfit);
      return { id: nextMessageId(), role: 'character', text: greeting.text, mood: greeting.mood };
    },
    []
  );

  const [threads, setThreads] = useState<Record<string, ChatMessage[]>>(() => {
    const initial: Record<string, ChatMessage[]> = {};
    for (const info of characters) initial[info.id] = [makeGreeting(info)];
    return initial;
  });
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const [bubbles, setBubbles] = useState<Record<string, StageBubble | undefined>>({});
  const [voiceOn, setVoiceOn] = useState<boolean>(readVoicePreference);
  const [framing, setFraming] = useState<Framing>('portrait');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [listening, setListening] = useState(false);
  const [asrDraft, setAsrDraft] = useState('');
  const [micError, setMicError] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);

  const stageRef = useRef<StageHandle | null>(null);
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;
  const threadsRef = useRef(threads);
  threadsRef.current = threads;
  const voiceOnRef = useRef(voiceOn);
  voiceOnRef.current = voiceOn;
  const pendingRef = useRef<Set<string>>(new Set());
  const abortRef = useRef<Record<string, AbortController | undefined>>({});
  const epochsRef = useRef<Record<string, number | undefined>>({});
  const bubbleTimersRef = useRef<Record<string, number | undefined>>({});
  const speechTimerRef = useRef<number | undefined>(undefined);
  const asrRef = useRef<AsrSession | null>(null);
  const ttsRef = useRef<TtsPlayer | null>(null);
  if (!asrRef.current) asrRef.current = new AsrSession();
  if (!ttsRef.current) ttsRef.current = new TtsPlayer();

  const stopSpeaking = useCallback(() => {
    if (speechTimerRef.current) {
      window.clearTimeout(speechTimerRef.current);
      speechTimerRef.current = undefined;
    }
    ttsRef.current?.stop();
    stageRef.current?.setMouthLevel(activeIdRef.current, null);
    try {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    } catch {
      // Ignore browsers that restrict speechSynthesis on cancel.
    }
    setSpeaking(false);
  }, []);

  const speakText = useCallback((text: string, targetId?: string) => {
    if (typeof window === 'undefined') return;
    const target = targetId ?? activeIdRef.current;
    const finish = () => {
      if (speechTimerRef.current) {
        window.clearTimeout(speechTimerRef.current);
        speechTimerRef.current = undefined;
      }
      stageRef.current?.setMouthLevel(target, null);
      setSpeaking(false);
    };
    if (!voiceOnRef.current) {
      finish();
      return;
    }
    const duration = estimateSpeechMs(text);
    stageRef.current?.setMouthLevel(target, 0);
    setSpeaking(true);

    const fallbackToBrowser = () => {
      if (typeof window.speechSynthesis === 'undefined') {
        speechTimerRef.current = window.setTimeout(finish, duration);
        return;
      }
      try {
        const synth = window.speechSynthesis;
        synth.cancel();
        const utterance = new SpeechSynthesisUtterance(
          text.replace(/[「」『』“”"*`#]/g, '').trim()
        );
        utterance.lang = 'zh-CN';
        utterance.rate = 1.04;
        utterance.pitch = 1.1;
        utterance.volume = 1;
        const voice = pickVoice(synth);
        if (voice) utterance.voice = voice;
        utterance.onend = finish;
        utterance.onerror = finish;
        synth.speak(utterance);
        speechTimerRef.current = window.setTimeout(finish, duration + 1200);
      } catch {
        speechTimerRef.current = window.setTimeout(finish, duration);
      }
    };

    void ttsRef.current?.speak(text, {
      onLevel: (level) => {
        if (activeIdRef.current === target) stageRef.current?.setMouthLevel(target, level);
      },
      onEnd: finish,
    }).then((ok) => {
      if (!ok && activeIdRef.current === target) fallbackToBrowser();
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    const warmUp = () => {
      synth.getVoices();
    };
    warmUp();
    synth.addEventListener?.('voiceschanged', warmUp);
    return () => {
      synth.removeEventListener?.('voiceschanged', warmUp);
    };
  }, []);

  useEffect(() => {
    return () => {
      stopSpeaking();
      void asrRef.current?.cancel();
      ttsRef.current?.stop();
      for (const controller of Object.values(abortRef.current)) controller?.abort();
      for (const timer of Object.values(bubbleTimersRef.current)) {
        if (timer) window.clearTimeout(timer);
      }
    };
  }, [stopSpeaking]);

  useEffect(() => {
    const sync = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  const toggleFullscreen = useCallback(() => {
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen();
      } else {
        void document.documentElement.requestFullscreen();
      }
    } catch {
      // Fullscreen may be unavailable in embedded views; ignore.
    }
  }, []);

  const setPendingFor = useCallback((id: string, value: boolean) => {
    const next = new Set(pendingRef.current);
    if (value) next.add(id);
    else next.delete(id);
    pendingRef.current = next;
    setPendingIds(next);
  }, []);

  const showBubble = useCallback((id: string, text: string) => {
    const nonce = Date.now() + Math.random();
    const previousTimer = bubbleTimersRef.current[id];
    if (previousTimer) window.clearTimeout(previousTimer);
    setBubbles((prev) => ({ ...prev, [id]: { text, nonce } }));
    bubbleTimersRef.current[id] = window.setTimeout(() => {
      setBubbles((prev) => (prev[id]?.nonce === nonce ? { ...prev, [id]: undefined } : prev));
      delete bubbleTimersRef.current[id];
    }, BUBBLE_LIFETIME_MS);
  }, []);

  const hideBubble = useCallback((id: string) => {
    const timer = bubbleTimersRef.current[id];
    if (timer) window.clearTimeout(timer);
    delete bubbleTimersRef.current[id];
    setBubbles((prev) => (prev[id] ? { ...prev, [id]: undefined } : prev));
  }, []);

  const handleSelect = useCallback((id: string) => {
    setActiveId(id);
  }, []);

  const handleSend = useCallback(
    async (rawText: string) => {
      const target = activeIdRef.current;
      const text = rawText.trim();
      if (!target || !text || pendingRef.current.has(target)) return;
      const info = characters.find((item) => item.id === target);
      if (!info) return;

      const epoch = epochsRef.current[target] ?? 0;
      stopSpeaking();
      stageRef.current?.silenceAll();
      hideBubble(target);

      const previous = threadsRef.current[target] ?? [];
      const history: ChatTurn[] = previous
        .slice(1) // the first item is the local greeting
        .slice(-10)
        .map((message) => ({
          role: message.role === 'user' ? 'user' : 'assistant',
          content: message.text,
        }));

      setThreads((prev) => ({
        ...prev,
        [target]: [
          ...(prev[target] ?? []),
          { id: nextMessageId(), role: 'user', text },
        ],
      }));

      const controller = new AbortController();
      abortRef.current[target]?.abort();
      abortRef.current[target] = controller;
      setPendingFor(target, true);

      try {
        let reply: { text: string; mood: OfflineReply['mood'] } | null = await requestReply({
          characterId: target,
          text,
          history,
          memory: extractMemory(text),
          signal: controller.signal,
        });
        if ((epochsRef.current[target] ?? 0) !== epoch) return;
        if (!reply) {
          await wait(380);
          if ((epochsRef.current[target] ?? 0) !== epoch) return;
          const local = offlineReply(target, text);
          reply = { text: local.text, mood: local.mood };
        }

        const finalReply = reply;
        setThreads((prev) => ({
          ...prev,
          [target]: [
            ...(prev[target] ?? []),
            {
              id: nextMessageId(),
              role: 'character',
              text: finalReply.text,
              mood: finalReply.mood,
            },
          ],
        }));

        const duration = estimateSpeechMs(finalReply.text);
        stageRef.current?.talk(target, finalReply.mood, duration);
        showBubble(target, finalReply.text);
        if (activeIdRef.current === target) {
          speakText(finalReply.text, target);
        }
      } finally {
        if ((epochsRef.current[target] ?? 0) === epoch) {
          setPendingFor(target, false);
          if (abortRef.current[target] === controller) delete abortRef.current[target];
        }
      }
    },
    [characters, hideBubble, setPendingFor, showBubble, speakText, stopSpeaking]
  );

  const handleReset = useCallback(() => {
    const id = activeIdRef.current;
    if (!id) return;
    const info = characters.find((item) => item.id === id);
    if (!info) return;
    epochsRef.current[id] = (epochsRef.current[id] ?? 0) + 1;
    abortRef.current[id]?.abort();
    delete abortRef.current[id];
    setPendingFor(id, false);
    stopSpeaking();
    stageRef.current?.silenceAll();
    hideBubble(id);
    setThreads((prev) => ({ ...prev, [id]: [makeGreeting(info)] }));
    setHistoryOpen(false);
  }, [characters, hideBubble, makeGreeting, setPendingFor, stopSpeaking]);

  const toggleVoice = useCallback(() => {
    setVoiceOn((previous) => {
      const next = !previous;
      try {
        window.localStorage.setItem(VOICE_STORAGE_KEY, next ? 'on' : 'off');
      } catch {
        // Ignore private-mode storage errors.
      }
      if (!next) stopSpeaking();
      return next;
    });
  }, [stopSpeaking]);

  const handleToggleMic = useCallback(async () => {
    const asr = asrRef.current;
    if (!asr) return;
    if (listening) {
      setListening(false);
      const text = await asr.stop();
      setAsrDraft('');
      setMicLevel(0);
      if (text.trim()) void handleSend(text.trim());
      return;
    }

    const target = activeIdRef.current;
    // Barge-in: interrupt any reply or speech currently in flight.
    stopSpeaking();
    if (target) {
      abortRef.current[target]?.abort();
      setPendingFor(target, false);
    }
    setMicError(null);
    setAsrDraft('');
    setListening(true);
    try {
      await asr.start({
        onPartial: (text) => setAsrDraft(text),
        onFinal: (text) => setAsrDraft(text),
        onLevel: (level) => setMicLevel(level),
        onError: (message) => {
          setMicError(message);
          setListening(false);
          setMicLevel(0);
        },
      });
    } catch (err) {
      setListening(false);
      setMicLevel(0);
      setMicError(err instanceof Error ? err.message : '无法开启麦克风');
    }
  }, [handleSend, listening, setPendingFor, stopSpeaking]);

  const toggleHistory = useCallback(() => setHistoryOpen((v) => !v), []);
  const toggleFraming = useCallback(
    () => setFraming((v) => (v === 'portrait' ? 'close' : 'portrait')),
    []
  );

  if (!characters.length) {
    return (
      <div className="showcase-empty">
        <p>没有找到可展示的角色。</p>
      </div>
    );
  }

  const active = characters.find((item) => item.id === activeId) ?? characters[0];
  const messages = threads[active.id] ?? [];
  const pending = pendingIds.has(active.id);
  const lastCharacterMessage = [...messages].reverse().find((m) => m.role === 'character');
  const mood = pending ? 'focused' : lastCharacterMessage?.mood ?? 'default';

  return (
    <div className="showcase-shell" data-mood={mood} data-speaking={speaking ? 'true' : 'false'}>
      <div className="showcase-bg" aria-hidden="true">
        <span className="bg-aurora bg-aurora-a" />
        <span className="bg-aurora bg-aurora-b" />
        <span className="bg-aurora bg-aurora-c" />
        <span className="bg-grid" />
        <span className="bg-vignette" />
        <span className="bg-noise" />
      </div>
      <Ambient />

      <header className="showcase-top">
        <div className="showcase-brand">
          <span className="showcase-mark" aria-hidden="true">
            <span className="showcase-mark-glyph">惠</span>
          </span>
          <div className="showcase-title">
            <h1>加藤惠</h1>
            <p>
              KATO MEGUMI <i aria-hidden="true">/</i> LIVE2D SHOWCASE
            </p>
          </div>
          <span className="brand-status" aria-hidden="true">
            <i className="brand-status-dot" />
            LINKED
          </span>
        </div>
        <div className="top-actions">
          <button
            type="button"
            className={`pill-button pill-voice${voiceOn ? ' is-on' : ''}`}
            aria-pressed={voiceOn}
            aria-label={voiceOn ? '关闭角色语音' : '开启角色语音'}
            title={voiceOn ? '角色语音已开启（云端音色）' : '角色语音已关闭'}
            onClick={toggleVoice}
          >
            {voiceOn ? <EqualizerIcon /> : <VolumeX size={15} />}
            <span className="btn-label">{voiceOn ? '语音开' : '语音关'}</span>
          </button>
          <button
            type="button"
            className={`pill-button${framing === 'close' ? ' is-toggled' : ''}`}
            aria-pressed={framing === 'close'}
            aria-label={framing === 'close' ? '切换为标准取景' : '切换为特写取景'}
            title={framing === 'close' ? '标准取景' : '拉近特写'}
            onClick={toggleFraming}
          >
            {framing === 'close' ? <ZoomOut size={15} /> : <ZoomIn size={15} />}
            <span className="btn-label">{framing === 'close' ? '标准' : '特写'}</span>
          </button>
          <button
            type="button"
            className={`pill-button${historyOpen ? ' is-toggled' : ''}`}
            aria-pressed={historyOpen}
            aria-label="对话记录"
            title="完整对话记录"
            onClick={toggleHistory}
          >
            <History size={14} />
            <span className="btn-label">记录</span>
          </button>
          <button
            type="button"
            className="pill-button"
            aria-label="重新开始当前对话"
            title="清空当前角色的对话"
            onClick={handleReset}
          >
            <RotateCcw size={14} />
            <span className="btn-label">重新开始</span>
          </button>
          <button
            type="button"
            className="pill-button pill-icon"
            aria-label={isFullscreen ? '退出全屏沉浸' : '全屏沉浸'}
            title={isFullscreen ? '退出全屏' : '全屏沉浸'}
            onClick={toggleFullscreen}
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
      </header>

      <main className="showcase-main">
        <Stage
          ref={stageRef}
          characters={characters}
          activeId={active.id}
          framing={framing}
          onSelect={handleSelect}
          bubbles={bubbles}
        />
        <ChatPanel
          characters={characters}
          activeId={active.id}
          messages={messages}
          pendingIds={pendingIds}
          speaking={speaking}
          historyOpen={historyOpen}
          listening={listening}
          asrDraft={asrDraft}
          micError={micError}
          micLevel={micLevel}
          onSelect={handleSelect}
          onSend={(text) => void handleSend(text)}
          onToggleMic={() => void handleToggleMic()}
          onToggleHistory={toggleHistory}
          onReset={handleReset}
        />
      </main>
      <span className="sr-only" role="status">
        {pending ? `${active.name}正在回应` : ''}
      </span>
    </div>
  );
}
