'use client';

import React, { useState } from 'react';
import { ChallengeWithDetails, UserRole } from '@/types/database';
import {
  Gift,
  Lock,
  Unlock,
  CheckCircle2,
  AlertTriangle,
  User,
  Users,
  Flame,
  Loader2,
  XCircle,
  Clock,
  Sparkles,
} from 'lucide-react';

interface ChallengeCardProps {
  challenge: ChallengeWithDetails;
  roomCode: string;
  currentUserId?: string;
  currentUserRole?: UserRole;
  userHasPendingSubmission?: boolean;
  userPendingChallengeId?: string | null;
  userActiveLockedChallengeId?: string | null;
  onReserveSuccess?: (challengeId: string) => void;
  onCancelReserveSuccess?: (challengeId: string) => void;
  onSubmitProofClick?: (challenge: ChallengeWithDetails) => void;
}

export function ChallengeCard({
  challenge,
  roomCode,
  currentUserId,
  currentUserRole,
  userHasPendingSubmission = false,
  userPendingChallengeId = null,
  userActiveLockedChallengeId = null,
  onReserveSuccess,
  onCancelReserveSuccess,
  onSubmitProofClick,
}: ChallengeCardProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const isIndividual = challenge.type === 'individual';
  const isCompleted = challenge.status === 'completed';
  const isRejectedForMe = Boolean(challenge.is_rejected);

  // Submissão pendente de julgamento para este desafio
  const isPendingReviewForMe =
    userPendingChallengeId === challenge.id ||
    (userHasPendingSubmission &&
      challenge.status === 'locked' &&
      challenge.locked_by_user_id === currentUserId);

  // Trava atômica (D-02)
  const isLocked = challenge.status === 'locked';
  const isLockedByMe =
    isLocked &&
    ((currentUserId && challenge.locked_by_user_id === currentUserId) ||
      userActiveLockedChallengeId === challenge.id);

  const isLockedByOther =
    isLocked && challenge.locked_by_user_id && challenge.locked_by_user_id !== currentUserId;

  // RF-18: Jogador só pode ter 1 reserva ativa ou submissão pendente
  const hasOtherReservation =
    Boolean(userActiveLockedChallengeId) &&
    userActiveLockedChallengeId !== challenge.id;

  const isBlockedByConcurrency =
    !isLockedByMe &&
    !isCompleted &&
    (hasOtherReservation || userHasPendingSubmission);

  const handleReserve = async () => {
    setIsLoading(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await fetch(
        `/api/rooms/${roomCode}/challenges/${challenge.id}/reserve`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
        },
      );

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível reservar o desafio.');
      }

      setSuccessMessage(data.message || 'Desafio reservado com sucesso!');
      if (onReserveSuccess) {
        onReserveSuccess(challenge.id);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Erro ao processar reserva.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancelReserve = async () => {
    setIsLoading(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await fetch(
        `/api/rooms/${roomCode}/challenges/${challenge.id}/reserve`,
        {
          method: 'DELETE',
        },
      );

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível liberar a reserva.');
      }

      setSuccessMessage('Reserva cancelada com sucesso.');
      if (onCancelReserveSuccess) {
        onCancelReserveSuccess(challenge.id);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Erro ao cancelar reserva.');
    } finally {
      setIsLoading(false);
    }
  };

  // Determina o status visual e texto da badge
  const renderStatusBadge = () => {
    if (isCompleted) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-950/80 text-emerald-400 border border-emerald-800/80">
          <CheckCircle2 className="w-3 h-3" />
          Concluído
        </span>
      );
    }

    if (isRejectedForMe) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-950/80 text-rose-300 border border-rose-800/80">
          <AlertTriangle className="w-3 h-3" />
          Bloqueado para Você (D-03)
        </span>
      );
    }

    if (isPendingReviewForMe) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-950/90 text-amber-300 border border-amber-500/80 animate-pulse">
          <Clock className="w-3 h-3 text-amber-400" />
          Aguardando Julgamento
        </span>
      );
    }

    if (isLockedByMe) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-950/80 text-amber-300 border border-amber-500/80 animate-pulse">
          <Flame className="w-3 h-3 text-ritual-flame" />
          Reservado para Você
        </span>
      );
    }

    if (isLockedByOther) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-surface-elevated text-amber-400/90 border border-surface-border">
          <Lock className="w-3 h-3" />
          Reservado por Outro (D-02)
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-surface-elevated text-emerald-400/90 border border-emerald-900/50">
        <Sparkles className="w-3 h-3 text-emerald-400" />
        Disponível
      </span>
    );
  };

  // Card border styling based on state
  const getCardBorderStyle = () => {
    if (isCompleted) return 'border-emerald-900/40 opacity-75 bg-void/60';
    if (isRejectedForMe) return 'border-rose-900/50 bg-rose-950/10';
    if (isPendingReviewForMe) return 'border-amber-500/80 bg-amber-950/20 shadow-lg shadow-amber-950/40';
    if (isLockedByMe) return 'border-amber-500/70 bg-amber-950/20 shadow-lg shadow-amber-950/30';
    if (isLockedByOther) return 'border-surface-border opacity-85 bg-abyss/60';
    return 'border-surface-border hover:border-gray-600 bg-surface';
  };

  return (
    <div
      className={`card-ritual p-4.5 rounded-2xl border transition-all duration-200 space-y-3 ${getCardBorderStyle()}`}
    >
      {/* Top Header: Tipo de Desafio e Status Badge */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
              isIndividual
                ? 'bg-ritual-shadow/50 text-ritual-flame border-ritual-blood/50'
                : 'bg-indigo-950/50 text-indigo-300 border-indigo-800/50'
            }`}
          >
            {isIndividual ? (
              <>
                <User className="w-3 h-3" />
                Individual
              </>
            ) : (
              <>
                <Users className="w-3 h-3" />
                Coletivo
              </>
            )}
          </span>
        </div>

        <div>{renderStatusBadge()}</div>
      </div>

      {/* Conteúdo Principal: Título e Descrição */}
      <div className="space-y-1">
        <h4 className="text-sm font-bold text-white tracking-wide leading-snug">
          {challenge.title}
        </h4>
        {challenge.description && (
          <p className="text-xs text-gray-400 leading-relaxed">
            {challenge.description}
          </p>
        )}
      </div>

      {/* Recompensa em Texto Livre (D-09) */}
      {challenge.reward && (
        <div className="flex items-start gap-1.5 p-2 rounded-xl bg-void/50 border border-surface-border/50 text-xs">
          <Gift className="w-3.5 h-3.5 text-ritual-gold shrink-0 mt-0.5" />
          <div className="text-gray-300 leading-snug">
            <span className="text-ritual-gold font-semibold uppercase text-[10px] tracking-wider block">
              Recompensa Decretada:
            </span>
            <span className="text-gray-200">{challenge.reward}</span>
          </div>
        </div>
      )}

      {/* Alertas e Mensagens de Feedback */}
      {errorMessage && (
        <div className="p-2.5 rounded-xl bg-red-950/60 border border-red-800/80 text-[11px] text-red-200 flex items-start gap-1.5">
          <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
          <span className="leading-snug">{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div className="p-2.5 rounded-xl bg-emerald-950/60 border border-emerald-800/80 text-[11px] text-emerald-200 flex items-start gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
          <span className="leading-snug">{successMessage}</span>
        </div>
      )}

      {/* Alerta de Submissão Pendente de Julgamento (RF-18) */}
      {isPendingReviewForMe && !isCompleted && (
        <p className="text-[11px] text-amber-300 leading-tight bg-amber-950/40 p-2.5 rounded-lg border border-amber-800/60 flex items-start gap-1.5">
          <Clock className="w-3.5 h-3.5 text-ritual-flame shrink-0 mt-0.5" />
          <span>
            Sua comprovação foi submetida com sucesso e aguarda julgamento dos moderadores. Novos envios e reservas permanecem bloqueados enquanto a análise estiver pendente (RF-18).
          </span>
        </p>
      )}

      {/* Alerta de Bloqueio por Rejeição (D-03/D-07) */}
      {isRejectedForMe && (
        <p className="text-[11px] text-rose-300/90 leading-tight italic bg-rose-950/30 p-2 rounded-lg border border-rose-900/40">
          Você foi reprovado neste desafio. O acesso permanece selado nesta câmara até clemência do Administrador.
        </p>
      )}

      {/* Alerta de Trava de Concorrência (RF-18) */}
      {isBlockedByConcurrency && !isRejectedForMe && !isPendingReviewForMe && (
        <p className="text-[10px] text-amber-400/80 leading-tight bg-amber-950/20 p-2 rounded-lg border border-amber-900/30 flex items-center gap-1.5">
          <Clock className="w-3 h-3 shrink-0" />
          <span>
            {hasOtherReservation
              ? 'Você já possui outro desafio reservado ativo (RF-18).'
              : 'Você já possui uma submissão pendente de julgamento (RF-18).'}
          </span>
        </p>
      )}

      {/* Ações do Desafio */}
      <div className="pt-1 flex flex-wrap items-center gap-2">
        {/* Caso 1: Desafio concluído */}
        {isCompleted && (
          <div className="w-full py-1.5 text-center text-[11px] font-medium text-gray-500 bg-void/40 rounded-xl border border-surface-border">
            Desafio Consagrado e Finalizado
          </div>
        )}

        {/* Caso 2: Bloqueado por rejeição */}
        {isRejectedForMe && !isCompleted && (
          <div className="w-full py-1.5 text-center text-[11px] font-medium text-rose-400/60 bg-void/40 rounded-xl border border-rose-900/20">
            Acesso Bloqueado para Você
          </div>
        )}

        {/* Caso 3: Prova submetida aguardando julgamento */}
        {isPendingReviewForMe && !isCompleted && (
          <div className="w-full py-2.5 px-3 rounded-xl bg-amber-950/40 text-amber-300 text-xs font-semibold border border-amber-600/60 flex items-center justify-center gap-2">
            <Clock className="w-4 h-4 text-ritual-flame animate-spin" />
            <span>Aguardando Julgamento dos Moderadores</span>
          </div>
        )}

        {/* Caso 4: Reservado pelo usuário atual (aguardando envio de prova) */}
        {isLockedByMe && !isCompleted && !isPendingReviewForMe && (
          <div className="w-full flex items-center gap-2">
            <button
              onClick={handleCancelReserve}
              disabled={isLoading}
              className="flex-1 min-h-[44px] py-2.5 px-3 rounded-xl bg-surface-elevated hover:bg-surface-border text-gray-300 hover:text-white text-xs font-semibold border border-surface-border transition flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {isLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Unlock className="w-3.5 h-3.5 text-gray-400" />
              )}
              <span>Liberar Reserva</span>
            </button>

            {onSubmitProofClick && (
              <button
                onClick={() => onSubmitProofClick(challenge)}
                disabled={isLoading}
                className="flex-1 min-h-[44px] py-2.5 px-3 rounded-xl bg-ritual-flame hover:bg-ritual-crimson text-white text-xs font-semibold shadow-md shadow-ritual-flame/20 transition flex items-center justify-center gap-1.5"
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Enviar Prova</span>
              </button>
            )}
          </div>
        )}

        {/* Caso 5: Reservado por outro jogador */}
        {isLockedByOther && !isCompleted && !isRejectedForMe && (
          <div className="w-full min-h-[44px] py-2.5 px-3 rounded-xl bg-surface-elevated/70 text-gray-500 text-xs font-medium border border-surface-border flex items-center justify-center gap-1.5 cursor-not-allowed">
            <Lock className="w-3.5 h-3.5 text-amber-500/60" />
            <span>Trava Atômica: em execução por outro iniciado</span>
          </div>
        )}

        {/* Caso 6: Disponível para reserva ou envio coletivo */}
        {!isCompleted &&
          !isRejectedForMe &&
          !isLockedByMe &&
          !isLockedByOther &&
          !isPendingReviewForMe && (
            <button
              onClick={() => {
                if (!isIndividual && onSubmitProofClick) {
                  onSubmitProofClick(challenge);
                } else {
                  handleReserve();
                }
              }}
              disabled={isLoading || isBlockedByConcurrency}
              className={`w-full min-h-[44px] py-3 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 ${
                isBlockedByConcurrency
                  ? 'bg-surface-elevated text-gray-500 border border-surface-border cursor-not-allowed'
                  : 'bg-ritual-flame hover:bg-ritual-crimson text-white shadow-md shadow-ritual-flame/25 active:scale-[0.99]'
              } disabled:opacity-60`}
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Processando...</span>
                </>
              ) : (
                <>
                  <Flame className="w-4 h-4" />
                  <span>
                    {isIndividual
                      ? 'Iniciar Provação Individual'
                      : 'Submeter Comprovação Coletiva'}
                  </span>
                </>
              )}
            </button>
          )}
      </div>
    </div>
  );
}
