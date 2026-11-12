'use client';

import React, { useState } from 'react';
import { Section, ChallengeWithDetails, UserRole } from '@/types/database';
import { ChallengeCard } from './ChallengeCard';
import { Layers, ChevronDown, ChevronUp, Skull } from 'lucide-react';

interface SectionChallengeGroupProps {
  section: Section;
  challenges: ChallengeWithDetails[];
  roomCode: string;
  currentUserId?: string;
  currentUserRole?: UserRole;
  userHasPendingSubmission?: boolean;
  userPendingChallengeId?: string | null;
  userActiveLockedChallengeId?: string | null;
  onReserveSuccess?: (challengeId: string) => void;
  onCancelReserveSuccess?: (challengeId: string) => void;
  onSubmitProofClick?: (challenge: ChallengeWithDetails) => void;
  defaultExpanded?: boolean;
}

export function SectionChallengeGroup({
  section,
  challenges,
  roomCode,
  currentUserId,
  currentUserRole,
  userHasPendingSubmission = false,
  userPendingChallengeId = null,
  userActiveLockedChallengeId = null,
  onReserveSuccess,
  onCancelReserveSuccess,
  onSubmitProofClick,
  defaultExpanded = true,
}: SectionChallengeGroupProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);

  const completedCount = challenges.filter((c) => c.status === 'completed').length;

  return (
    <div className="space-y-3">
      {/* Cabeçalho da Seção */}
      <div
        onClick={() => setIsExpanded(!isExpanded)}
        className="flex items-center justify-between p-3.5 rounded-xl bg-surface-elevated/80 border border-surface-border hover:border-gray-600 transition cursor-pointer select-none min-h-[48px]"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-abyss flex items-center justify-center border border-surface-border text-ritual-flame">
            <Layers className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] uppercase font-bold tracking-wider text-ritual-gold bg-ritual-gold/10 px-1.5 py-0.5 rounded border border-ritual-gold/20">
                Seção #{section.order_index + 1}
              </span>
              <h3 className="text-sm font-bold text-white tracking-wide">
                {section.title}
              </h3>
            </div>
            <p className="text-[11px] text-gray-400">
              {challenges.length} {challenges.length === 1 ? 'desafio' : 'desafios'}
              {challenges.length > 0 && ` (${completedCount} concluídos)`}
            </p>
          </div>
        </div>

        <button
          type="button"
          aria-label={isExpanded ? 'Recolher seção' : 'Expandir seção'}
          className="text-gray-400 hover:text-white p-2 min-w-[44px] min-h-[44px] flex items-center justify-center"
        >
          {isExpanded ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* Grid de Desafios da Seção */}
      {isExpanded && (
        <div className="pl-1 space-y-3">
          {challenges.length === 0 ? (
            <div className="p-4 rounded-xl border border-dashed border-surface-border text-center space-y-1.5 bg-void/30">
              <Skull className="w-5 h-5 mx-auto text-gray-600" />
              <p className="text-xs text-gray-500">
                Nenhum desafio decretado nesta seção até o momento.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {challenges.map((challenge) => (
                <ChallengeCard
                  key={challenge.id}
                  challenge={challenge}
                  roomCode={roomCode}
                  currentUserId={currentUserId}
                  currentUserRole={currentUserRole}
                  userHasPendingSubmission={userHasPendingSubmission}
                  userPendingChallengeId={userPendingChallengeId}
                  userActiveLockedChallengeId={userActiveLockedChallengeId}
                  onReserveSuccess={onReserveSuccess}
                  onCancelReserveSuccess={onCancelReserveSuccess}
                  onSubmitProofClick={onSubmitProofClick}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
