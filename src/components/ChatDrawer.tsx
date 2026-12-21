import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquare, Send, X } from 'lucide-react';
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

const UNIVERSAL_REACTIONS = ['GG', 'Nice!', 'Oops', '🔥', '😂'];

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

  const quickChips = useMemo(() => {
    const gameChips =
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
    const seen = new Set<string>();
    const combined: string[] = [];
    for (const chip of [...UNIVERSAL_REACTIONS, ...gameChips]) {
      const key = chip.toLowerCase().trim();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(chip);
      }
    }
    return combined;
  }, [activeGame]);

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
      className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Live Room Chat"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md h-[76dvh] sm:h-[540px] rounded-t-3xl sm:rounded-3xl bg-[#0d1322]/90 backdrop-blur-2xl border border-white/15 flex flex-col overflow-hidden shadow-[0_24px_80px_-16px_rgba(34,211,238,0.28)] pb-[env(safe-area-inset-bottom)]"
      >
        {/* Drag handle hint on mobile */}
        <div className="sm:hidden flex justify-center pt-2 pb-0.5 shrink-0" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between shrink-0 bg-white/[0.03]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center shrink-0">
              <MessageSquare className="w-4 h-4 text-cyan-300" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-extrabold text-white truncate">
                Live Room Chat
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                Synced across rematches · P2P room
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chat"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 flex flex-col gap-2.5">
          {messages.length === 0 ? (
            <div className="my-auto text-center text-xs text-slate-400 py-8">
              No messages yet. Tap a reaction below or say hello!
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
                    <span className="font-semibold text-slate-300">
                      {isMine ? 'You' : msg.senderName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-[10px]">{time}</span>
                  </div>
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-sm break-words backdrop-blur-md ${
                      isMine
                        ? 'bg-gradient-to-br from-cyan-500/25 to-purple-500/20 border border-cyan-400/40 text-cyan-50 rounded-tr-sm'
                        : 'bg-white/8 border border-white/12 text-slate-100 rounded-tl-sm'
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

        {/* Quick-Tap Reaction Pills */}
        <div
          className="px-3 py-2 border-t border-white/10 flex items-center gap-1.5 overflow-x-auto shrink-0 bg-white/[0.02]"
          style={{ scrollbarWidth: 'none' }}
        >
          {quickChips.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => onSendMessage(chip, true)}
              className="min-h-[34px] px-3 rounded-full bg-white/8 hover:bg-cyan-500/20 border border-white/12 hover:border-cyan-400/45 text-xs font-semibold text-slate-100 whitespace-nowrap shrink-0 active:scale-95 transition-all cursor-pointer"
            >
              {chip}
            </button>
          ))}
        </div>

        {/* Message Input */}
        <form
          onSubmit={handleSubmit}
          className="p-3 border-t border-white/10 flex items-center gap-2 shrink-0 bg-black/30"
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Type a message..."
            maxLength={140}
            className="h-11 flex-1 px-3.5 rounded-xl bg-white/8 border border-white/15 focus:border-cyan-400 text-sm text-white placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            aria-label="Send message"
            className="min-h-[44px] min-w-[44px] px-4 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:brightness-110 disabled:opacity-40 text-slate-950 font-bold flex items-center justify-center cursor-pointer transition-all"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
