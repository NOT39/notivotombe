'use client';

import React from 'react';
import { ChallengeWithDetails, UserRole } from '@/types/database';
import {
  Gift,
  Lock,
  CheckCircle2,
  AlertTriangle,
  User,
  Users,
  Flame,
  Clock,
  Sparkles,
  Trash2,
  Shield,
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
  onDeleteChallenge?: (challengeId: string) => void;
  onViewReward?: (challenge: ChallengeWithDetails) => void;
}

export function ChallengeCard({
  challenge,
  currentUserId,
  currentUserRole,
  userHasPendingSubmission = false,
  userPendingChallengeId = null,
  onSubmitProofClick,
  onDeleteChallenge,
  onViewReward,
}: ChallengeCardProps) {
  const isAdmin = currentUserRole === 'admin';
  const isPlayer = currentUserRole === 'player';
  const canContest = isPlayer;

  const isIndividual = challenge.type === 'individual';
  const isCompleted = challenge.status === 'completed';
  const isRejectedForMe = Boolean(challenge.is_rejected);

  // Submissão pendente de julgamento do próprio jogador
  const isPendingReviewForMe =
    userPendingChallengeId === challenge.id ||
    (userHasPendingSubmission &&
      challenge.status === 'locked' &&
      challenge.locked_by_user_id === currentUserId);

  // Trava atômica por outro jogador em desafio individual
  const isLockedByOther =
    isIndividual &&
    challenge.status === 'locked' &&
    !isPendingReviewForMe;

  // Status visual badge
  const renderStatusBadge = () => {
    if (isCompleted) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-emerald-950/80 text-emerald-300 border border-emerald-800/80">
          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
          Consagrado
        </span>
      );
    }

    if (isRejectedForMe) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-red-950/90 text-bone-aged border border-red-700">
          <AlertTriangle className="w-3 h-3 text-intention-flesh" />
          Provação Recusada
        </span>
      );
    }

    if (isPendingReviewForMe) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-intention-crimson text-bone-aged border border-intention-arterial animate-pulse">
          <Clock className="w-3 h-3 text-bone-aged" />
          Sob Julgamento
        </span>
      );
    }

    if (isLockedByOther) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-void text-bone-muted border border-intention-deep/60">
          <Lock className="w-3 h-3 text-intention-crimson" />
          Em Avaliação
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-charcoal text-bone-aged border border-intention-blood/60">
        <Sparkles className="w-3 h-3 text-intention-arterial" />
        Disponível
      </span>
    );
  };

  // Card border styling based on state
  const getCardBorderStyle = () => {
    if (isCompleted) return 'border-emerald-900/40 opacity-75 bg-void/80';
    if (isRejectedForMe) return 'border-red-900/60 bg-red-950/20';
    if (isPendingReviewForMe)
      return 'border-intention-crimson bg-[#1e0a0a] shadow-[0_0_24px_rgba(220,38,38,0.35)] animate-heartbeat';
    if (isLockedByOther) return 'border-intention-deep/40 opacity-80 bg-void/80';
    return 'border-intention-deep/60 hover:border-intention-crimson/70 bg-[#130808]';
  };

  return (
    <div
      className={`relative p-5 border transition-all duration-200 space-y-3 shadow-[0_10px_24px_rgba(0,0,0,0.85)] ${getCardBorderStyle()}`}
    >
      {/* Top Header: Tipo de Desafio e Status Badge */}
      <div className="flex items-center justify-between gap-2 border-b border-intention-deep/40 pb-2.5">
        <div className="flex items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${
              isIndividual
                ? 'bg-intention-deep/40 text-bone-aged border-intention-blood'
                : 'bg-void text-bone-muted border-intention-deep'
            }`}
          >
            {isIndividual ? (
              <>
                <User className="w-3 h-3 text-intention-arterial" />
                Individual
              </>
            ) : (
              <>
                <Users className="w-3 h-3 text-intention-arterial" />
                Coletivo
              </>
            )}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {renderStatusBadge()}
          {isAdmin && onDeleteChallenge && (
            <button
              type="button"
              onClick={() => onDeleteChallenge(challenge.id)}
              title="Excluir desafio"
              className="p-1 text-intention-crimson hover:text-bone-aged hover:bg-intention-crimson/20 transition rounded"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Conteúdo Principal: Título e Descrição */}
      <div className="space-y-1.5">
        <h4 className="font-ritual text-base text-bone-aged tracking-wide leading-snug">
          {challenge.title}
        </h4>
        {challenge.description && (
          <p className="text-xs text-bone-muted/80 leading-relaxed font-sans">
            {challenge.description}
          </p>
        )}
      </div>

      {/* Recompensa em Texto Livre */}
      {challenge.reward && (
        <div className="flex items-start gap-2 p-2.5 bg-void/80 border-l-2 border-intention-crimson text-xs">
          <Gift className="w-3.5 h-3.5 text-intention-arterial shrink-0 mt-0.5" />
          <div className="text-bone-muted leading-snug">
            <span className="text-bone-aged font-bold uppercase text-[10px] tracking-wider block">
              Decreto de Recompensa:
            </span>
            <span className="text-bone-muted/90 font-mono">{challenge.reward}</span>
          </div>
        </div>
      )}

      {/* Alerta de Submissão Pendente de Julgamento */}
      {isPendingReviewForMe && !isCompleted && (
        <p className="text-[11px] text-bone-aged leading-tight bg-intention-deep/40 p-2.5 border-l-2 border-intention-crimson flex items-start gap-1.5">
          <Clock className="w-3.5 h-3.5 text-intention-arterial shrink-0 mt-0.5" />
          <span>
            Sua prova foi entregue e arde sob análise dos juízes. Novas tentativas estão seladas.
          </span>
        </p>
      )}

      {/* Alerta de Bloqueio por Rejeição */}
      {isRejectedForMe && (
        <p className="text-[11px] text-intention-flesh leading-tight italic bg-red-950/40 p-2 border-l-2 border-intention-crimson">
          Você foi reprovado nesta provação. O acesso permanece selado até clemência do Mestre.
        </p>
      )}

      {/* Alerta de Trava de Concorrência */}
      {userHasPendingSubmission && !isRejectedForMe && !isPendingReviewForMe && !isCompleted && (
        <p className="text-[10px] text-bone-muted/80 leading-tight bg-void p-2 border border-intention-deep/50 flex items-center gap-1.5 font-mono">
          <Clock className="w-3 h-3 text-intention-crimson shrink-0" />
          <span>Você já possui uma comprovação aguardando julgamento no cadafalso.</span>
        </p>
      )}

      {/* Ações do Desafio */}
      <div className="pt-2 flex flex-wrap items-center gap-2">
        {/* Caso 1: Desafio concluído */}
        {isCompleted && (
          <div className="w-full space-y-2">
            <div className="w-full py-2 text-center text-xs font-bold uppercase tracking-wider text-emerald-400/80 bg-void/60 border border-emerald-950">
              Provação Consagrada e Cumprida
            </div>
            {onViewReward && challenge.reward && (
              <button
                type="button"
                onClick={() => onViewReward(challenge)}
                className="w-full py-2 px-3 visceral-btn text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5"
              >
                <Gift className="w-3.5 h-3.5" />
                <span>Ver Recompensa</span>
              </button>
            )}
          </div>
        )}

        {/* Caso FE-09: Administrador ou Moderador visualizando provação (bloqueados de participar) */}
        {!canContest && !isCompleted && (
          <div className="w-full bg-void/80 text-center text-xs text-bone-muted/80 border border-intention-deep/50 py-2.5 px-3 uppercase tracking-wider rounded-xl font-mono flex items-center justify-center gap-2">
            <Shield className="w-3.5 h-3.5 text-intention-flesh" />
            <span>
              {currentUserRole === 'admin'
                ? 'Visualização de Administrador'
                : 'Visualização de Moderador (Somente Avaliação)'}
            </span>
          </div>
        )}

        {/* Caso 2: Bloqueado por rejeição */}
        {canContest && isRejectedForMe && !isCompleted && (
          <div className="w-full py-2 text-center text-xs font-bold uppercase tracking-wider text-intention-flesh/80 bg-void/60 border border-red-950">
            Acesso Selado ao Iniciado
          </div>
        )}

        {/* Caso 3: Prova submetida aguardando julgamento */}
        {canContest && isPendingReviewForMe && !isCompleted && (
          <div className="w-full py-2.5 px-3 bg-intention-deep/50 text-bone-aged text-xs font-bold uppercase tracking-wider border border-intention-crimson flex items-center justify-center gap-2">
            <Clock className="w-4 h-4 text-intention-arterial animate-spin" />
            <span>Aguardando Decreto dos Juízes</span>
          </div>
        )}

        {/* Caso 4: Trava atômica por outro jogador em desafio individual */}
        {canContest && isLockedByOther && !isCompleted && !isRejectedForMe && (
          <div className="w-full min-h-[44px] py-2.5 px-3 bg-void/90 text-bone-muted/60 text-xs font-mono border border-intention-deep/40 flex items-center justify-center gap-1.5 cursor-not-allowed">
            <Lock className="w-3.5 h-3.5 text-intention-crimson" />
            <span>Trava Atômica: em avaliação por outro iniciado</span>
          </div>
        )}

        {/* Caso 5: Disponível para realização direta (FE-12: Sem reserva prévia, abre modal de prova direto) */}
        {canContest &&
          !isCompleted &&
          !isRejectedForMe &&
          !isLockedByOther &&
          !isPendingReviewForMe && (
            <button
              onClick={() => {
                if (onSubmitProofClick) {
                  onSubmitProofClick(challenge);
                }
              }}
              disabled={userHasPendingSubmission}
              className={`w-full min-h-[44px] py-3 px-4 text-xs font-bold uppercase tracking-widest transition flex items-center justify-center gap-2 ${
                userHasPendingSubmission
                  ? 'bg-void text-bone-muted/40 border border-intention-deep/40 cursor-not-allowed'
                  : 'visceral-btn'
              }`}
            >
              <Flame className="w-4 h-4" />
              <span>Realizar Provação</span>
            </button>
          )}
      </div>
    </div>
  );
}
