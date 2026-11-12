'use client';

import React, { useState } from 'react';
import { Section, ChallengeWithDetails, UserRole, UserChallengeStatus } from '@/types/database';
import { SectionChallengeGroup } from './SectionChallengeGroup';
import { ChallengeCard } from './ChallengeCard';
import { ProofSubmissionModal } from './ProofSubmissionModal';
import {
  Flame,
  Sparkles,
  Layers,
  Filter,
  CheckCircle2,
  Skull,
  User,
  Users,
  Clock,
  PlusCircle,
  FileCheck,
} from 'lucide-react';

interface ChallengeBoardProps {
  roomCode: string;
  currentUserId?: string;
  currentUserRole?: UserRole;
  sections: Section[];
  challenges: ChallengeWithDetails[];
  userStatus?: UserChallengeStatus;
  onRefresh?: () => void;
  isAdmin?: boolean;
  onOpenCreateSection?: () => void;
  onOpenCreateChallenge?: () => void;
  onSubmitProofClick?: (challenge: ChallengeWithDetails) => void;
  onDeleteChallenge?: (challengeId: string) => void;
  onViewReward?: (challenge: ChallengeWithDetails) => void;
}

type FilterType = 'all' | 'available' | 'completed' | 'individual' | 'collective';

export function ChallengeBoard({
  roomCode,
  currentUserId,
  currentUserRole,
  sections,
  challenges,
  userStatus,
  onRefresh,
  isAdmin = false,
  onOpenCreateSection,
  onOpenCreateChallenge,
  onSubmitProofClick,
  onDeleteChallenge,
  onViewReward,
}: ChallengeBoardProps) {
  const [activeFilter, setActiveFilter] = useState<FilterType>('all');
  const [submissionChallenge, setSubmissionChallenge] =
    useState<ChallengeWithDetails | null>(null);

  // Ordena seções pelo order_index ascendente
  const sortedSections = [...sections].sort((a, b) => a.order_index - b.order_index);

  // Filtra desafios de acordo com o filtro selecionado
  const filterChallenge = (ch: ChallengeWithDetails) => {
    switch (activeFilter) {
      case 'available':
        return ch.status === 'available';
      case 'completed':
        return ch.status === 'completed';
      case 'individual':
        return ch.type === 'individual';
      case 'collective':
        return ch.type === 'collective';
      case 'all':
      default:
        return true;
    }
  };

  const handleProofClick = (challenge: ChallengeWithDetails) => {
    if (currentUserRole !== 'player') return;
    if (onSubmitProofClick) {
      onSubmitProofClick(challenge);
    }
    setSubmissionChallenge(challenge);
  };

  const totalChallenges = challenges.length;
  const completedChallenges = challenges.filter((c) => c.status === 'completed').length;
  const availableChallenges = challenges.filter((c) => c.status === 'available').length;

  // Desafio atualmente reservado pelo usuário
  const userLockedChallenge = challenges.find(
    (c) =>
      c.status === 'locked' &&
      ((currentUserId && c.locked_by_user_id === currentUserId) ||
        userStatus?.activeLockedChallengeId === c.id),
  );

  return (
    <div className="space-y-5">
      {/* Resumo do Mural / Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-intention-deep/50 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-void border border-intention-crimson flex items-center justify-center text-intention-arterial">
            <Flame className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <h2 className="font-ritual text-xl text-bone-aged tracking-wide flex items-center gap-2">
              <span>Mural das Provações</span>
              <span className="text-xs px-2.5 py-0.5 font-mono bg-intention-blood/40 text-bone-aged border border-intention-crimson/50">
                {completedChallenges}/{totalChallenges} consagradas
              </span>
            </h2>
            <p className="text-xs text-bone-muted/80">
              Desafios e votos decretados para os iniciados desta câmara
            </p>
          </div>
        </div>

        {/* Botões de Ação Rápida para o Admin se vazio */}
        {isAdmin && totalChallenges === 0 && (
          <div className="flex items-center gap-2">
            {sections.length === 0 && onOpenCreateSection && (
              <button
                onClick={onOpenCreateSection}
                className="visceral-btn text-xs py-2 px-3 flex items-center gap-1.5"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Nova Seção</span>
              </button>
            )}
            {sections.length > 0 && onOpenCreateChallenge && (
              <button
                onClick={onOpenCreateChallenge}
                className="visceral-btn text-xs py-2 px-3 flex items-center gap-1.5"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Decretar Provação</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Banner de Submissão Pendente de Julgamento */}
      {currentUserRole === 'player' && userStatus?.hasPendingSubmission && (
        <div className="p-4 bg-intention-deep/40 border border-intention-crimson flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Clock className="w-5 h-5 text-intention-arterial animate-spin shrink-0" />
            <div className="text-xs">
              <span className="font-bold text-bone-aged uppercase tracking-wider block">
                Aguardando Decreto dos Juízes:
              </span>
              <p className="text-[11px] text-bone-muted/90 font-mono">
                Sua prova está sendo examinada no cadafalso. Novas provações permanecem seladas até a sentença.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Banner de Reserva Ativa do Jogador */}
      {currentUserRole === 'player' && userLockedChallenge && !userStatus?.hasPendingSubmission && (
        <div className="p-4 bg-charcoal border border-intention-crimson flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[0_0_18px_rgba(220,38,38,0.3)]">
          <div className="flex items-center gap-2.5">
            <Clock className="w-5 h-5 text-intention-flesh animate-pulse shrink-0" />
            <div className="text-xs">
              <span className="font-bold text-bone-aged uppercase tracking-wider block">
                Provação Reclamada sob sua Custódia:
              </span>
              <p className="text-[11px] text-bone-aged/90 font-ritual">
                &quot;{userLockedChallenge.title}&quot;
              </p>
            </div>
          </div>
          <button
            onClick={() => handleProofClick(userLockedChallenge)}
            className="visceral-btn text-xs py-2 px-4 flex items-center justify-center gap-1.5 font-bold uppercase tracking-wider shrink-0"
          >
            <FileCheck className="w-3.5 h-3.5" />
            <span>Entregar Prova</span>
          </button>
        </div>
      )}

      {/* Barra de Filtros */}
      {totalChallenges > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs no-scrollbar">
          <button
            onClick={() => setActiveFilter('all')}
            className={`min-h-[40px] px-3.5 py-1.5 font-bold uppercase tracking-wider text-xs transition shrink-0 flex items-center justify-center ${
              activeFilter === 'all'
                ? 'visceral-btn'
                : 'visceral-btn-secondary'
            }`}
          >
            Todas ({totalChallenges})
          </button>

          <button
            onClick={() => setActiveFilter('available')}
            className={`min-h-[40px] px-3.5 py-1.5 font-bold uppercase tracking-wider text-xs transition shrink-0 flex items-center justify-center ${
              activeFilter === 'available'
                ? 'visceral-btn'
                : 'visceral-btn-secondary'
            }`}
          >
            Disponíveis ({availableChallenges})
          </button>

          <button
            onClick={() => setActiveFilter('completed')}
            className={`min-h-[40px] px-3.5 py-1.5 font-bold uppercase tracking-wider text-xs transition shrink-0 flex items-center justify-center ${
              activeFilter === 'completed'
                ? 'visceral-btn'
                : 'visceral-btn-secondary'
            }`}
          >
            Consagradas ({completedChallenges})
          </button>

          <button
            onClick={() => setActiveFilter('individual')}
            className={`min-h-[40px] px-3.5 py-1.5 font-bold uppercase tracking-wider text-xs transition shrink-0 flex items-center justify-center ${
              activeFilter === 'individual'
                ? 'visceral-btn'
                : 'visceral-btn-secondary'
            }`}
          >
            Individuais
          </button>

          <button
            onClick={() => setActiveFilter('collective')}
            className={`min-h-[40px] px-3.5 py-1.5 font-bold uppercase tracking-wider text-xs transition shrink-0 flex items-center justify-center ${
              activeFilter === 'collective'
                ? 'visceral-btn'
                : 'visceral-btn-secondary'
            }`}
          >
            Coletivas
          </button>
        </div>
      )}

      {/* Estado Vazio: Nenhuma Seção ou Nenhum Desafio */}
      {totalChallenges === 0 ? (
        <div className="torn-dark-paper p-8 text-center space-y-3">
          <Skull className="w-12 h-12 mx-auto text-intention-crimson animate-pulse" />
          <div className="space-y-1">
            <h4 className="font-ritual text-base text-bone-aged tracking-wide">
              Mural das Provações Silencioso
            </h4>
            <p className="text-xs text-bone-muted/80 max-w-sm mx-auto leading-relaxed font-sans">
              {isAdmin
                ? 'Você é o Mestre desta câmara ritual. Crie seções no Painel de Comando e decrete as primeiras provações da noite para os iniciados.'
                : 'O Mestre da câmara ainda prepara os ritos e provações. Mantenha os sentidos aguçados e aguarde novas convocações.'}
            </p>
          </div>
          {isAdmin && (
            <div className="flex flex-wrap justify-center gap-3 pt-3">
              {sections.length === 0 && onOpenCreateSection && (
                <button
                  onClick={onOpenCreateSection}
                  className="visceral-btn text-xs py-2.5 px-4 flex items-center gap-2"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Erguer Primeira Seção</span>
                </button>
              )}
              {sections.length > 0 && onOpenCreateChallenge && (
                <button
                  onClick={onOpenCreateChallenge}
                  className="visceral-btn text-xs py-2.5 px-4 flex items-center gap-2"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Decretar Provação</span>
                </button>
              )}
            </div>
          )}
        </div>
      ) : sections.length > 0 ? (
        <div className="space-y-6">
          {sortedSections.map((section) => {
            const sectionChallenges = challenges
              .filter((c) => c.section_id === section.id)
              .filter(filterChallenge);

            if (activeFilter !== 'all' && sectionChallenges.length === 0) {
              return null;
            }

            return (
              <SectionChallengeGroup
                key={section.id}
                section={section}
                challenges={sectionChallenges}
                roomCode={roomCode}
                currentUserId={currentUserId}
                currentUserRole={currentUserRole}
                userHasPendingSubmission={userStatus?.hasPendingSubmission}
                userPendingChallengeId={userStatus?.pendingChallengeId}
                userActiveLockedChallengeId={userStatus?.activeLockedChallengeId}
                onReserveSuccess={onRefresh}
                onCancelReserveSuccess={onRefresh}
                onSubmitProofClick={handleProofClick}
                onDeleteChallenge={onDeleteChallenge}
                onViewReward={onViewReward}
              />
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {challenges.filter(filterChallenge).map((challenge) => (
              <ChallengeCard
                key={challenge.id}
                challenge={challenge}
                roomCode={roomCode}
                currentUserId={currentUserId}
                currentUserRole={currentUserRole}
                userHasPendingSubmission={userStatus?.hasPendingSubmission}
                userPendingChallengeId={userStatus?.pendingChallengeId}
                userActiveLockedChallengeId={userStatus?.activeLockedChallengeId}
                onReserveSuccess={onRefresh}
                onCancelReserveSuccess={onRefresh}
                onSubmitProofClick={handleProofClick}
                onDeleteChallenge={onDeleteChallenge}
                onViewReward={onViewReward}
              />
            ))}
          </div>
        </div>
      )}

      {/* Modal de Envio de Provas */}
      {submissionChallenge && (
        <ProofSubmissionModal
          challenge={submissionChallenge}
          roomCode={roomCode}
          isOpen={Boolean(submissionChallenge)}
          onClose={() => setSubmissionChallenge(null)}
          onSubmissionSuccess={() => {
            setSubmissionChallenge(null);
            if (onRefresh) onRefresh();
          }}
        />
      )}
    </div>
  );
}
