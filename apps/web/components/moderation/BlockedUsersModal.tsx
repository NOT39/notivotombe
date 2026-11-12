'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { BlockedUserRecord } from '@/types/database';
import {
  X,
  Unlock,
  AlertTriangle,
  User,
  ShieldAlert,
  Loader2,
  CheckCircle2,
  Layers,
  Sparkles,
} from 'lucide-react';

interface BlockedUsersModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomCode: string;
  onUserUnlocked?: () => void;
}

export function BlockedUsersModal({
  isOpen,
  onClose,
  roomCode,
  onUserUnlocked,
}: BlockedUsersModalProps) {
  const [blockedUsers, setBlockedUsers] = useState<BlockedUserRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [unlockingKey, setUnlockingKey] = useState<string | null>(null);

  const fetchBlockedUsers = useCallback(async () => {
    if (!roomCode) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/rooms/${roomCode}/rejections`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Erro ao carregar participantes bloqueados.');
      }
      const data = await res.json();
      setBlockedUsers(data.rejections || []);
    } catch (err: any) {
      setErrorMessage(err.message || 'Falha ao buscar bloqueios da câmara.');
    } finally {
      setIsLoading(false);
    }
  }, [roomCode]);

  useEffect(() => {
    if (isOpen) {
      fetchBlockedUsers();
      setSuccessMessage(null);
      setErrorMessage(null);
    }
  }, [isOpen, fetchBlockedUsers]);

  const handleUnlockUser = async (challengeId: string, userId: string, username: string) => {
    const key = `${challengeId}_${userId}`;
    setUnlockingKey(key);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await fetch(
        `/api/rooms/${roomCode}/challenges/${challengeId}/unlock-user`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId }),
        },
      );

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível liberar o participante.');
      }

      setSuccessMessage(`Participante ${username} liberado com sucesso para este desafio!`);
      setBlockedUsers((prev) =>
        prev.filter((item) => !(item.challenge_id === challengeId && item.user_id === userId)),
      );

      if (onUserUnlocked) {
        onUserUnlocked();
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Erro ao processar liberação.');
    } finally {
      setUnlockingKey(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-void/85 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div className="card-ritual w-full max-w-lg p-5 sm:p-6 rounded-2xl border border-surface-border bg-abyss shadow-2xl space-y-4 max-h-[90vh] flex flex-col">
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-3 border-b border-surface-border/50 pb-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-rose-950/60 border border-rose-800/80 flex items-center justify-center text-rose-400">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white tracking-wide">
                  Clemência do Administrador (D-03)
                </h3>
                <span className="text-[10px] text-ritual-gold bg-ritual-gold/10 px-2 py-0.5 rounded font-semibold border border-ritual-gold/30">
                  Exclusivo Mestre
                </span>
              </div>
              <p className="text-xs text-gray-400">
                Participantes reprovados e bloqueados por desafio nesta câmara
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 -mr-1 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-gray-400 hover:text-white hover:bg-surface-elevated transition"
            aria-label="Fechar modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mensagens de Feedback */}
        {errorMessage && (
          <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-xs text-red-200 flex items-start gap-2 shrink-0">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span className="leading-snug">{errorMessage}</span>
          </div>
        )}

        {successMessage && (
          <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-800 text-xs text-emerald-200 flex items-start gap-2 shrink-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span className="leading-snug font-semibold">{successMessage}</span>
          </div>
        )}

        {/* Lista de Bloqueios */}
        <div className="space-y-3 overflow-y-auto pr-1 flex-1">
          {isLoading && blockedUsers.length === 0 ? (
            <div className="p-8 text-center text-gray-400 text-xs flex flex-col items-center gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-ritual-flame" />
              <span>Verificando registros de reprovação...</span>
            </div>
          ) : blockedUsers.length === 0 ? (
            <div className="p-8 rounded-2xl border border-dashed border-surface-border text-center space-y-2 bg-void/30">
              <Sparkles className="w-8 h-8 mx-auto text-gray-600" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-300">
                Nenhum Iniciado Bloqueado
              </h4>
              <p className="text-xs text-gray-500 max-w-xs mx-auto leading-relaxed">
                Não há registros de reprovações ativas bloqueando participantes nesta câmara ritual.
              </p>
            </div>
          ) : (
            blockedUsers.map((item) => {
              const key = `${item.challenge_id}_${item.user_id}`;
              const isUnlocking = unlockingKey === key;

              return (
                <div
                  key={key}
                  className="p-3.5 rounded-xl border border-surface-border bg-surface-elevated/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-white bg-void/60 px-2 py-0.5 rounded border border-surface-border">
                        <User className="w-3 h-3 text-ritual-flame" />
                        {item.username}
                      </span>
                      {item.section_title && (
                        <span className="text-[10px] text-gray-400 bg-abyss px-1.5 py-0.5 rounded">
                          {item.section_title}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-300 font-medium">
                      Desafio: {item.challenge_title}
                    </p>
                    <span className="text-[10px] text-gray-500 block">
                      Reprovado em: {new Date(item.rejected_at).toLocaleString()}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      handleUnlockUser(item.challenge_id, item.user_id, item.username)
                    }
                    disabled={isUnlocking}
                    className="min-h-[44px] py-2 px-3.5 rounded-xl bg-ritual-flame hover:bg-ritual-crimson text-white text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 shrink-0 self-stretch sm:self-auto"
                  >
                    {isUnlocking ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Unlock className="w-3.5 h-3.5" />
                    )}
                    <span>Conceder Clemência (Liberar)</span>
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Rodapé */}
        <div className="flex items-center justify-between pt-3 border-t border-surface-border/50 text-[11px] text-gray-400 shrink-0">
          <span>Regra D-03: Somente o Mestre da Câmara pode conceder clemência.</span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-surface-elevated hover:bg-surface-border text-xs font-semibold text-white transition flex items-center justify-center"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
