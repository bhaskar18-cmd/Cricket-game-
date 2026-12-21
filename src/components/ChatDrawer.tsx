import React, { useEffect, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';
import {
  ActiveGame,
  BINGO_QUICK_REACTIONS,
  BRICKS_QUICK_REACTIONS,
  ChatMessage,
  CRICKET_QUICK_REACTIONS,
  DOTS_QUICK_REACTIONS,
  LUDO_QUICK_REACTIONS,
  PlayerSide,
  SNIPER3D_QUICK_REACTIONS,
  SOCCER_QUICK_REACTIONS,
} from '../types/game';
import { LUDO_COLOR_META } from '../utils/ludoEngine';

interface ChatDrawerProps {
  open: boolean;
  onClose: () => void;
  messages: ChatMessage[];
  localSide: PlayerSide;
  localPlayerId?: string;
  activeGame: ActiveGame;
  onSendMessage: (text: string, isReaction?: boolean) => void;
}

export const ChatDrawer: React.FC<ChatDrawerProps> = ({
  open,
  onClose,
  messages,
  localSide,
  localPlayerId,
  activeGame,
  onSendMessage,
}) => {
  const [draft, setDraft] = useState('');
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const quickChips =
    activeGame === 'soccer'
      ? SOCCER_QUICK_REACTIONS
      : activeGame === 'dots'
        ? DOTS_QUICK_REACTIONS
        : activeGame === 'bricks'
          ? BRICKS_QUICK_REACTIONS
          : activeGame === 'ludo'
            ? LUDO_QUICK_REACTIONS
            : activeGame === 'sniper3d'
              ? SNIPER3D_QUICK_REACTIONS
              : activeGame === 'bingo'
                ? BINGO_QUICK_REACTIONS
                : CRICKET_QUICK_REACTIONS;

  useEffect(() => {
    if (open) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages.length]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    onSendMessage(text, false);
    setDraft('');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Live Match Chat"
    >
      <div className="w-full sm:max-w-md h-[78dvh] sm:h-[540px] rounded-t-3xl sm:rounded-2xl bg-slate-900 border border-white/15 flex flex-col overflow-hidden shadow-2xl pb-[env(safe-area-inset-bottom)]">
        {/* Header */}
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between shrink-0">
          <div>
            <h3 className="font-display text-base font-bold text-white">Live Match Chat</h3>
            <p className="text-xs text-slate-400">Encrypted peer-to-peer messages</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chat"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-2.5">
          {messages.length === 0 ? (
            <div className="my-auto text-center text-xs text-slate-400 py-8">
              No messages yet. Send a quick reaction or say hello!
            </div>
          ) : (
            messages.map((msg) => {
              const isMine =
                msg.senderId && localPlayerId
                  ? msg.senderId === localPlayerId
                  : msg.senderSide === localSide;
              const time = new Date(msg.timestamp).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });
              const colorMeta = msg.senderColor
                ? LUDO_COLOR_META[msg.senderColor]
                : null;
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-0.5 px-1">
                    {colorMeta && (
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: colorMeta.hex }}
                      />
                    )}
                    <span className="font-medium text-slate-300">
                      {isMine ? 'You' : msg.senderName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{time}</span>
                  </div>
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-sm break-words ${
                      isMine
                        ? 'bg-cyan-500/20 border border-cyan-400/35 text-cyan-50 rounded-tr-sm'
                        : 'bg-slate-800/90 border border-white/10 text-slate-100 rounded-tl-sm'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              );
            })
          )}
          <div ref={listEndRef} />
        </div>

        {/* Quick Reactions */}
        <div className="px-3 py-2 border-t border-white/8 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {quickChips.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => onSendMessage(chip, true)}
              className="min-h-[36px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0 active:scale-95 transition-transform cursor-pointer"
            >
              {chip}
            </button>
          ))}
        </div>

        {/* Input */}
        <form
          onSubmit={handleSubmit}
          className="p-3 border-t border-white/10 flex items-center gap-2 shrink-0 bg-slate-950/60"
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Type a message..."
            maxLength={140}
            className="h-11 flex-1 px-3.5 rounded-xl bg-slate-900 border border-white/15 focus:border-cyan-400 text-sm text-white placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            aria-label="Send message"
            className="min-h-[44px] min-w-[44px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 font-semibold flex items-center justify-center cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
