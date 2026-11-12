'use client';

import React, { useState } from 'react';
import { Section, ChallengeWithDetails, UserRole, UserChallengeStatus } from '@/types/database';
import { SectionChallengeGroup } from './SectionChallengeGroup';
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
    <div className="space-y-4">
      {/* Resumo do Mural / Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-surface-border/50 pb-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-ritual-flame/10 border border-ritual-flame/20 flex items-center justify-center text-ritual-flame">
            <Flame className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white tracking-wide flex items-center gap-2">
              <span>Mural dos Desafios</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-surface-elevated text-gray-400 border border-surface-border">
                {completedChallenges}/{totalChallenges} concluídos
              </span>
            </h2>
            <p className="text-xs text-gray-400">
              Desafios e provações decretados para esta câmara
            </p>
          </div>
        </div>

        {/* Botões de Ação Rápida para o Admin se vazio */}
        {isAdmin && totalChallenges === 0 && (
          <div className="flex items-center gap-2">
            {sections.length === 0 && onOpenCreateSection && (
              <button
                onClick={onOpenCreateSection}
                className="btn-ritual text-xs py-1.5 px-3 flex items-center gap-1.5"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Nova Seção</span>
              </button>
            )}
            {sections.length > 0 && onOpenCreateChallenge && (
              <button
                onClick={onOpenCreateChallenge}
                className="btn-ritual text-xs py-1.5 px-3 flex items-center gap-1.5"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Decretar Desafio</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Banner de Submissão Pendente de Julgamento (RF-18) */}
      {userStatus?.hasPendingSubmission && (
        <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-600/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <Clock className="w-4 h-4 text-ritual-flame animate-spin shrink-0" />
            <div className="text-xs">
              <span className="font-bold text-amber-200">
                Aguardando Julgamento de Prova:
              </span>{' '}
              <p className="text-[11px] text-amber-300/80">
                Sua comprovação está sob avaliação do moderador ou mestre. Novos envios permanecem bloqueados enquanto a análise estiver pendente (RF-18).
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Banner de Reserva Ativa do Jogador (se houver e não estiver pendente) */}
      {userLockedChallenge && !userStatus?.hasPendingSubmission && (
        <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-600/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <Clock className="w-4 h-4 text-ritual-flame animate-pulse shrink-0" />
            <div className="text-xs">
              <span className="font-bold text-amber-200">
                Sua Provação em Andamento:
              </span>{' '}
              <span className="text-white font-semibold">
                {userLockedChallenge.title}
              </span>
              <p className="text-[11px] text-amber-300/80">
                Você reservou este desafio individualmente. Realize a prova e clique em &quot;Enviar Prova&quot; ou libere para outros iniciados.
              </p>
            </div>
          </div>

          <button
            onClick={() => handleProofClick(userLockedChallenge)}
            className="btn-ritual text-xs py-1.5 px-3 flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
          >
            <Flame className="w-3.5 h-3.5" />
            <span>Enviar Prova</span>
          </button>
        </div>
      )}

      {/* Barra de Filtros */}
      {totalChallenges > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs no-scrollbar">
          <button
            onClick={() => setActiveFilter('all')}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl font-medium transition shrink-0 flex items-center justify-center ${
              activeFilter === 'all'
                ? 'bg-ritual-flame text-white shadow-sm'
                : 'bg-surface-elevated text-gray-400 hover:text-white border border-surface-border'
            }`}
          >
            Todos ({totalChallenges})
          </button>

          <button
            onClick={() => setActiveFilter('available')}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl font-medium transition shrink-0 flex items-center justify-center ${
              activeFilter === 'available'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-surface-elevated text-gray-400 hover:text-white border border-surface-border'
            }`}
          >
            Disponíveis ({availableChallenges})
          </button>

          <button
            onClick={() => setActiveFilter('completed')}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl font-medium transition shrink-0 flex items-center justify-center ${
              activeFilter === 'completed'
                ? 'bg-surface-elevated text-emerald-400 border border-emerald-800/80 font-bold'
                : 'bg-surface-elevated text-gray-400 hover:text-white border border-surface-border'
            }`}
          >
            Concluídos ({completedChallenges})
          </button>

          <button
            onClick={() => setActiveFilter('individual')}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl font-medium transition shrink-0 flex items-center justify-center ${
              activeFilter === 'individual'
                ? 'bg-ritual-crimson text-white'
                : 'bg-surface-elevated text-gray-400 hover:text-white border border-surface-border'
            }`}
          >
            Individuais
          </button>

          <button
            onClick={() => setActiveFilter('collective')}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl font-medium transition shrink-0 flex items-center justify-center ${
              activeFilter === 'collective'
                ? 'bg-indigo-600 text-white'
                : 'bg-surface-elevated text-gray-400 hover:text-white border border-surface-border'
            }`}
          >
            Coletivos
          </button>
        </div>
      )}

      {/* Estado Vazio: Nenhuma Seção ou Nenhum Desafio */}
      {totalChallenges === 0 ? (
        <div className="p-8 rounded-2xl border border-dashed border-surface-border text-center space-y-3 bg-abyss/40">
          <Skull className="w-10 h-10 mx-auto text-gray-600 animate-pulse" />
          <div className="space-y-1">
            <h4 className="text-sm font-bold uppercase tracking-wider text-gray-300">
              Mural dos Desafios Vazio
            </h4>
            <p className="text-xs text-gray-500 max-w-sm mx-auto leading-relaxed">
              {isAdmin
                ? 'Você é o anfitrião desta câmara ritual. Crie seções no Painel do Mestre e decrete os primeiros desafios da noite para os iniciados.'
                : 'O anfitrião da câmara ainda está preparando os rituais e provações. Mantenha-se atento e aguarde novas convocações.'}
            </p>
          </div>
          {isAdmin && (
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              {sections.length === 0 && onOpenCreateSection && (
                <button
                  onClick={onOpenCreateSection}
                  className="btn-ritual text-xs py-2 px-4 flex items-center gap-1.5"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Criar Primeira Seção</span>
                </button>
              )}
              {onOpenCreateChallenge && (
                <button
                  onClick={onOpenCreateChallenge}
                  className="btn-ritual-secondary text-xs py-2 px-4 flex items-center gap-1.5"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Decretar Novo Desafio</span>
                </button>
              )}
            </div>
          )}
        </div>
      ) : sortedSections.length === 0 ? (
        /* Caso haja desafios sem seções configuradas */
        <div className="space-y-3">
          <SectionChallengeGroup
            section={{
              id: 'default',
              room_id: '',
              title: 'Provações Gerais',
              order_index: 0,
              created_at: new Date(),
            }}
            challenges={challenges.filter(filterChallenge)}
            roomCode={roomCode}
            currentUserId={currentUserId}
            currentUserRole={currentUserRole}
            userHasPendingSubmission={userStatus?.hasPendingSubmission}
            userPendingChallengeId={userStatus?.pendingChallengeId}
            userActiveLockedChallengeId={userStatus?.activeLockedChallengeId}
            onReserveSuccess={() => onRefresh?.()}
            onCancelReserveSuccess={() => onRefresh?.()}
            onSubmitProofClick={handleProofClick}
          />
        </div>
      ) : (
        /* Renderiza Seções Ordenadas com seus respectivos Desafios */
        <div className="space-y-5">
          {sortedSections.map((section) => {
            const sectionChallenges = challenges
              .filter((c) => c.section_id === section.id)
              .filter(filterChallenge);

            // Se um filtro estiver ativo e a seção não tiver desafios correspondentes, omite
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
                onReserveSuccess={() => onRefresh?.()}
                onCancelReserveSuccess={() => onRefresh?.()}
                onSubmitProofClick={handleProofClick}
              />
            );
          })}
        </div>
      )}

      {/* Modal de Envio de Prova (Upload / Presencial - FE-06) */}
      <ProofSubmissionModal
        isOpen={Boolean(submissionChallenge)}
        onClose={() => setSubmissionChallenge(null)}
        roomCode={roomCode}
        challenge={submissionChallenge}
        onSubmissionSuccess={() => {
          onRefresh?.();
        }}
      />
    </div>
  );
}
