import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Send } from 'lucide-react';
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
  onSelect: (id: string) => void;
  onSend: (text: string) => void;
}

const OUTFIT_EN: Record<string, string> = {
  校服: 'UNIFORM',
  便装: 'CASUAL',
};

export const ChatPanel: React.FC<ChatPanelProps> = ({
  characters,
  activeId,
  messages,
  pendingIds,
  onSelect,
  onSend,
}) => {
  const [input, setInput] = useState('');
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const active = useMemo(
    () => characters.find((item) => item.id === activeId) ?? characters[0],
    [characters, activeId]
  );
  const pending = Boolean(active && pendingIds.has(active.id));
  const showQuick = messages.length <= 1 && !pending;
  const activeOutfitEn = active ? OUTFIT_EN[active.outfit] ?? 'MODEL' : 'MODEL';

  useEffect(() => {
    setInput('');
  }, [activeId]);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages, pending]);

  const submit = (raw: string) => {
    const text = raw.trim();
    if (!text || pending || !active) return;
    setInput('');
    onSend(text);
  };

  return (
    <section className="chat-card" aria-label="聊天面板">
      <header className="chat-head">
        <div className="chat-meta">
          <span className="chat-live">
            <i className="chat-live-dot" aria-hidden="true" />
            <span>LIVE SESSION</span>
            <span className="chat-live-code">// {activeOutfitEn}</span>
          </span>
          <span className={`chat-state${pending ? ' is-busy' : ''}`}>
            {pending ? '正在回应' : '在线'}
          </span>
        </div>
        <h2 className="sr-only">和{active?.name ?? '角色'}聊天</h2>
        <div className="chat-tabs" role="tablist" aria-label="选择聊天角色">
          {characters.map((info) => {
            const selected = info.id === activeId;
            const waiting = pendingIds.has(info.id);
            return (
              <button
                key={info.id}
                type="button"
                role="tab"
                aria-selected={selected}
                className={`chat-tab${selected ? ' is-active' : ''}`}
                title={`和${info.name}（${info.outfit}）聊天`}
                onClick={() => onSelect(info.id)}
              >
                <span className="chat-tab-avatar">
                  <img src={info.avatar} alt="" draggable={false} />
                </span>
                <span className="chat-tab-label">
                  <span className="chat-tab-name">{info.name}</span>
                  <span className="chat-tab-outfit">{info.outfit}</span>
                </span>
                {waiting && <span className="chat-tab-dot" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </header>

      <div className="chat-body" ref={bodyRef}>
        <div className="chat-session" aria-hidden="true">
          <span>SESSION START</span>
        </div>
        {messages.map((message) =>
          message.role === 'user' ? (
            <div key={message.id} className="msg-row is-user">
              <div className="msg-bubble">{message.text}</div>
            </div>
          ) : (
            <div key={message.id} className="msg-row is-character">
              {active && (
                <span className="msg-avatar-wrap">
                  <img
                    className="msg-avatar"
                    src={active.avatar}
                    alt=""
                    draggable={false}
                  />
                </span>
              )}
              <div className="msg-bubble">{message.text}</div>
            </div>
          )
        )}

        {pending && active && (
          <div className="msg-row is-character">
            <span className="msg-avatar-wrap">
              <img className="msg-avatar" src={active.avatar} alt="" draggable={false} />
            </span>
            <div className="msg-bubble msg-typing" aria-label={`${active.name}正在输入`}>
              <span />
              <span />
              <span />
              <span />
            </div>
          </div>
        )}
      </div>

      {showQuick && (
        <div className="chat-quick" aria-label="试试这样聊">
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

      <div className="chat-compose">
        <form
          className="compose-row"
          onSubmit={(event) => {
            event.preventDefault();
            submit(input);
          }}
        >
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
        <p className="compose-note">AI 扮演角色 · 对话仅供展示</p>
      </div>
    </section>
  );
};
