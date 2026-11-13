'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useSocket, PresenceUser } from '@/lib/socket';
import { ConnectionBadge, RoomClosedModal } from '@/components/room';
import { ChallengeBoard, ProofSubmissionModal, RedemptionScrollModal, ApprovedSubmissionReward } from '@/components/challenges';
import { SacrificeTablePanel } from '@/components/moderation';
import {
  Section,
  ChallengeWithDetails,
  PendingSubmission,
  UserRole,
  UserChallengeStatus,
} from '@/types/database';
import {
  Copy,
  Check,
  ArrowLeft,
  ShieldCheck,
  Users,
  Crown,
  Shield,
  User,
  Award,
  ScrollText,
  Skull,
  Trash2,
} from 'lucide-react';

interface RoomMember {
  id: string;
  username: string;
  role: UserRole;
  status: 'active' | 'blocked';
  created_at: string;
}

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
  const [myApprovedSubmissions, setMyApprovedSubmissions] = useState<
    ApprovedSubmissionReward[]
  >([]);
  const [pendingSubmissions, setPendingSubmissions] = useState<
    PendingSubmission[]
  >([]);
  const [roomMembers, setRoomMembers] = useState<RoomMember[]>([]);

  // Modais mínimos essenciais
  const [activeSubmissionChallenge, setActiveSubmissionChallenge] =
    useState<ChallengeWithDetails | null>(null);
  const [activeRedemptionSubmission, setActiveRedemptionSubmission] =
    useState<ApprovedSubmissionReward | null>(null);

  // Room closure state (RF-24 / RF-26 / FL-04 / D-06)
  const [isRoomClosed, setIsRoomClosed] = useState(false);
  const [closureReason, setClosureReason] = useState<string | null>(null);

  // Busca dados da sessão autenticada (se existir)
  const fetchAuthMe = useCallback(() => {
    fetch('/api/auth/me')
      .then((res) => {
        if (res.status === 401 && roomCode) {
          router.push(`/entrar/${roomCode}`);
          return null;
        }
        return res.ok ? res.json() : null;
      })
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
  }, [roomCode, router]);

  useEffect(() => {
    fetchAuthMe();
  }, [fetchAuthMe]);

  // Papel efetivo em tempo real cruzando a sessão com a lista atual de membros da câmara
  const effectiveRole: UserRole = useMemo(() => {
    if (!currentUser) return 'player';
    const member = roomMembers.find((m) => m.id === currentUser.id);
    return (member?.role as UserRole) || currentUser.role || 'player';
  }, [currentUser, roomMembers]);

  const isAdmin = effectiveRole === 'admin';
  const isModerator = effectiveRole === 'moderator';
  const canModerate = isAdmin || isModerator;

  // Busca lista de participantes da câmara
  const fetchMembers = useCallback(() => {
    if (!roomCode) return;
    fetch(`/api/rooms/${roomCode}/users`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.users) {
          setRoomMembers(data.users);
        }
      })
      .catch(() => {});
  }, [roomCode]);

  // Busca submissões pendentes para moderadores e administradores
  const fetchPendingSubmissions = useCallback(() => {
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
          setPendingSubmissions(data.submissions);
        }
      })
      .catch(() => {});
  }, [roomCode, canModerate]);

  // Busca seções da sala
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

  // Busca desafios e status da câmara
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
        if (data?.myApprovedSubmissions) {
          setMyApprovedSubmissions(data.myApprovedSubmissions);
        }
      })
      .catch(() => {});
  }, [roomCode]);

  // Recarregamento geral de todos os dados da sala
  const refreshAllState = useCallback(() => {
    fetchAuthMe();
    refreshSections();
    refreshChallenges();
    fetchMembers();
    fetchPendingSubmissions();
  }, [fetchAuthMe, refreshSections, refreshChallenges, fetchMembers, fetchPendingSubmissions]);

  useEffect(() => {
    refreshAllState();
  }, [refreshAllState]);

  // Polling suave a cada 7 segundos para redundância contra qualquer oscilação
  useEffect(() => {
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && !document.hidden) {
        refreshAllState();
      }
    }, 7000);
    return () => clearInterval(timer);
  }, [refreshAllState]);

  // Conexão WebSocket com sincronização imediata em tempo real
  const { status, error, presenceList, emitStateChange } = useSocket(roomCode, {
    onPlayerJoined: () => {
      fetchMembers();
    },
    onPlayerLeft: () => {
      fetchMembers();
    },
    onStateUpdate: () => {
      refreshAllState();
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

  const handlePromoteToModerator = async (targetUser: RoomMember) => {
    const ok = window.confirm(
      `Deseja promover o iniciado "${targetUser.username}" a Moderador/Carrasco? Ele deixará de competir como jogador.`,
    );
    if (!ok) return;

    try {
      const res = await fetch(
        `/api/rooms/${roomCode}/users/${targetUser.id}/role`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: 'moderator' }),
        },
      );
      if (res.ok) {
        emitStateChange({ type: 'member:promoted', userId: targetUser.id });
        refreshAllState();
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || 'Falha ao promover usuário.');
      }
    } catch {
      alert('Erro de conexão ao alterar papel do usuário.');
    }
  };

  const handleDemoteModerator = async (targetUser: RoomMember) => {
    const ok = window.confirm(
      `Deseja remover o papel de moderador de "${targetUser.username}" e retorná-lo a Iniciado?`,
    );
    if (!ok) return;

    try {
      const res = await fetch(
        `/api/rooms/${roomCode}/users/${targetUser.id}/role`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: 'player' }),
        },
      );
      if (res.ok) {
        emitStateChange({ type: 'member:demoted', userId: targetUser.id });
        refreshAllState();
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || 'Falha ao alterar papel do moderador.');
      }
    } catch {
      alert('Erro de conexão.');
    }
  };

  const handleDeleteChallenge = async (challengeId: string) => {
    const ok = window.confirm('Deseja realmente remover este desafio?');
    if (!ok) return;

    try {
      const res = await fetch(`/api/rooms/${roomCode}/challenges/${challengeId}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        emitStateChange({ type: 'challenge:updated', challengeId, action: 'deleted' });
        refreshChallenges();
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || 'Falha ao excluir desafio.');
      }
    } catch {
      alert('Erro ao excluir desafio.');
    }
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
        emitStateChange({ type: 'room:closed' });
        router.push(`/sala/${roomCode}/encerrada`);
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || 'Falha ao encerrar a câmara ritual.');
      }
    } catch {
      alert('Erro de conexão ao encerrar a câmara.');
    }
  };

  // Separação de membros por papel para o painel lateral
  const admins = roomMembers.filter((m) => m.role === 'admin');
  const moderators = roomMembers.filter((m) => m.role === 'moderator');
  const players = roomMembers.filter((m) => m.role === 'player');

  return (
    <div className="flex flex-col gap-6 py-2">
      {/* Top Bar de Navegação e Conexão */}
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

      {/* Hero / Header da Câmara Ritual (Torn Dark Paper) */}
      <div className="torn-dark-paper p-6 sm:p-7 space-y-4 shadow-[0_10px_30px_rgba(0,0,0,0.85)]">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="px-3 py-1 bg-intention-blood/50 border-l-4 border-intention-crimson text-xs font-mono font-bold text-bone-aged">
              CÂMARA: {roomCode || '---'}
            </span>
            {currentUser && (
              <span className="px-2.5 py-0.5 bg-intention-blood/60 border border-intention-crimson text-[11px] font-bold uppercase text-bone-aged">
                {effectiveRole === 'admin'
                  ? 'Mestre / Admin'
                  : effectiveRole === 'moderator'
                    ? 'Carrasco / Moderador'
                    : 'Iniciado / Jogador'}
              </span>
            )}
          </div>

          <span className="text-[11px] text-bone-muted/80 flex items-center gap-1.5 font-mono">
            <ShieldCheck className="w-3.5 h-3.5 text-intention-arterial" />
            Salas sem atividade por 24h são purgadas
          </span>
        </div>

        {/* Notificação explicativa de papel (FE-09) */}
        {isModerator && (
          <div className="px-3.5 py-2 bg-intention-deep/30 border-l-2 border-intention-flesh text-xs text-intention-flesh font-semibold">
            Você atua como Moderador nesta sala e não participa como jogador. Seus desafios são restritos à avaliação e moderação.
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-2 border-t border-intention-deep/40">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-bone-muted/80 font-bold">
              Invocação do Círculo:
            </p>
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

      {/* Banner de Erro de Conexão */}
      {error && !isRoomClosed && (
        <div className="p-3.5 rounded-xl bg-red-950/40 border border-red-800/80 text-xs text-red-200 flex items-center justify-between gap-2">
          <span>{error}</span>
        </div>
      )}

      {/* DISPOSIÇÃO PRINCIPAL EM 2 COLUNAS (1:1 COM PROJETO DE REFERÊNCIA) */}
      <main className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* COLUNA PRINCIPAL (Desafios, Moderação e Recompensas) */}
        <div className="lg:col-span-8 space-y-8">
          {/* 1. PAINEL DE MODERAÇÃO E ARQUITETO INLINE (Visível para Admin e Moderadores) */}
          {canModerate && (
            <SacrificeTablePanel
              roomCode={roomCode}
              currentUserRole={effectiveRole}
              sections={sections}
              challenges={challenges}
              pendingSubmissions={pendingSubmissions}
              onRefresh={refreshAllState}
              onEmitStateChange={emitStateChange}
            />
          )}

          {/* 2. RECOMPENSAS LIBERADAS DO JOGADOR (Torn Parchment Manchado de Sangue) */}
          {effectiveRole === 'player' && myApprovedSubmissions.length > 0 && (
            <section className="torn-parchment-blood p-6 space-y-4">
              <div className="flex items-center gap-2.5 border-b border-[#1c0b0b]/30 pb-3">
                <ScrollText className="w-6 h-6 text-[#7f1d1d]" />
                <div>
                  <h2 className="font-ritual text-lg text-[#1c0b0b] font-bold">
                    Suas Recompensas Liberadas ({myApprovedSubmissions.length})
                  </h2>
                  <p className="text-xs text-[#1c0b0b]/80 font-medium">
                    Apresente o comprovante ao Administrador da sala para retirar sua recompensa.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {myApprovedSubmissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="p-4 bg-black/10 border border-[#1c0b0b]/40 flex items-center justify-between gap-3"
                  >
                    <div>
                      <h3 className="font-ritual text-sm font-bold text-[#1c0b0b]">
                        {sub.challenge_title}
                      </h3>
                      <p className="text-xs text-[#1c0b0b]/85 line-clamp-1 mt-0.5">
                        {sub.reward_decree}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveRedemptionSubmission(sub)}
                      className="px-3 py-2 visceral-btn text-[11px] font-bold uppercase tracking-wider shrink-0 flex items-center gap-1.5"
                    >
                      <Award className="w-3.5 h-3.5" />
                      Ver
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 3. MURAL DE PROVAÇÕES E SEÇÕES (Disposição Sucinta em Grid de 2 Colunas) */}
          <ChallengeBoard
            roomCode={roomCode}
            currentUserId={currentUser?.id}
            currentUserRole={effectiveRole}
            sections={sections}
            challenges={challenges}
            userStatus={userStatus}
            onRefresh={refreshAllState}
            isAdmin={isAdmin}
            onSubmitProofClick={(ch) => {
              setActiveSubmissionChallenge(ch);
            }}
            onDeleteChallenge={isAdmin ? handleDeleteChallenge : undefined}
            onViewReward={(ch) => {
              const approvedSub = myApprovedSubmissions.find(
                (s) => s.challenge_id === ch.id,
              );
              if (approvedSub) {
                setActiveRedemptionSubmission(approvedSub);
              } else if (ch.reward) {
                setActiveRedemptionSubmission({
                  id: ch.id,
                  challenge_id: ch.id,
                  proof_type: 'media',
                  challenge_title: ch.title,
                  reward_decree: ch.reward,
                });
              }
            }}
          />
        </div>

        {/* COLUNA LATERAL: LISTA DE PARTICIPANTES (1:1 COM REFERÊNCIA) */}
        <aside className="lg:col-span-4 torn-dark-paper overflow-hidden space-y-4">
          <div className="torn-strip px-5 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-bone-aged" />
              <h2 className="font-ritual text-base text-bone-aged tracking-wider">
                Participantes ({roomMembers.length})
              </h2>
            </div>
            <span className="text-[10px] font-mono uppercase text-bone-muted/80 font-bold">
              {presenceList.length} Online
            </span>
          </div>

          <div className="p-5 space-y-5">
            {/* Grupo Administrador */}
            <div className="space-y-2">
              <h3 className="text-[11px] font-bold uppercase tracking-widest text-bone-aged/80 flex items-center gap-1.5">
                <Crown className="w-3.5 h-3.5 text-intention-crimson" />
                <span>Administrador ({admins.length})</span>
              </h3>
              <div className="space-y-1.5">
                {admins.map((admin) => (
                  <div
                    key={admin.id}
                    className="px-3.5 py-2.5 bg-void/85 border-l-4 border-intention-crimson flex items-center justify-between text-xs"
                  >
                    <span className="font-bold text-bone-aged">
                      {admin.username}
                    </span>
                    <span className="text-[10px] uppercase tracking-wider text-bone-muted/70 font-mono">
                      Mestre
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Grupo Moderadores */}
            <div className="space-y-2">
              <h3 className="text-[11px] font-bold uppercase tracking-widest text-bone-aged/80 flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-intention-flesh" />
                <span>Moderadores ({moderators.length})</span>
              </h3>
              {moderators.length === 0 ? (
                <p className="text-xs text-bone-muted/50 italic px-1">
                  Nenhum moderador promovido.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {moderators.map((mod) => (
                    <div
                      key={mod.id}
                      className="px-3.5 py-2.5 bg-void/85 border-l-4 border-intention-flesh flex items-center justify-between text-xs"
                    >
                      <span className="font-semibold text-bone-aged">
                        {mod.username}
                      </span>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleDemoteModerator(mod)}
                          className="px-2.5 py-1 visceral-btn-secondary text-[10px] font-bold uppercase tracking-wider"
                        >
                          Remover
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Grupo Jogadores */}
            <div className="space-y-2">
              <h3 className="text-[11px] font-bold uppercase tracking-widest text-bone-aged/80 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-bone-muted" />
                <span>Jogadores ({players.length})</span>
              </h3>
              {players.length === 0 ? (
                <p className="text-xs text-bone-muted/50 italic px-1">
                  Nenhum jogador na sala ainda.
                </p>
              ) : (
                <div className="space-y-2">
                  {players.map((player) => (
                    <div
                      key={player.id}
                      className="px-3.5 py-2.5 bg-void/85 border border-intention-deep/50 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-medium text-bone-aged truncate">
                        {player.username}
                      </span>

                      {isAdmin ? (
                        <button
                          type="button"
                          onClick={() => handlePromoteToModerator(player)}
                          title="Ao promover a moderador, este participante deixará de competir como jogador"
                          className="px-2.5 py-1 visceral-btn-secondary text-[10px] font-bold uppercase tracking-wider shrink-0"
                        >
                          Tornar Moderador
                        </button>
                      ) : (
                        <span className="text-[10px] uppercase tracking-wider text-bone-muted/60 font-mono">
                          Jogador
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {isAdmin && players.length > 0 && (
              <p className="text-[11px] text-bone-muted/60 leading-relaxed pt-2 border-t border-intention-deep/40 font-mono">
                * Ao promover um jogador a <strong>Moderador</strong>, ele passa a aprovar ou rejeitar desafios e deixa de competir na sala.
              </p>
            )}

            {/* Ação de Expurgo Imediato da Câmara para o Admin */}
            {isAdmin && (
              <div className="pt-4 border-t border-intention-deep/50">
                <button
                  type="button"
                  onClick={handleCloseRoom}
                  className="w-full py-2.5 px-3 bg-red-950/60 hover:bg-red-900 border border-red-800 text-bone-aged text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition"
                >
                  <Trash2 className="w-4 h-4 text-intention-arterial" />
                  <span>Encerrar e Expurgar Câmara</span>
                </button>
              </div>
            )}
          </div>
        </aside>
      </main>

      {/* Modal de Envio de Provas */}
      {activeSubmissionChallenge && (
        <ProofSubmissionModal
          challenge={activeSubmissionChallenge}
          roomCode={roomCode}
          isOpen={Boolean(activeSubmissionChallenge)}
          onClose={() => setActiveSubmissionChallenge(null)}
          onSubmissionSuccess={() => {
            setActiveSubmissionChallenge(null);
            emitStateChange({ type: 'submission:created' });
            refreshAllState();
          }}
        />
      )}

      {/* Modal de Comprovante de Recompensa (Torn Parchment) */}
      {activeRedemptionSubmission && (
        <RedemptionScrollModal
          submission={activeRedemptionSubmission}
          onClose={() => setActiveRedemptionSubmission(null)}
        />
      )}

      {/* Modal de Encerramento e Expurgo da Câmara (FE-08) */}
      <RoomClosedModal
        isOpen={isRoomClosed}
        roomCode={roomCode}
        reason={closureReason}
      />
    </div>
  );
}
