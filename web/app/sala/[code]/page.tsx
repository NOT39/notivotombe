'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useSocket, PresenceUser } from '@/lib/socket';
import { ConnectionBadge } from '@/components/room/ConnectionBadge';
import { PresenceList } from '@/components/room/PresenceList';
import { AdminToolbar } from '@/components/admin/AdminToolbar';
import { CreateSectionModal } from '@/components/admin/CreateSectionModal';
import { CreateChallengeModal } from '@/components/admin/CreateChallengeModal';
import { ManagePlayersModal } from '@/components/admin/ManagePlayersModal';
import { Section, Challenge, UserRole } from '@/types/database';
import {
  Flame,
  Copy,
  Check,
  ArrowLeft,
  Skull,
  ShieldCheck,
  Layers,
  Sparkles,
  Gift,
  Lock,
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
  const [challenges, setChallenges] = useState<Challenge[]>([]);

  // Modals state
  const [isCreateSectionOpen, setIsCreateSectionOpen] = useState(false);
  const [isCreateChallengeOpen, setIsCreateChallengeOpen] = useState(false);
  const [isManagePlayersOpen, setIsManagePlayersOpen] = useState(false);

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

  // Busca seções e desafios da sala
  useEffect(() => {
    if (!roomCode) return;

    fetch(`/api/rooms/${roomCode}/sections`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.sections) setSections(data.sections);
      })
      .catch(() => {});

    fetch(`/api/rooms/${roomCode}/challenges`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.challenges) setChallenges(data.challenges);
      })
      .catch(() => {});
  }, [roomCode]);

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
  };

  const handleChallengeCreated = (newCh: Challenge) => {
    setChallenges((prev) => [...prev, newCh]);
  };

  const isAdmin = currentUser?.role === 'admin';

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

      {/* Mural de Desafios ou Placeholder */}
      {challenges.length === 0 ? (
        <div className="p-6 rounded-2xl border border-dashed border-surface-border text-center space-y-2 bg-abyss/30">
          <Skull className="w-8 h-8 mx-auto text-gray-600 animate-pulse" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-gray-300">
            Mural dos Desafios em Preparação
          </h4>
          <p className="text-xs text-gray-500 max-w-xs mx-auto leading-relaxed">
            {isAdmin
              ? 'Você é o anfitrião! Utilize o Painel do Mestre acima para consagrar seções e criar os primeiros desafios da noite.'
              : 'O anfitrião está organizando os desafios da noite. Fique conectado para receber notificações em tempo real.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-300 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-ritual-flame" />
              <span>Desafios Decretados ({challenges.length})</span>
            </h3>
          </div>

          <div className="grid grid-cols-1 gap-3">
            {challenges.map((ch) => (
              <div
                key={ch.id}
                className="card-ritual p-4 space-y-2.5 border-surface-border hover:border-gray-600 transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-surface-elevated text-gray-400 border border-surface-border">
                      {ch.type === 'individual' ? 'Individual' : 'Coletivo'}
                    </span>
                    <h4 className="text-sm font-bold text-white pt-1">
                      {ch.title}
                    </h4>
                  </div>

                  {ch.status === 'locked' && (
                    <span className="text-[10px] text-amber-400 flex items-center gap-1 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30">
                      <Lock className="w-3 h-3" /> Em julgamento
                    </span>
                  )}
                </div>

                {ch.description && (
                  <p className="text-xs text-gray-400 leading-relaxed">
                    {ch.description}
                  </p>
                )}

                {ch.reward && (
                  <div className="flex items-center gap-1.5 text-xs text-ritual-gold font-medium pt-1">
                    <Gift className="w-3.5 h-3.5 text-ritual-gold shrink-0" />
                    <span>Recompensa: {ch.reward}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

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
    </div>
  );
}
