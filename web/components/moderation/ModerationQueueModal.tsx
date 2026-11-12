'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { PendingSubmission, UserRole } from '@/types/database';
import { SubmissionCard } from './SubmissionCard';
import { BlockedUsersModal } from './BlockedUsersModal';
import {
  X,
  ShieldCheck,
  RotateCw,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Sparkles,
  ShieldAlert,
} from 'lucide-react';

interface ModerationQueueModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomCode: string;
  currentUserRole?: UserRole;
  onJudged?: () => void;
}

export function ModerationQueueModal({
  isOpen,
  onClose,
  roomCode,
  currentUserRole,
  onJudged,
}: ModerationQueueModalProps) {
  const [submissions, setSubmissions] = useState<PendingSubmission[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [isBlockedModalOpen, setIsBlockedModalOpen] = useState(false);

  const isAdmin = currentUserRole === 'admin';

  const fetchPendingSubmissions = useCallback(async () => {
    if (!roomCode) return;
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const res = await fetch(`/api/rooms/${roomCode}/submissions/pending`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Erro ao carregar fila de moderação.');
      }
      const data = await res.json();
      setSubmissions(data.submissions || []);
    } catch (err: any) {
      setErrorMessage(err.message || 'Falha ao buscar submissões.');
    } finally {
      setIsLoading(false);
    }
  }, [roomCode]);

  useEffect(() => {
    if (isOpen) {
      fetchPendingSubmissions();
      setSuccessToast(null);
      setErrorMessage(null);
    }
  }, [isOpen, fetchPendingSubmissions]);

  const handleApprove = async (submissionId: string) => {
    const res = await fetch(
      `/api/rooms/${roomCode}/submissions/${submissionId}/judge`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approve' }),
      },
    );

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || 'Erro ao aprovar submissão.');
    }

    setSuccessToast('Submissão aprovada com sucesso! O desafio foi consagrado.');
    setSubmissions((prev) => prev.filter((s) => s.id !== submissionId));
    if (onJudged) onJudged();
  };

  const handleReject = async (submissionId: string, rejectionReason?: string) => {
    const res = await fetch(
      `/api/rooms/${roomCode}/submissions/${submissionId}/judge`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reject',
          rejectionReason: rejectionReason || undefined,
        }),
      },
    );

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || 'Erro ao reprovar submissão.');
    }

    setSuccessToast(
      'Submissão reprovada. O participante foi bloqueado neste desafio conforme Regra D-03.',
    );
    setSubmissions((prev) => prev.filter((s) => s.id !== submissionId));
    if (onJudged) onJudged();
  };

  if (!isOpen) return null;

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-void/85 backdrop-blur-md animate-in fade-in duration-200"
      >
        <div className="card-ritual w-full max-w-2xl p-5 sm:p-6 rounded-2xl border border-surface-border bg-abyss shadow-2xl space-y-4 max-h-[92vh] flex flex-col">
          {/* Cabeçalho */}
          <div className="flex items-start justify-between gap-3 border-b border-surface-border/50 pb-3 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-ritual-crimson/20 border border-ritual-crimson/30 flex items-center justify-center text-ritual-flame">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-white tracking-wide">
                    Tribunal de Julgamento Ritual
                  </h3>
                  <span className="text-[10px] text-gray-400 bg-void/60 px-2 py-0.5 rounded font-semibold border border-surface-border">
                    {isAdmin ? 'Mestre / Admin' : 'Conselho Moderador'}
                  </span>
                </div>
                <p className="text-xs text-gray-400">
                  Avalie e julgue as comprovações submetidas pelos participantes
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={fetchPendingSubmissions}
                disabled={isLoading}
                className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-gray-400 hover:text-white hover:bg-surface-elevated transition disabled:opacity-50"
                title="Atualizar fila"
              >
                <RotateCw
                  className={`w-4 h-4 ${isLoading ? 'animate-spin text-ritual-flame' : ''}`}
                />
              </button>

              <button
                onClick={onClose}
                className="p-2 -mr-1 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-gray-400 hover:text-white hover:bg-surface-elevated transition"
                aria-label="Fechar tribunal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Barra de Ação Superior (Admin Clemency Shortcut) */}
          {isAdmin && (
            <div className="p-2.5 rounded-xl bg-surface-elevated/70 border border-surface-border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs shrink-0">
              <div className="flex items-center gap-2 text-gray-300">
                <ShieldAlert className="w-4 h-4 text-ritual-gold shrink-0" />
                <span>Gestão de Participantes Bloqueados por Reprovação (D-03)</span>
              </div>
              <button
                type="button"
                onClick={() => setIsBlockedModalOpen(true)}
                className="min-h-[44px] py-2 px-3 rounded-lg bg-surface hover:bg-surface-border text-ritual-gold border border-ritual-gold/30 hover:border-ritual-gold/60 text-xs font-semibold transition flex items-center justify-center shrink-0"
              >
                Painel de Clemência
              </button>
            </div>
          )}

          {/* Mensagens de Alerta e Notificações */}
          {errorMessage && (
            <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-xs text-red-200 flex items-start gap-2 shrink-0">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span className="leading-snug">{errorMessage}</span>
            </div>
          )}

          {successToast && (
            <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-800 text-xs text-emerald-200 flex items-start gap-2 shrink-0 animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span className="leading-snug font-semibold">{successToast}</span>
            </div>
          )}

          {/* Fila de Submissões */}
          <div className="space-y-3.5 overflow-y-auto pr-1 flex-1">
            {isLoading && submissions.length === 0 ? (
              <div className="p-12 text-center text-gray-400 text-xs flex flex-col items-center gap-2.5">
                <Loader2 className="w-7 h-7 animate-spin text-ritual-flame" />
                <span>Consultando rituais pendentes na câmara...</span>
              </div>
            ) : submissions.length === 0 ? (
              <div className="p-10 rounded-2xl border border-dashed border-surface-border text-center space-y-2 bg-void/30">
                <Sparkles className="w-9 h-9 mx-auto text-gray-600 animate-pulse" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-300">
                  Fila de Moderação Vazia
                </h4>
                <p className="text-xs text-gray-500 max-w-sm mx-auto leading-relaxed">
                  Não há submissões aguardando julgamento no momento. Novas provas enviadas por iniciados aparecerão aqui em tempo real.
                </p>
              </div>
            ) : (
              submissions.map((sub) => (
                <SubmissionCard
                  key={sub.id}
                  submission={sub}
                  roomCode={roomCode}
                  onApprove={handleApprove}
                  onReject={handleReject}
                />
              ))
            )}
          </div>

          {/* Rodapé */}
          <div className="flex items-center justify-between pt-3 border-t border-surface-border/50 text-[11px] text-gray-400 shrink-0">
            <span className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-ritual-flame" />
              <span>
                {submissions.length}{' '}
                {submissions.length === 1
                  ? 'prova aguardando veredito'
                  : 'provas aguardando veredito'}
              </span>
            </span>

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-xl bg-surface-elevated hover:bg-surface-border text-xs font-semibold text-white transition"
            >
              Concluir Sessão
            </button>
          </div>
        </div>
      </div>

      {/* Modal Exclusivo de Clemência para Administradores (D-03) */}
      {isAdmin && (
        <BlockedUsersModal
          isOpen={isBlockedModalOpen}
          onClose={() => setIsBlockedModalOpen(false)}
          roomCode={roomCode}
          onUserUnlocked={() => {
            if (onJudged) onJudged();
          }}
        />
      )}
    </>
  );
}
