'use client';

import React, { useState } from 'react';
import { PresenceUser } from '@/lib/sse/types';
import { Crown, Eye, User, Users, ChevronDown, ChevronUp } from 'lucide-react';

interface PresenceListProps {
  users: PresenceUser[];
  currentUserId?: string;
  className?: string;
  collapsible?: boolean;
}

export const PresenceList: React.FC<PresenceListProps> = ({
  users = [],
  currentUserId,
  className = '',
  collapsible = false,
}) => {
  const [isOpen, setIsOpen] = useState(true);

  const getRoleBadge = (role: PresenceUser['role']) => {
    switch (role) {
      case 'admin':
        return {
          label: 'Mestre',
          icon: <Crown className="w-3 h-3 text-intention-arterial" />,
          classes:
            'border-intention-crimson bg-intention-deep/60 text-bone-aged',
        };
      case 'moderator':
        return {
          label: 'Carrasco',
          icon: <Eye className="w-3 h-3 text-intention-flesh" />,
          classes: 'border-intention-blood/60 bg-charcoal text-bone-aged',
        };
      case 'player':
      default:
        return {
          label: 'Iniciado',
          icon: <User className="w-3 h-3 text-bone-muted/60" />,
          classes: 'border-intention-deep/40 bg-void text-bone-muted',
        };
    }
  };

  const getInitials = (name: string) => {
    if (!name) return '?';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const sortedUsers = [...users].sort((a, b) => {
    const roleWeight = { admin: 1, moderator: 2, player: 3 };
    const diff = (roleWeight[a.role] || 3) - (roleWeight[b.role] || 3);
    if (diff !== 0) return diff;
    return a.username.localeCompare(b.username);
  });

  return (
    <div className={`card-ritual p-4 space-y-3 ${className}`}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-ritual-flame" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-gray-200">
            Presença na Câmara
          </h3>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-surface-elevated text-gray-300 border border-surface-border">
            {users.length} {users.length === 1 ? 'online' : 'online'}
          </span>
        </div>

        {collapsible && (
          <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            className="p-2 -mr-1 min-w-[44px] min-h-[44px] flex items-center justify-center text-gray-400 hover:text-white transition rounded-lg"
            aria-label={isOpen ? 'Ocultar presença' : 'Exibir presença'}
          >
            {isOpen ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {/* List */}
      {isOpen && (
        <div className="space-y-2 pt-1 max-h-64 overflow-y-auto pr-1">
          {sortedUsers.length === 0 ? (
            <p className="text-xs text-gray-500 py-3 text-center italic">
              Aguardando iniciados conectarem ao ritual...
            </p>
          ) : (
            sortedUsers.map((user) => {
              const badge = getRoleBadge(user.role);
              const isMe = user.userId === currentUserId;

              return (
                <div
                  key={user.userId}
                  className={`flex items-center justify-between p-2 rounded-xl border transition-all ${
                    isMe
                      ? 'border-ritual-crimson/40 bg-ritual-crimson/5'
                      : 'border-surface-border/60 bg-abyss/40 hover:border-surface-border'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {/* Avatar with Status indicator */}
                    <div className="relative shrink-0">
                      <div className="w-8 h-8 rounded-full bg-surface-elevated border border-surface-border flex items-center justify-center text-xs font-bold text-gray-200">
                        {getInitials(user.username)}
                      </div>
                      <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-void" />
                    </div>

                    {/* Name */}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-gray-100 truncate flex items-center gap-1.5">
                        <span className="truncate">{user.username}</span>
                        {isMe && (
                          <span className="text-[10px] text-ritual-flame font-normal">
                            (você)
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Role Badge */}
                  <div
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold shrink-0 uppercase tracking-wider ${badge.classes}`}
                  >
                    {badge.icon}
                    <span>{badge.label}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
