import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, History, Mic, RotateCcw, Send, Square, X } from 'lucide-react';
import type { ShowcaseCharacterInfo } from './catalog';
import { QUICK_PROMPTS, type Mood } from './persona';

export interface ChatMessage {
  readonly id: number;
  readonly role: 'user' | 'character';
  readonly text: string;
  readonly mood?: Mood;
}

interface ChatPanelProps {
  characters: readonly ShowcaseCharacterInfo[];
  activeId: string;
  messages: readonly ChatMessage[];
  pendingIds: ReadonlySet<string>;
  speaking: boolean;
  historyOpen: boolean;
  listening: boolean;
  asrDraft: string;
  micError: string | null;
  micLevel: number;
  onSelect: (id: string) => void;
  onSend: (text: string) => void;
  onToggleMic: () => void;
  onToggleHistory: () => void;
  onReset: () => void;
}

export const ChatPanel: React.FC<ChatPanelProps> = ({
  characters,
  activeId,
  messages,
  pendingIds,
  speaking,
  historyOpen,
  listening,
  asrDraft,
  micError,
  micLevel,
  onSelect,
  onSend,
  onToggleMic,
  onToggleHistory,
  onReset,
}) => {
  const [input, setInput] = useState('');
  const historyBodyRef = useRef<HTMLDivElement | null>(null);
  const active = useMemo(
    () => characters.find((item) => item.id === activeId) ?? characters[0],
    [characters, activeId]
  );
  const pending = Boolean(active && pendingIds.has(active.id));
  const showQuick = messages.length <= 1 && !pending;
  const recent = messages.slice(-3);

  useEffect(() => {
    setInput('');
  }, [activeId]);

  useEffect(() => {
    const el = historyBodyRef.current;
    if (!el || !historyOpen) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages, pending, historyOpen]);

  useEffect(() => {
    if (!historyOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onToggleHistory();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [historyOpen, onToggleHistory]);

  const submit = (raw: string) => {
    const text = raw.trim();
    if (!text || pending || !active) return;
    setInput('');
    onSend(text);
  };

  const statusText = micError
    ? micError
    : listening
      ? asrDraft
        ? `正在听：${asrDraft}`
        : '正在听你说…点一下结束'
      : pending
        ? '她正在思考…'
        : speaking
          ? '她正在对你说话'
          : messages.length > 1
            ? '她在听你说话'
            : '说点什么，或点麦克风直接聊';

  return (
    <>
      <div className="memory-stream" aria-label="最近的对话">
        {recent.map((message, index) => (
          <div
            key={message.id}
            className={`memory-item${message.role === 'user' ? ' is-user' : ' is-character'}`}
            style={{ '--age': index } as React.CSSProperties}
          >
            {message.role === 'character' && active && (
              <span className="memory-avatar">
                <img src={active.avatar} alt="" draggable={false} />
              </span>
            )}
            <span className="memory-text">{message.text}</span>
          </div>
        ))}
      </div>

      <div className="chat-dock">
        {showQuick && (
          <div className="quick-prompts" aria-label="试试这样聊">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="quick-chip"
                disabled={pending}
                onClick={() => submit(prompt)}
              >
                <ArrowUpRight size={12} strokeWidth={2} aria-hidden="true" />
                {prompt}
              </button>
            ))}
          </div>
        )}

        <div
          className={`compose-dock${pending ? ' is-thinking' : ''}${speaking ? ' is-speaking' : ''}${listening ? ' is-listening' : ''}`}
          style={{ '--mic-level': micLevel } as React.CSSProperties}
        >
          <div className="dock-status" aria-live="polite">
            <i className="dock-status-dot" aria-hidden="true" />
            <span>{statusText}</span>
            <button
              type="button"
              className="dock-history-button"
              aria-label="展开完整对话记录"
              title="完整对话记录"
              onClick={onToggleHistory}
            >
              <History size={13} />
              <span>记录 · {Math.max(0, messages.length - 1)}</span>
            </button>
          </div>

          <form
            className="compose-row"
            onSubmit={(event) => {
              event.preventDefault();
              submit(input);
            }}
          >
            <button
              type="button"
              className={`mic-button${listening ? ' is-active' : ''}`}
              aria-label={listening ? '结束语音输入' : '开始语音对话'}
              title={listening ? '点一下结束并发送' : '点一下用语音和她说话'}
              onClick={onToggleMic}
              style={{ '--mic-level': micLevel } as React.CSSProperties}
            >
              {listening ? <Square size={13} fill="currentColor" /> : <Mic size={16} strokeWidth={2} />}
            </button>
            <input
              className="compose-input"
              type="text"
              value={input}
              maxLength={400}
              autoComplete="off"
              enterKeyHint="send"
              placeholder={active ? `和${active.name}说点什么…` : '说点什么…'}
              aria-label={active ? `给${active.name}发消息` : '发消息'}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  submit(input);
                }
              }}
            />
            <button
              type="submit"
              className="send-button"
              aria-label="发送"
              title="发送"
              disabled={pending || !input.trim()}
            >
              <Send size={16} strokeWidth={2.2} />
            </button>
          </form>
        </div>
      </div>

      <aside
        className={`history-drawer${historyOpen ? ' is-open' : ''}`}
        aria-label="完整对话记录"
        aria-hidden={!historyOpen}
      >
        <header className="drawer-head">
          <div>
            <span className="drawer-kicker">CONVERSATION LOG</span>
            <h2>{active?.name ?? '加藤惠'} · {active?.outfit ?? '校服'}</h2>
          </div>
          <button
            type="button"
            className="drawer-close"
            aria-label="收起对话记录"
            onClick={onToggleHistory}
          >
            <X size={16} />
          </button>
        </header>
        <div className="drawer-body" ref={historyBodyRef}>
          <div className="drawer-session">SESSION START</div>
          {messages.map((message) => (
            <div key={message.id} className={`drawer-msg is-${message.role}`}>
              <div className="drawer-msg-bubble">{message.text}</div>
            </div>
          ))}
          {pending && (
            <div className="drawer-msg is-character">
              <div className="drawer-msg-bubble drawer-typing" aria-label="正在输入">
                <span />
                <span />
                <span />
              </div>
            </div>
          )}
        </div>
        <footer className="drawer-foot">
          <button type="button" className="drawer-reset" onClick={onReset}>
            <RotateCcw size={13} />
            重新开始当前对话
          </button>
        </footer>
      </aside>
    </>
  );
};
