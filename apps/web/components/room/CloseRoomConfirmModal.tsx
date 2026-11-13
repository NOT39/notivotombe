'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileArchive,
  Loader2,
  RefreshCw,
  Skull,
  Trash2,
  X,
} from 'lucide-react';
import { formatBytes } from '@/lib/media-url';

interface MediaSummary {
  hasMedia: boolean;
  fileCount: number;
  totalBytes: number;
  missingFilesCount: number;
}

interface CloseRoomConfirmModalProps {
  isOpen: boolean;
  roomCode: string;
  onClose: () => void;
  onRoomPurged: () => void;
}

export const CloseRoomConfirmModal: React.FC<CloseRoomConfirmModalProps> = ({
  isOpen,
  roomCode,
  onClose,
  onRoomPurged,
}) => {
  const [summary, setSummary] = useState<MediaSummary | null>(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const [downloadStarted, setDownloadStarted] = useState(false);
  const [isPurging, setIsPurging] = useState(false);
  const [purgeError, setPurgeError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setSummary(null);
      setSummaryError(null);
      setDownloadStarted(false);
      setPurgeError(null);
      setIsPurging(false);
      return;
    }

    const controller = new AbortController();
    setIsLoadingSummary(true);
    setSummaryError(null);

    const encodedRoomCode = encodeURIComponent(roomCode);

    fetch(`/api/rooms/${encodedRoomCode}/media/summary`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            data.message ||
              data.error ||
              'Não foi possível verificar as mídias da câmara.',
          );
        }
        setSummary({
          hasMedia: Boolean(data.hasMedia),
          fileCount: Number(data.fileCount ?? 0),
          totalBytes: Number(data.totalBytes ?? 0),
          missingFilesCount: Number(data.missingFilesCount ?? 0),
        });
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setSummaryError(
          err instanceof Error
            ? err.message
            : 'Erro ao consultar o resumo de mídias.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingSummary(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [isOpen, roomCode, retryToken]);

  if (!isOpen) return null;

  const handleConfirmPurge = async () => {
    setIsPurging(true);
    setPurgeError(null);

    try {
      const encodedRoomCode = encodeURIComponent(roomCode);
      const res = await fetch(`/api/rooms/${encodedRoomCode}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setPurgeError(
          data.message ||
            data.error ||
            'Falha ao encerrar e expurgar a câmara.',
        );
        setIsPurging(false);
        return;
      }

      onRoomPurged();
    } catch {
      setPurgeError('Erro de conexão ao tentar encerrar a câmara.');
      setIsPurging(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="close-room-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-void/90 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div className="torn-dark-paper w-full max-w-lg border-2 border-intention-crimson shadow-2xl bg-void text-bone-aged overflow-hidden">
        {/* Cabeçalho */}
        <div className="torn-strip px-5 py-3.5 flex items-center justify-between gap-3 border-b border-intention-crimson/60">
          <div className="flex items-center gap-2.5">
            <Skull className="w-5 h-5 text-intention-arterial shrink-0" />
            <h3
              id="close-room-modal-title"
              className="font-ritual text-base font-bold text-bone-aged tracking-wide"
            >
              Encerrar e Expurgar Câmara
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isPurging}
            aria-label="Fechar modal"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center text-bone-muted hover:text-bone-aged disabled:opacity-40 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo */}
        <div className="p-5 space-y-4">
          {/* Aviso de ação irreversível */}
          <div className="p-3.5 bg-red-950/50 border border-red-800 space-y-1.5 text-xs">
            <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-intention-flesh">
              <AlertTriangle className="w-4 h-4 text-intention-arterial shrink-0" />
              <span>Ação Irreversível (Política D-06)</span>
            </div>
            <p className="text-bone-muted leading-relaxed">
              Ao confirmar, a câmara <strong className="text-bone-aged">{roomCode}</strong> será encerrada imediatamente. Todas as mídias, desafios, votos e registros de participantes serão apagados permanentemente do servidor.
            </p>
          </div>

          {/* Seção de Backup de Mídias */}
          <div className="p-4 bg-charcoal border border-intention-deep/60 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-bone-aged">
              <FileArchive className="w-4 h-4 text-intention-arterial shrink-0" />
              <span>Backup de Mídias Antes do Expurgo</span>
            </div>

            {isLoadingSummary && (
              <div className="flex items-center gap-2.5 py-2 text-xs text-bone-muted">
                <Loader2 className="w-4 h-4 animate-spin text-intention-arterial shrink-0" />
                <span>Verificando mídias submetidas na câmara...</span>
              </div>
            )}

            {!isLoadingSummary && summaryError && (
              <div className="p-3 bg-red-950/40 border border-red-800/80 space-y-2.5 text-xs">
                <p className="text-red-200">{summaryError}</p>
                <button
                  type="button"
                  onClick={() => setRetryToken((prev) => prev + 1)}
                  className="min-h-[44px] px-3.5 py-2 visceral-btn-secondary text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Tentar novamente</span>
                </button>
              </div>
            )}

            {!isLoadingSummary && !summaryError && summary && summary.hasMedia && summary.fileCount > 0 && (
              <div className="space-y-3">
                <div className="text-xs text-bone-aged space-y-1">
                  <p className="font-semibold">
                    {summary.fileCount} mídia(s) encontrada(s) •{' '}
                    <span className="font-mono text-intention-flesh">
                      {formatBytes(summary.totalBytes)}
                    </span>
                  </p>
                  {summary.missingFilesCount > 0 && (
                    <p className="text-[11px] text-bone-muted/80">
                      {summary.missingFilesCount} arquivo(s) ausente(s) do disco foram ignorado(s).
                    </p>
                  )}
                </div>

                <a
                  href={`/api/rooms/${encodeURIComponent(roomCode)}/media/download-all`}
                  download={`notivotombe-${roomCode}-midias.zip`}
                  onClick={() => setDownloadStarted(true)}
                  className="w-full min-h-[44px] py-2.5 px-4 visceral-btn text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Baixar Todas as Mídias (.zip)</span>
                </a>

                {downloadStarted && (
                  <div className="p-2.5 bg-emerald-950/40 border border-emerald-800/70 text-[11px] text-emerald-200 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      Download do arquivo .zip iniciado. Aguarde concluir antes de expurgar.
                    </span>
                  </div>
                )}
              </div>
            )}

            {!isLoadingSummary && !summaryError && summary && summary.fileCount === 0 && (
              <div className="p-3 bg-void/70 border border-intention-deep/40 text-xs text-bone-muted">
                Nenhuma mídia submetida encontrada nesta câmara para backup.
              </div>
            )}
          </div>

          {/* Erro inline no expurgo */}
          {purgeError && (
            <div className="p-3 bg-red-950/60 border border-red-800 text-xs text-red-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{purgeError}</span>
            </div>
          )}

          {/* Ações */}
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2 border-t border-intention-deep/40">
            <button
              type="button"
              onClick={onClose}
              disabled={isPurging}
              className="min-h-[44px] px-4 py-2.5 visceral-btn-secondary text-xs font-bold uppercase tracking-wider disabled:opacity-50"
            >
              Cancelar
            </button>

            <button
              type="button"
              onClick={handleConfirmPurge}
              disabled={isPurging}
              className="min-h-[44px] px-5 py-2.5 bg-red-900 hover:bg-red-800 border border-intention-crimson text-bone-aged text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition disabled:opacity-50"
            >
              {isPurging ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Expurgando...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4 text-intention-flesh shrink-0" />
                  <span>Confirmar e Expurgar Câmara</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
