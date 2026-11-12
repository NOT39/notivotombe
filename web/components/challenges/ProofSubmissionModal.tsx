'use client';

import React, { useState, useRef, useEffect } from 'react';
import { ChallengeWithDetails, ProofType } from '@/types/database';
import {
  X,
  Upload,
  Camera,
  Video,
  FileCheck,
  Eye,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Flame,
  Users,
  User,
  Gift,
  Trash2,
} from 'lucide-react';

interface ProofSubmissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomCode: string;
  challenge: ChallengeWithDetails | null;
  onSubmissionSuccess?: (submission: any) => void;
}

const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm'];

export function ProofSubmissionModal({
  isOpen,
  onClose,
  roomCode,
  challenge,
  onSubmissionSuccess,
}: ProofSubmissionModalProps) {
  const [proofType, setProofType] = useState<ProofType>('media');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [description, setDescription] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadPhase, setUploadPhase] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Limpa estados ao abrir/fechar o modal
  useEffect(() => {
    if (isOpen) {
      setProofType('media');
      setSelectedFile(null);
      setPreviewUrl(null);
      setDescription('');
      setIsSubmitting(false);
      setUploadProgress(null);
      setUploadPhase(null);
      setErrorMessage(null);
      setSuccessMessage(null);
    }
  }, [isOpen, challenge?.id]);

  // Limpa Object URL ao desmontar ou trocar de arquivo
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  if (!isOpen || !challenge) return null;

  const isIndividual = challenge.type === 'individual';

  // Validação do arquivo selecionado no cliente
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMessage(null);
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    const isImage = ALLOWED_IMAGE_TYPES.includes(file.type);
    const isVideo = ALLOWED_VIDEO_TYPES.includes(file.type);

    if (!isImage && !isVideo) {
      setErrorMessage(
        'Formato não permitido. Selecione imagem (JPEG, PNG, WebP) ou vídeo (MP4, WebM).',
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (isImage && file.size > MAX_PHOTO_BYTES) {
      setErrorMessage(
        `A foto excede o limite de 5 MB (tamanho atual: ${(file.size / (1024 * 1024)).toFixed(1)} MB).`,
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (isVideo && file.size > MAX_VIDEO_BYTES) {
      setErrorMessage(
        `O vídeo excede o limite de 50 MB (tamanho atual: ${(file.size / (1024 * 1024)).toFixed(1)} MB).`,
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleRemoveFile = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(null);
    setPreviewUrl(null);
    setErrorMessage(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Upload com rastreamento real de progresso via XMLHttpRequest
  const uploadFileWithProgress = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const formData = new FormData();
      formData.append('file', file);

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const percent = Math.round((event.loaded / event.total) * 100);
          setUploadProgress(percent);
          if (percent < 100) {
            setUploadPhase(`Transmitindo mídia (${percent}%)...`);
          } else {
            setUploadPhase('Processando e validando assinatura digital...');
          }
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const data = JSON.parse(xhr.responseText);
            if (data.media_path) {
              resolve(data.media_path);
            } else {
              reject(new Error('Resposta de upload inválida do servidor.'));
            }
          } catch {
            reject(new Error('Falha ao processar resposta do upload.'));
          }
        } else {
          try {
            const data = JSON.parse(xhr.responseText);
            reject(new Error(data.error || `Erro de upload: HTTP ${xhr.status}`));
          } catch {
            reject(new Error(`Falha no upload (HTTP ${xhr.status}).`));
          }
        }
      };

      xhr.onerror = () => {
        reject(new Error('Erro de conexão durante o upload da mídia.'));
      };

      xhr.open('POST', `/api/rooms/${roomCode}/upload`);
      xhr.send(formData);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (proofType === 'media' && !selectedFile) {
      setErrorMessage('Por favor, selecione uma foto ou vídeo para comprovar o desafio.');
      return;
    }

    setIsSubmitting(true);

    try {
      let mediaPath: string | null = null;

      // 1. Se for comprovação por mídia, realiza o upload com barra de progresso
      if (proofType === 'media' && selectedFile) {
        setUploadProgress(0);
        setUploadPhase('Iniciando envio seguro da prova...');
        mediaPath = await uploadFileWithProgress(selectedFile);
      }

      // 2. Registro da submissão na câmara
      setUploadPhase('Registrando submissão para moderação...');
      const subRes = await fetch(
        `/api/rooms/${roomCode}/challenges/${challenge.id}/submissions`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            proofType,
            mediaPath,
            description: description.trim() || undefined,
          }),
        },
      );

      const subData = await subRes.json();

      if (!subRes.ok) {
        throw new Error(subData.error || 'Erro ao registrar submissão de prova.');
      }

      setSuccessMessage(
        proofType === 'media'
          ? 'Mídia enviada com sucesso! Aguarde o julgamento dos mestres.'
          : 'Chamada presencial solicitada! O moderador virá avaliar seu ritual.',
      );

      if (onSubmissionSuccess) {
        onSubmissionSuccess(subData.submission);
      }

      // Fecha o modal após confirmação visual
      setTimeout(() => {
        onClose();
      }, 1400);
    } catch (err: any) {
      setErrorMessage(err.message || 'Erro inesperado ao enviar comprovação.');
    } finally {
      setIsSubmitting(false);
      setUploadProgress(null);
      setUploadPhase(null);
    }
  };

  const isVideoFile = selectedFile && ALLOWED_VIDEO_TYPES.includes(selectedFile.type);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-void/85 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div className="card-ritual w-full max-w-lg p-5 sm:p-6 rounded-2xl border border-surface-border bg-abyss shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
        {/* Cabeçalho do Modal */}
        <div className="flex items-start justify-between gap-3 border-b border-surface-border/50 pb-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
                  isIndividual
                    ? 'bg-ritual-shadow/50 text-ritual-flame border-ritual-blood/50'
                    : 'bg-indigo-950/50 text-indigo-300 border-indigo-800/50'
                }`}
              >
                {isIndividual ? <User className="w-3 h-3" /> : <Users className="w-3 h-3" />}
                {isIndividual ? 'Individual' : 'Coletivo'}
              </span>

              <span className="text-[10px] text-gray-400 uppercase tracking-widest font-semibold">
                Comprovação de Ritual
              </span>
            </div>

            <h3 className="text-base font-bold text-white tracking-wide leading-snug">
              {challenge.title}
            </h3>

            {challenge.reward && (
              <div className="flex items-center gap-1 text-xs text-ritual-gold font-medium">
                <Gift className="w-3.5 h-3.5 text-ritual-gold shrink-0" />
                <span>Recompensa: {challenge.reward}</span>
              </div>
            )}
          </div>

          <button
            onClick={onClose}
            disabled={isSubmitting}
            className="p-2 -mr-1 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-gray-400 hover:text-white hover:bg-surface-elevated transition disabled:opacity-50"
            aria-label="Fechar modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mensagens de Sucesso e Erro */}
        {errorMessage && (
          <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-xs text-red-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span className="leading-snug">{errorMessage}</span>
          </div>
        )}

        {successMessage && (
          <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-800 text-xs text-emerald-200 flex items-start gap-2 animate-in zoom-in-95">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span className="leading-snug font-semibold">{successMessage}</span>
          </div>
        )}

        {/* Formulário de Envio */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Seletor de Modo de Prova: Mídia vs Presencial */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-gray-300">
              Modo de Comprovação
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setProofType('media')}
                disabled={isSubmitting}
                className={`min-h-[48px] p-3 rounded-xl border text-left transition flex items-center gap-2.5 ${
                  proofType === 'media'
                    ? 'border-ritual-flame bg-ritual-flame/10 text-white shadow-sm'
                    : 'border-surface-border bg-surface-elevated text-gray-400 hover:text-white hover:border-gray-600'
                }`}
              >
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                    proofType === 'media'
                      ? 'bg-ritual-flame text-white'
                      : 'bg-void text-gray-400'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                </div>
                <div>
                  <span className="text-xs font-bold block">Foto / Vídeo</span>
                  <span className="text-[10px] text-gray-400 block leading-tight">
                    Envio de arquivo
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setProofType('in_person')}
                disabled={isSubmitting}
                className={`min-h-[48px] p-3 rounded-xl border text-left transition flex items-center gap-2.5 ${
                  proofType === 'in_person'
                    ? 'border-ritual-flame bg-ritual-flame/10 text-white shadow-sm'
                    : 'border-surface-border bg-surface-elevated text-gray-400 hover:text-white hover:border-gray-600'
                }`}
              >
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                    proofType === 'in_person'
                      ? 'bg-ritual-flame text-white'
                      : 'bg-void text-gray-400'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                </div>
                <div>
                  <span className="text-xs font-bold block">Presencial</span>
                  <span className="text-[10px] text-gray-400 block leading-tight">
                    Julgamento ao vivo
                  </span>
                </div>
              </button>
            </div>
          </div>

          {/* Área de Comprovação por Mídia */}
          {proofType === 'media' && (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-gray-300">
                Arquivo de Mídia (Foto até 5MB ou Vídeo até 50MB)
              </label>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                onChange={handleFileChange}
                disabled={isSubmitting}
                className="hidden"
                id="proof-media-upload"
              />

              {!selectedFile ? (
                <label
                  htmlFor="proof-media-upload"
                  className="p-6 rounded-2xl border-2 border-dashed border-surface-border hover:border-ritual-flame/60 bg-void/50 cursor-pointer flex flex-col items-center justify-center gap-2 transition group"
                >
                  <div className="w-10 h-10 rounded-full bg-surface-elevated flex items-center justify-center text-gray-400 group-hover:text-ritual-flame transition">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div className="text-center space-y-0.5">
                    <span className="text-xs font-bold text-gray-200 block">
                      Toque para selecionar ou capturar mídia
                    </span>
                    <span className="text-[11px] text-gray-500 block">
                      Foto (JPEG, PNG, WebP até 5MB) ou Vídeo (MP4, WebM até 50MB)
                    </span>
                  </div>
                </label>
              ) : (
                <div className="p-3 rounded-2xl bg-void border border-surface-border space-y-2.5">
                  <div className="flex items-center justify-between text-xs pb-1 border-b border-surface-border/40">
                    <div className="flex items-center gap-1.5 truncate max-w-[80%]">
                      {isVideoFile ? (
                        <Video className="w-4 h-4 text-ritual-flame shrink-0" />
                      ) : (
                        <Camera className="w-4 h-4 text-ritual-gold shrink-0" />
                      )}
                      <span className="text-white truncate font-medium">
                        {selectedFile.name}
                      </span>
                      <span className="text-gray-500 text-[10px] shrink-0">
                        ({(selectedFile.size / (1024 * 1024)).toFixed(2)} MB)
                      </span>
                    </div>

                    {!isSubmitting && (
                      <button
                        type="button"
                        onClick={handleRemoveFile}
                        className="text-gray-400 hover:text-red-400 p-1 transition"
                        title="Remover mídia"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Preview da Mídia */}
                  {previewUrl && (
                    <div className="relative rounded-xl overflow-hidden bg-black/60 max-h-56 flex items-center justify-center">
                      {isVideoFile ? (
                        <video
                          src={previewUrl}
                          controls
                          className="max-h-56 w-full object-contain rounded-lg"
                        />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={previewUrl}
                          alt="Prévia da comprovação"
                          className="max-h-56 w-full object-contain rounded-lg"
                        />
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Barra de Progresso Real de Upload (XMLHttpRequest) */}
              {uploadProgress !== null && (
                <div className="p-3 rounded-xl bg-void/80 border border-ritual-flame/40 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-gray-300 font-medium flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-ritual-flame" />
                      <span>{uploadPhase || 'Enviando mídia...'}</span>
                    </span>
                    <span className="font-bold text-ritual-gold">
                      {uploadProgress}%
                    </span>
                  </div>

                  <div className="w-full h-2 rounded-full bg-surface-border overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-ritual-blood to-ritual-flame transition-all duration-150 ease-out rounded-full"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Área de Comprovação Presencial */}
          {proofType === 'in_person' && (
            <div className="p-4 rounded-xl bg-void/50 border border-indigo-900/40 space-y-2 text-xs">
              <div className="flex items-center gap-2 text-indigo-300 font-bold">
                <Users className="w-4 h-4 text-indigo-400" />
                <span>Julgamento Presencial ao Vivo</span>
              </div>
              <p className="text-gray-400 leading-relaxed">
                Ao confirmar este modo, uma notificação de julgamento presencial será enviada para o Administrador e Moderadores. Chame-os até seu círculo ritualístico para atestarem o cumprimento da sua provação!
              </p>
            </div>
          )}

          {/* Campo de Descrição Opcional (até 500 caracteres) */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label className="font-semibold text-gray-300">
                {proofType === 'media'
                  ? 'Descrição ou Comentário (Opcional)'
                  : 'Recado para os Moderadores (Opcional)'}
              </label>
              <span className="text-[10px] text-gray-500">
                {description.length}/500
              </span>
            </div>

            <textarea
              rows={3}
              maxLength={500}
              placeholder={
                proofType === 'media'
                  ? 'Explique brevemente como executou o desafio...'
                  : 'Ex: Estou no canto da sala aguardando a avaliação!'
              }
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isSubmitting}
              className="w-full px-3 py-2 text-xs rounded-xl bg-void border border-surface-border text-white placeholder-gray-500 focus:outline-none focus:border-ritual-flame transition resize-none disabled:opacity-50"
            />
          </div>

          {/* Botões de Ação */}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-surface-border/50">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-semibold text-gray-400 hover:text-white hover:bg-surface-elevated transition disabled:opacity-50"
            >
              Cancelar
            </button>

            <button
              type="submit"
              disabled={
                isSubmitting ||
                (proofType === 'media' && !selectedFile)
              }
              className="btn-ritual min-h-[44px] text-xs py-2.5 px-5 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Enviando Prova...</span>
                </>
              ) : (
                <>
                  <Flame className="w-3.5 h-3.5" />
                  <span>
                    {proofType === 'media'
                      ? 'Submeter Prova'
                      : 'Solicitar Julgamento Presencial'}
                  </span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
