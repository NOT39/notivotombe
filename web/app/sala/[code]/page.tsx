'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useSocket, PresenceUser } from '@/lib/socket';
import { ConnectionBadge, RoomClosedModal } from '@/components/room';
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
  const router = useRouter();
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

  // Room closure state (RF-24 / RF-26 / FL-04 / D-06)
  const [isRoomClosed, setIsRoomClosed] = useState(false);
  const [closureReason, setClosureReason] = useState<string | null>(null);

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
      .then((res) => {
        if (res.status === 410 || res.status === 404) {
          setIsRoomClosed(true);
          return null;
        }
        return res.ok ? res.json() : null;
      })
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
      .then((res) => {
        if (res.status === 410 || res.status === 404) {
          setIsRoomClosed(true);
          setClosureReason(
            res.status === 410
              ? 'Esta câmara ritual expirou após o ciclo de 24 horas e foi consumida pelas trevas (D-06).'
              : 'Esta câmara ritual foi purgada e não existe mais nos registros.',
          );
          return null;
        }
        return res.ok ? res.json() : null;
      })
      .then((data) => {
        if (data?.sections) setSections(data.sections);
      })
      .catch(() => {});
  }, [roomCode]);

  const refreshChallenges = useCallback(() => {
    if (!roomCode) return;
    fetch(`/api/rooms/${roomCode}/challenges`)
      .then((res) => {
        if (res.status === 410 || res.status === 404) {
          setIsRoomClosed(true);
          return null;
        }
        return res.ok ? res.json() : null;
      })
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
    onRoomClosed: (reason) => {
      setIsRoomClosed(true);
      if (reason) setClosureReason(reason);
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

  const handleCloseRoom = async () => {
    const confirmed = window.confirm(
      'Tem certeza de que deseja encerrar e expurgar esta câmara ritual agora? Todas as mídias, desafios e participantes serão permanentemente deletados do banco e disco conforme a política de privacidade (D-06).',
    );
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/rooms/${roomCode}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        router.push(`/sala/${roomCode}/encerrada`);
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || 'Falha ao encerrar a câmara ritual.');
      }
    } catch {
      alert('Erro de conexão ao encerrar a câmara.');
    }
  };

  return (
    <div className="flex flex-col gap-5 py-2">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-intention-deep/50 pb-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-bone-muted hover:text-bone-aged transition py-2 px-2 -ml-2 rounded-lg min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4 text-intention-arterial" />
          <span className="hidden sm:inline">Voltar ao Santuário</span>
        </Link>

        <div className="flex items-center gap-2">
          <ConnectionBadge status={status} />
        </div>
      </div>

      {/* Room Hero / Invite Bar (Torn Dark Paper) */}
      <div className="torn-dark-paper p-6 sm:p-8 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="px-3 py-1 bg-intention-blood/50 border-l-4 border-intention-crimson text-xs font-mono font-bold text-bone-aged">
              CÂMARA: {roomCode || '---'}
            </span>
          </div>

          <span className="text-[11px] text-bone-muted/80 flex items-center gap-1.5 font-mono">
            <ShieldCheck className="w-3.5 h-3.5 text-intention-arterial" />
            Salas sem atividade por 24h são purgadas
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-2 border-t border-intention-deep/40">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-bone-muted/80 font-bold">Invocação do Círculo:</p>
            <h1 className="font-ritual text-2xl sm:text-3xl text-bone-aged tracking-wide">
              {roomCode ? `Câmara ${roomCode}` : 'Santuário Ativo'}
            </h1>
          </div>

          <button
            type="button"
            onClick={handleCopyLink}
            className="visceral-btn min-h-[44px] py-2 px-4 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-400" />
                <span className="text-emerald-300 font-bold">Link Copiado!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>Copiar Selo de Convite</span>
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
          onCloseRoom={handleCloseRoom}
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
      {error && !isRoomClosed && (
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

      {/* Modal de Encerramento e Expurgo da Câmara (FE-08) */}
      <RoomClosedModal
        isOpen={isRoomClosed}
        roomCode={roomCode}
        reason={closureReason}
      />
    </div>
  );
}
