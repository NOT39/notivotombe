'use client';

import React, { useState } from 'react';
import { PendingSubmission } from '@/types/database';
import {
  CheckCircle2,
  XCircle,
  Camera,
  Eye,
  User,
  Users,
  Gift,
  Clock,
  Loader2,
  AlertTriangle,
  Play,
  Maximize2,
  Download,
} from 'lucide-react';
import { buildDownloadUrl } from '@/lib/media-url';

interface SubmissionCardProps {
  submission: PendingSubmission;
  roomCode: string;
  onApprove: (submissionId: string) => Promise<void>;
  onReject: (submissionId: string, reason?: string) => Promise<void>;
  isProcessing?: boolean;
}

export function SubmissionCard({
  submission,
  roomCode,
  onApprove,
  onReject,
  isProcessing = false,
}: SubmissionCardProps) {
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [isActing, setIsActing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const isIndividual = submission.challenge_type === 'individual';
  const isMedia = submission.proof_type === 'media';

  const isVideo =
    submission.media_path &&
    (/\.(mp4|webm|mov)$/i.test(submission.media_path) ||
      submission.media_path.includes('/video'));

  const handleApproveClick = async () => {
    setIsActing(true);
    setActionError(null);
    try {
      await onApprove(submission.id);
    } catch (err: any) {
      setActionError(err.message || 'Erro ao aprovar submissão.');
      setIsActing(false);
    }
  };

  const handleRejectClick = async () => {
    setIsActing(true);
    setActionError(null);
    try {
      await onReject(submission.id, rejectionReason.trim() || undefined);
    } catch (err: any) {
      setActionError(err.message || 'Erro ao rejeitar submissão.');
      setIsActing(false);
    }
  };

  const formattedDate = new Date(submission.created_at).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="card-ritual p-4.5 rounded-2xl border border-surface-border bg-surface/90 space-y-3.5 hover:border-gray-600 transition">
      {/* Cabeçalho do Card */}
      <div className="flex items-start justify-between gap-2 border-b border-surface-border/40 pb-2.5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-surface-elevated text-white border border-surface-border">
              <User className="w-3 h-3 text-ritual-flame" />
              {submission.username}
            </span>

            {submission.section_title && (
              <span className="text-[10px] text-gray-400 bg-void/50 px-2 py-0.5 rounded border border-surface-border">
                {submission.section_title}
              </span>
            )}

            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
                isIndividual
                  ? 'bg-ritual-shadow/40 text-ritual-flame border-ritual-blood/40'
                  : 'bg-indigo-950/40 text-indigo-300 border-indigo-800/40'
              }`}
            >
              {isIndividual ? 'Individual' : 'Coletivo'}
            </span>
          </div>

          <h4 className="text-sm font-bold text-white tracking-wide pt-0.5">
            {submission.challenge_title}
          </h4>
        </div>

        <div className="flex flex-col items-end gap-1 shrink-0">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
              isMedia
                ? 'bg-ritual-amber/10 text-ritual-amber border-ritual-amber/30'
                : 'bg-indigo-950/80 text-indigo-300 border-indigo-700/60'
            }`}
          >
            {isMedia ? <Camera className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
            {isMedia ? 'Mídia' : 'Presencial'}
          </span>

          <span className="text-[10px] text-gray-500 flex items-center gap-1">
            <Clock className="w-3 h-3" />
            {formattedDate}
          </span>
        </div>
      </div>

      {/* Recompensa Decretada */}
      {submission.challenge_reward && (
        <div className="flex items-center gap-1.5 text-xs text-ritual-gold font-medium bg-void/40 p-2 rounded-xl border border-surface-border/40">
          <Gift className="w-3.5 h-3.5 text-ritual-gold shrink-0" />
          <span className="truncate">
            Recompensa: {submission.challenge_reward}
          </span>
        </div>
      )}

      {/* Renderização de Mídia (Foto ou Vídeo com Streaming) */}
      {isMedia && submission.media_path && (
        <div className="space-y-2">
          <div className="rounded-xl overflow-hidden bg-black/60 border border-surface-border max-h-72 flex items-center justify-center relative group">
            {isVideo ? (
              <video
                src={submission.media_path}
                controls
                playsInline
                preload="metadata"
                className="max-h-72 w-full object-contain rounded-lg"
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={submission.media_path}
                alt={`Comprovação de ${submission.username}`}
                className="max-h-72 w-full object-contain rounded-lg"
              />
            )}
          </div>

          <a
            href={buildDownloadUrl(submission.media_path)}
            download
            className="w-full min-h-[40px] py-2 px-3 visceral-btn-secondary text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition"
          >
            <Download className="w-3.5 h-3.5 text-intention-arterial shrink-0" />
            <span>Baixar Prova</span>
          </a>
        </div>
      )}

      {/* Aviso de Comprovação Presencial */}
      {!isMedia && (
        <div className="p-3.5 rounded-xl bg-indigo-950/30 border border-indigo-900/50 space-y-1 text-xs">
          <div className="flex items-center gap-1.5 text-indigo-300 font-bold">
            <Eye className="w-4 h-4 text-indigo-400" />
            <span>Julgamento Presencial Solicitado</span>
          </div>
          <p className="text-gray-400 text-[11px] leading-relaxed">
            O participante solicita que a moderação avalie o cumprimento desta provação ao vivo no salão!
          </p>
        </div>
      )}

      {/* Comentário do Participante */}
      {submission.description && (
        <div className="p-2.5 rounded-xl bg-void/50 border border-surface-border/50 text-xs text-gray-300 space-y-0.5">
          <span className="text-[10px] text-gray-500 uppercase tracking-wider font-semibold block">
            Comentário do Iniciado:
          </span>
          <p className="italic leading-snug">&quot;{submission.description}&quot;</p>
        </div>
      )}

      {/* Alerta de Erro de Ação */}
      {actionError && (
        <div className="p-2.5 rounded-xl bg-red-950/60 border border-red-800 text-xs text-red-200 flex items-start gap-1.5">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Formulário de Motivo de Rejeição */}
      {showRejectForm && (
        <div className="p-3 rounded-xl bg-rose-950/20 border border-rose-900/50 space-y-2 text-xs animate-in fade-in">
          <label className="block font-semibold text-rose-200">
            Motivo da Reprovação (Opcional):
          </label>
          <textarea
            rows={2}
            maxLength={300}
            placeholder="Ex: Não cumpriu o tempo regulamentar / Prova inconclusiva..."
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
            disabled={isActing || isProcessing}
            className="w-full p-2 text-xs rounded-xl bg-void border border-rose-900/60 text-white placeholder-gray-500 focus:outline-none focus:border-rose-500 resize-none"
          />
          <div className="flex items-center justify-between text-[10px] text-gray-400">
            <span>Regra D-03: O participante ficará bloqueado neste desafio.</span>
            <span>{rejectionReason.length}/300</span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setShowRejectForm(false);
                setRejectionReason('');
              }}
              disabled={isActing || isProcessing}
              className="min-h-[44px] px-3 py-2 rounded-lg text-gray-400 hover:text-white transition flex items-center justify-center"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleRejectClick}
              disabled={isActing || isProcessing}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center justify-center gap-1.5 transition"
            >
              {isActing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <XCircle className="w-3.5 h-3.5" />
              )}
              <span>Confirmar Reprovação (D-03)</span>
            </button>
          </div>
        </div>
      )}

      {/* Botões Principais de Julgamento */}
      {!showRejectForm && (
        <div className="flex items-center gap-3 pt-2">
          <button
            type="button"
            onClick={handleApproveClick}
            disabled={isActing || isProcessing}
            className="flex-1 min-h-[44px] py-2.5 px-3 visceral-btn text-xs font-bold uppercase tracking-wider transition flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {isActing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            <span>Consagrar Provação</span>
          </button>

          <button
            type="button"
            onClick={() => setShowRejectForm(true)}
            disabled={isActing || isProcessing}
            className="flex-1 min-h-[44px] py-2.5 px-3 visceral-btn-secondary text-xs font-bold uppercase tracking-wider transition flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <XCircle className="w-3.5 h-3.5 text-intention-crimson" />
            <span>Recusar Oferenda</span>
          </button>
        </div>
      )}
    </div>
  );
}
