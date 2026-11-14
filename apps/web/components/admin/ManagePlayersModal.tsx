'use client';

import React, { useState } from 'react';
import {
  X,
  Shield,
  Crown,
  Eye,
  User,
  AlertTriangle,
  ArrowUpCircle,
  ArrowDownCircle,
  Loader2,
  Check,
} from 'lucide-react';
import { PresenceUser } from '@/lib/sse/types';
import { UserRole } from '@/types/database';

interface ManagePlayersModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomCode: string;
  currentUserId?: string;
  presenceUsers: PresenceUser[];
  onRoleUpdated?: (userId: string, newRole: UserRole) => void;
}

export const ManagePlayersModal: React.FC<ManagePlayersModalProps> = ({
  isOpen,
  onClose,
  roomCode,
  currentUserId,
  presenceUsers = [],
  onRoleUpdated,
}) => {
  const [loadingUserId, setLoadingUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleUpdateRole = async (
    targetUser: PresenceUser,
    newRole: 'moderator' | 'player',
  ) => {
    setError(null);
    setFeedback(null);
    setLoadingUserId(targetUser.userId);

    try {
      const res = await fetch(
        `/api/rooms/${roomCode}/users/${targetUser.userId}/role`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: newRole }),
        },
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao atualizar papel do usuário.');
      }

      setFeedback(
        newRole === 'moderator'
          ? `O iniciado ${targetUser.username} foi promovido a Carrasco/Moderador!`
          : `O moderador ${targetUser.username} retornou ao papel de Iniciado.`,
      );

      onRoleUpdated?.(targetUser.userId, newRole);

      setTimeout(() => {
        setFeedback(null);
      }, 4000);
    } catch (err: any) {
      setError(err.message || 'Erro ao comunicar com o servidor.');
    } finally {
      setLoadingUserId(null);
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-void/80 backdrop-blur-sm animate-in fade-in duration-150 overflow-y-auto">
      <div className="card-ritual w-full max-w-lg p-5 space-y-4 shadow-2xl border-surface-border my-6">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-surface-border/60 pb-3">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-ritual-flame" />
            <div>
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
                Conselho da Noite & Moderadores
              </h3>
              <p className="text-[11px] text-gray-400">
                Promova participantes de confiança para auxiliar no julgamento de provas.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-1 min-w-[44px] min-h-[44px] flex items-center justify-center text-gray-400 hover:text-white transition rounded-lg"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Alerts */}
        {error && (
          <div className="p-3 rounded-xl bg-red-950/40 border border-red-800/80 text-xs text-red-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {feedback && (
          <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-800/80 text-xs text-emerald-200 flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        {/* Players List */}
        <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
          {presenceUsers.length === 0 ? (
            <p className="text-xs text-gray-500 py-6 text-center italic">
              Nenhum participante conectado na sala no momento.
            </p>
          ) : (
            presenceUsers.map((user) => {
              const isMe = user.userId === currentUserId;
              const isAdmin = user.role === 'admin';
              const isModerator = user.role === 'moderator';
              const isPlayer = user.role === 'player';
              const isUpdating = loadingUserId === user.userId;

              return (
                <div
                  key={user.userId}
                  className="flex items-center justify-between p-3 rounded-xl border border-surface-border/80 bg-abyss/50 gap-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-surface-elevated border border-surface-border flex items-center justify-center text-xs font-bold text-gray-200 shrink-0">
                      {getInitials(user.username)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-gray-100 truncate flex items-center gap-1.5">
                        <span className="truncate">{user.username}</span>
                        {isMe && (
                          <span className="text-[10px] text-ritual-flame">
                            (você)
                          </span>
                        )}
                      </p>
                      <p className="text-[10px] text-gray-400 flex items-center gap-1 mt-0.5">
                        {isAdmin ? (
                          <span className="text-ritual-flame flex items-center gap-1 font-semibold">
                            <Crown className="w-3 h-3" /> Mestre (Anfitrião)
                          </span>
                        ) : isModerator ? (
                          <span className="text-amber-400 flex items-center gap-1 font-semibold">
                            <Eye className="w-3 h-3" /> Carrasco (Moderador)
                          </span>
                        ) : (
                          <span className="text-gray-400 flex items-center gap-1">
                            <User className="w-3 h-3" /> Iniciado (Jogador)
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Promotion / Demotion Actions */}
                  <div className="shrink-0 flex items-center gap-1.5">
                    {isAdmin ? (
                      <span className="text-[10px] text-ritual-flame/70 px-2 py-1 rounded bg-ritual-crimson/10 border border-ritual-crimson/20 font-semibold">
                        Soberano
                      </span>
                    ) : (
                      <>
                        {isPlayer && (
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => handleUpdateRole(user, 'moderator')}
                            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 text-xs font-semibold transition disabled:opacity-50"
                            title="Promover a Carrasco (Moderador com permissão de julgar provas)"
                          >
                            {isUpdating ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ArrowUpCircle className="w-3.5 h-3.5" />
                            )}
                            <span>Promover</span>
                          </button>
                        )}

                        {isModerator && (
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => handleUpdateRole(user, 'player')}
                            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-lg border border-surface-border bg-surface text-gray-300 hover:text-white hover:bg-surface-elevated text-xs font-semibold transition disabled:opacity-50"
                            title="Retornar a Iniciado (Jogador comum)"
                          >
                            {isUpdating ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ArrowDownCircle className="w-3.5 h-3.5" />
                            )}
                            <span>Rebaixar</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer info */}
        <div className="pt-2 border-t border-surface-border/50 flex items-center justify-between text-xs text-gray-400">
          <span className="text-[11px]">
            Moderadores podem aprovar e rejeitar provas no mural.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-surface border border-surface-border text-gray-200 hover:text-white transition text-xs font-semibold flex items-center justify-center"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
};
