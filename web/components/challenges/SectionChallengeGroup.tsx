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
  onDeleteChallenge?: (challengeId: string) => void;
  onViewReward?: (challenge: ChallengeWithDetails) => void;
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
  onDeleteChallenge,
  onViewReward,
  defaultExpanded = true,
}: SectionChallengeGroupProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);

  const completedCount = challenges.filter((c) => c.status === 'completed').length;

  return (
    <div className="space-y-4">
      {/* Cabeçalho da Seção com Torn Strip */}
      <div
        onClick={() => setIsExpanded(!isExpanded)}
        className="torn-strip flex items-center justify-between p-4 cursor-pointer select-none min-h-[52px]"
      >
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-void/80 flex items-center justify-center border border-intention-crimson text-intention-arterial">
            <Layers className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono uppercase font-bold tracking-wider text-bone-aged bg-intention-blood/60 px-1.5 py-0.5 border border-intention-crimson/50">
                Seção #{section.order_index + 1}
              </span>
              <h3 className="font-ritual text-base text-bone-aged tracking-wide">
                {section.title}
              </h3>
            </div>
            <p className="text-[11px] text-bone-muted/80 font-mono">
              {challenges.length} {challenges.length === 1 ? 'provação' : 'provações'}
              {challenges.length > 0 && ` (${completedCount} consagradas)`}
            </p>
          </div>
        </div>

        <button
          type="button"
          aria-label={isExpanded ? 'Recolher seção' : 'Expandir seção'}
          className="text-bone-muted hover:text-bone-aged p-2 min-w-[44px] min-h-[44px] flex items-center justify-center"
        >
          {isExpanded ? (
            <ChevronUp className="w-5 h-5 text-intention-arterial" />
          ) : (
            <ChevronDown className="w-5 h-5 text-intention-arterial" />
          )}
        </button>
      </div>

      {/* Grid de Desafios da Seção */}
      {isExpanded && (
        <div className="space-y-3">
          {challenges.length === 0 ? (
            <div className="p-6 border border-dashed border-intention-deep/60 text-center space-y-2 bg-void/60">
              <Skull className="w-6 h-6 mx-auto text-intention-deep" />
              <p className="text-xs text-bone-muted/60 font-mono">
                Nenhuma provação decretada nesta seção até o momento.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                  onDeleteChallenge={onDeleteChallenge}
                  onViewReward={onViewReward}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
