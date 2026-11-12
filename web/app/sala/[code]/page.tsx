'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useSocket, PresenceUser } from '@/lib/socket';
import { ConnectionBadge } from '@/components/room/ConnectionBadge';
import { PresenceList } from '@/components/room/PresenceList';
import { AdminToolbar } from '@/components/admin/AdminToolbar';
import { CreateSectionModal } from '@/components/admin/CreateSectionModal';
import { CreateChallengeModal } from '@/components/admin/CreateChallengeModal';
import { ManagePlayersModal } from '@/components/admin/ManagePlayersModal';
import { ChallengeBoard } from '@/components/challenges';
import {
  ModerationQueueModal,
  ModeratorToolbar,
} from '@/components/moderation';
import {
  Section,
  Challenge,
  ChallengeWithDetails,
  UserRole,
  UserChallengeStatus,
} from '@/types/database';
import {
  Flame,
  Copy,
  Check,
  ArrowLeft,
  ShieldCheck,
} from 'lucide-react';

export default function SalaLivePage() {
  const params = useParams();
  const roomCode =
    typeof params?.code === 'string' ? params.code.toUpperCase() : '';

  const [copied, setCopied] = useState(false);
  const [currentUser, setCurrentUser] = useState<{
    id: string;
    username: string;
    role: UserRole;
  } | null>(null);

  const [sections, setSections] = useState<Section[]>([]);
  const [challenges, setChallenges] = useState<ChallengeWithDetails[]>([]);
  const [userStatus, setUserStatus] = useState<UserChallengeStatus | undefined>(
    undefined,
  );

  // Modals state
  const [isCreateSectionOpen, setIsCreateSectionOpen] = useState(false);
  const [isCreateChallengeOpen, setIsCreateChallengeOpen] = useState(false);
  const [isManagePlayersOpen, setIsManagePlayersOpen] = useState(false);
  const [isModerationQueueOpen, setIsModerationQueueOpen] = useState(false);
  const [pendingSubmissionsCount, setPendingSubmissionsCount] =
    useState<number>(0);

  // Busca dados da sessão autenticada (se existir)
  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user) {
          setCurrentUser({
            id: data.user.id,
            username: data.user.username,
            role: data.user.role as UserRole,
          });
        }
      })
      .catch(() => {});
  }, []);

  const isAdmin = currentUser?.role === 'admin';
  const isModerator = currentUser?.role === 'moderator';
  const canModerate = isAdmin || isModerator;

  // Busca contagem de submissões pendentes para moderadores e administradores
  const fetchPendingCount = useCallback(() => {
    if (!roomCode || !canModerate) return;
    fetch(`/api/rooms/${roomCode}/submissions/pending`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.submissions) {
          setPendingSubmissionsCount(data.submissions.length);
        }
      })
      .catch(() => {});
  }, [roomCode, canModerate]);

  // Busca seções e desafios da sala
  const refreshSections = useCallback(() => {
    if (!roomCode) return;
    fetch(`/api/rooms/${roomCode}/sections`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.sections) setSections(data.sections);
      })
      .catch(() => {});
  }, [roomCode]);

  const refreshChallenges = useCallback(() => {
    if (!roomCode) return;
    fetch(`/api/rooms/${roomCode}/challenges`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.challenges) setChallenges(data.challenges);
        if (data?.userStatus) setUserStatus(data.userStatus);
      })
      .catch(() => {});
  }, [roomCode]);

  useEffect(() => {
    refreshSections();
    refreshChallenges();
    fetchPendingCount();
  }, [refreshSections, refreshChallenges, fetchPendingCount]);

  const { status, error, presenceList } = useSocket(roomCode, {
    onPlayerJoined: (player) => {
      console.log(
        `[Notivotombe] Novo iniciado entrou na câmara: ${player.username}`,
      );
    },
    onPlayerLeft: (player) => {
      console.log(`[Notivotombe] Iniciado deixou a câmara: ${player.userId}`);
    },
  });

  const handleCopyLink = () => {
    if (typeof window !== 'undefined') {
      const url = `${window.location.origin}/entrar/${roomCode}`;
      navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleSectionCreated = (newSec: Section) => {
    setSections((prev) => [...prev, newSec]);
    refreshSections();
  };

  const handleChallengeCreated = (_newCh: Challenge) => {
    refreshChallenges();
  };

  return (
    <div className="flex flex-col gap-5 py-2">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-surface-border/50 pb-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-gray-400 hover:text-white transition py-1"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Início</span>
        </Link>

        <div className="flex items-center gap-2">
          <ConnectionBadge status={status} />
        </div>
      </div>

      {/* Room Hero / Invite Bar */}
      <div className="card-ritual p-4 space-y-3 bg-gradient-to-b from-surface to-abyss">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-ritual-flame animate-pulse" />
            <span className="text-xs uppercase font-bold tracking-widest text-gray-400">
              Câmara Ritualística
            </span>
          </div>

          <span className="text-[10px] text-gray-500 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            Expurgo 24h
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <div>
            <p className="text-[11px] text-gray-400">Código de Acesso:</p>
            <p className="text-xl font-extrabold text-white tracking-wider font-mono">
              {roomCode || '---'}
            </p>
          </div>

          <button
            type="button"
            onClick={handleCopyLink}
            className="btn-secondary py-2 px-3 text-xs flex items-center gap-1.5"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-400 font-semibold">Copiado!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-ritual-flame" />
                <span>Copiar Convite</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Admin Action Toolbar */}
      {isAdmin && (
        <AdminToolbar
          onOpenCreateSection={() => setIsCreateSectionOpen(true)}
          onOpenCreateChallenge={() => setIsCreateChallengeOpen(true)}
          onOpenManagePlayers={() => setIsManagePlayersOpen(true)}
          onOpenModerationQueue={() => setIsModerationQueueOpen(true)}
          pendingSubmissionsCount={pendingSubmissionsCount}
        />
      )}

      {/* Moderator Action Toolbar (Conselho Moderador) */}
      {isModerator && !isAdmin && (
        <ModeratorToolbar
          onOpenModerationQueue={() => setIsModerationQueueOpen(true)}
          pendingSubmissionsCount={pendingSubmissionsCount}
        />
      )}

      {/* Connection Error Banner */}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-950/40 border border-red-800/80 text-xs text-red-200 flex items-center justify-between gap-2">
          <span>{error}</span>
        </div>
      )}

      {/* Live Presence List */}
      <PresenceList
        users={presenceList}
        currentUserId={currentUser?.id}
        collapsible={true}
      />

      {/* Mural do Jogador (Seções, Desafios, Status e Disponibilidade - FE-05) */}
      <ChallengeBoard
        roomCode={roomCode}
        currentUserId={currentUser?.id}
        currentUserRole={currentUser?.role}
        sections={sections}
        challenges={challenges}
        userStatus={userStatus}
        onRefresh={refreshChallenges}
        isAdmin={isAdmin}
        onOpenCreateSection={() => setIsCreateSectionOpen(true)}
        onOpenCreateChallenge={() => setIsCreateChallengeOpen(true)}
      />

      {/* Admin Modals */}
      <CreateSectionModal
        isOpen={isCreateSectionOpen}
        onClose={() => setIsCreateSectionOpen(false)}
        roomCode={roomCode}
        onSectionCreated={handleSectionCreated}
      />

      <CreateChallengeModal
        isOpen={isCreateChallengeOpen}
        onClose={() => setIsCreateChallengeOpen(false)}
        roomCode={roomCode}
        sections={sections}
        onChallengeCreated={handleChallengeCreated}
        onOpenCreateSection={() => setIsCreateSectionOpen(true)}
      />

      <ManagePlayersModal
        isOpen={isManagePlayersOpen}
        onClose={() => setIsManagePlayersOpen(false)}
        roomCode={roomCode}
        currentUserId={currentUser?.id}
        presenceUsers={presenceList}
      />

      {/* Tribunal de Moderação e Julgamento (FE-07) */}
      <ModerationQueueModal
        isOpen={isModerationQueueOpen}
        onClose={() => {
          setIsModerationQueueOpen(false);
          fetchPendingCount();
          refreshChallenges();
        }}
        roomCode={roomCode}
        currentUserRole={currentUser?.role}
        onJudged={() => {
          fetchPendingCount();
          refreshChallenges();
        }}
      />
    </div>
  );
}
