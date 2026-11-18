'use client';

import React, { useState } from 'react';
import {
  Gavel,
  Flame,
  PlusCircle,
  Sparkles,
  Check,
  X,
  Layers,
  Image as ImageIcon,
  Loader2,
  Trash2,
  AlertTriangle,
  Play,
  Download,
} from 'lucide-react';
import { buildDownloadUrl } from '@/lib/media-url';
import {
  Section,
  ChallengeWithDetails,
  PendingSubmission,
  UserRole,
} from '@/types/database';

interface SacrificeTablePanelProps {
  roomCode: string;
  currentUserRole?: UserRole;
  sections: Section[];
  challenges: ChallengeWithDetails[];
  pendingSubmissions: PendingSubmission[];
  onRefresh: () => void;
}

const isVideoMedia = (url: string) => /\.(mp4|webm|mov)(\?|$)/i.test(url);

export function SacrificeTablePanel({
  roomCode,
  currentUserRole,
  sections,
  challenges,
  pendingSubmissions = [],
  onRefresh,
}: SacrificeTablePanelProps) {
  const [activeTab, setActiveTab] = useState<'QUEUE' | 'ARCHITECT'>('QUEUE');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [expandedMediaUrl, setExpandedMediaUrl] = useState<string | null>(null);

  // Estados para criação de seção inline
  const [sectionTitle, setSectionTitle] = useState('');
  const [isCreatingSection, setIsCreatingSection] = useState(false);

  // Qual seção está com o form de criar desafio aberto
  const [openSectionFormId, setOpenSectionFormId] = useState<string | null>(null);
  const [chTitle, setChTitle] = useState('');
  const [chDesc, setChDesc] = useState('');
  const [chType, setChType] = useState<'individual' | 'collective'>('individual');
  const [chReward, setChReward] = useState('');
  const [isCreatingChallenge, setIsCreatingChallenge] = useState(false);

  const isAdmin = currentUserRole === 'admin';

  const handleReview = async (
    submissionId: string,
    action: 'approve' | 'reject',
    reason?: string,
  ) => {
    setProcessingId(submissionId);
    try {
      const res = await fetch(
        `/api/rooms/${roomCode}/submissions/${submissionId}/judge`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action,
            rejectionReason: reason || undefined,
          }),
        },
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data.error || 'Falha ao processar julgamento.');
      } else {
        setRejectingId(null);
        setRejectionReason('');
        onRefresh();
      }
    } catch {
      alert('Erro de conexão com o tribunal ritual.');
    } finally {
      setProcessingId(null);
    }
  };

  const handleCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sectionTitle.trim()) return;

    setIsCreatingSection(true);
    try {
      const res = await fetch(`/api/rooms/${roomCode}/sections`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: sectionTitle.trim(),
          orderIndex: sections.length,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data.error || 'Falha ao erguer seção.');
      } else {
        setSectionTitle('');
        onRefresh();
      }
    } catch {
      alert('Erro de rede ao criar seção.');
    } finally {
      setIsCreatingSection(false);
    }
  };

  const handleDeleteSection = async (sectionId: string) => {
    const ok = window.confirm(
      'Deseja realmente remover esta seção e TODOS os desafios contidos nela?',
    );
    if (!ok) return;

    try {
      const res = await fetch(`/api/rooms/${roomCode}/sections/${sectionId}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        onRefresh();
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || 'Falha ao excluir seção.');
      }
    } catch {
      alert('Erro ao excluir seção.');
    }
  };

  const handleCreateChallenge = async (e: React.FormEvent, sectionId: string) => {
    e.preventDefault();
    if (!chTitle.trim()) return;

    setIsCreatingChallenge(true);
    try {
      const res = await fetch(`/api/rooms/${roomCode}/challenges`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sectionId,
          title: chTitle.trim(),
          description: chDesc.trim(),
          type: chType,
          reward: chReward.trim(),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data.error || 'Falha ao decretar desafio.');
      } else {
        setChTitle('');
        setChDesc('');
        setChReward('');
        setOpenSectionFormId(null);
        onRefresh();
      }
    } catch {
      alert('Erro de rede ao decretar desafio.');
    } finally {
      setIsCreatingChallenge(false);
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
        onRefresh();
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || 'Falha ao excluir desafio.');
      }
    } catch {
      alert('Erro ao excluir desafio.');
    }
  };

  return (
    <section className="torn-dark-paper overflow-hidden space-y-4">
      {/* Barra de Título e Abas do Painel */}
      <div className="torn-strip px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Gavel className="w-5 h-5 text-bone-aged" />
          <div>
            <h2 className="font-ritual text-base text-bone-aged tracking-wide">
              Painel de Moderação
            </h2>
            <p className="text-[11px] text-bone-muted font-mono">
              {pendingSubmissions.length} avaliação(ões) pendente(s)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('QUEUE')}
            className={`min-h-[40px] px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition ${
              activeTab === 'QUEUE' ? 'visceral-btn' : 'visceral-btn-secondary'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>Fila ({pendingSubmissions.length})</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('ARCHITECT')}
              className={`min-h-[40px] px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition ${
                activeTab === 'ARCHITECT'
                  ? 'visceral-btn'
                  : 'visceral-btn-secondary'
              }`}
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Gerenciar Ritos</span>
            </button>
          )}
        </div>
      </div>

      <div className="p-5 pt-1">
        {/* ABA 1: FILA DE MODERAÇÃO E JULGAMENTO */}
        {activeTab === 'QUEUE' && (
          <div className="space-y-4">
            {pendingSubmissions.length === 0 ? (
              <div className="text-center py-8 px-4 bg-void/60 border border-intention-deep/30 space-y-2">
                <Sparkles className="w-7 h-7 text-intention-deep mx-auto" />
                <p className="text-xs font-semibold text-bone-aged">
                  Nenhuma prova pendente no tribunal ritualístico no momento.
                </p>
                <p className="text-[11px] text-bone-muted/70">
                  Quando um jogador submeter uma prova, ela surgirá aqui para aprovação ou recusa imediata.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pendingSubmissions.map((sub) => {
                  const isProcessing = processingId === sub.id;
                  const isRejecting = rejectingId === sub.id;
                  const isVideo = Boolean(sub.media_path && isVideoMedia(sub.media_path));

                  return (
                    <div
                      key={sub.id}
                      className="bg-void/90 border-2 border-intention-crimson p-4 space-y-3 animate-heartbeat"
                    >
                      <div className="flex items-start justify-between gap-2 border-b border-intention-deep/40 pb-2">
                        <div>
                          <span className="text-[10px] font-mono uppercase text-bone-muted/80 block">
                            Provação:
                          </span>
                          <h3 className="font-ritual text-sm text-bone-aged font-bold">
                            {sub.challenge_title}
                          </h3>
                        </div>
                        <span className="px-2 py-0.5 bg-intention-blood/60 border border-intention-crimson text-[10px] uppercase font-bold text-bone-aged">
                          {sub.proof_type === 'media' ? 'Mídia' : 'Presencial'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs">
                        <span className="text-bone-muted">
                          Iniciado:{' '}
                          <strong className="text-intention-flesh">
                            {sub.username}
                          </strong>
                        </span>
                        <span className="text-[10px] font-mono text-bone-muted/60">
                          {new Date(sub.created_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>

                      {/* Mídia da Prova */}
                      {sub.media_path && (
                        <div className="space-y-2">
                          <div
                            className={`relative overflow-hidden border border-intention-deep/70 bg-charcoal group ${
                              isVideo ? 'h-48' : 'h-36'
                            }`}
                          >
                            {isVideo ? (
                              <video
                                src={sub.media_path}
                                controls
                                playsInline
                                preload="metadata"
                                className="w-full h-48 bg-black object-contain"
                              />
                            ) : (
                              <>
                                <img
                                  src={sub.media_path}
                                  alt={`Prova de ${sub.username}`}
                                  className="w-full h-full object-cover"
                                />
                                <button
                                  type="button"
                                  onClick={() => setExpandedMediaUrl(sub.media_path)}
                                  className="absolute inset-0 bg-void/60 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wider text-bone-aged transition"
                                >
                                  <ImageIcon className="w-4 h-4 text-intention-arterial" />
                                  Expandir Imagem
                                </button>
                              </>
                            )}
                          </div>

                          {isVideo ? (
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => setExpandedMediaUrl(sub.media_path)}
                                className="w-full min-h-[40px] py-1.5 px-3 visceral-btn-secondary text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition"
                              >
                                <Play className="w-3.5 h-3.5 text-intention-arterial shrink-0" />
                                <span>Expandir Vídeo</span>
                              </button>
                              <a
                                href={buildDownloadUrl(sub.media_path)}
                                download
                                className="w-full min-h-[40px] py-1.5 px-3 visceral-btn-secondary text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition"
                              >
                                <Download className="w-3.5 h-3.5 text-intention-arterial shrink-0" />
                                <span>Baixar Vídeo</span>
                              </a>
                            </div>
                          ) : (
                            <a
                              href={buildDownloadUrl(sub.media_path)}
                              download
                              className="w-full min-h-[40px] py-1.5 px-3 visceral-btn-secondary text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition"
                            >
                              <Download className="w-3.5 h-3.5 text-intention-arterial shrink-0" />
                              <span>Baixar Foto</span>
                            </a>
                          )}
                        </div>
                      )}

                      {/* Descrição / Notas */}
                      {sub.description && (
                        <p className="text-xs text-bone-muted/90 bg-charcoal p-2.5 border-l-2 border-intention-crimson font-sans italic">
                          &quot;{sub.description}&quot;
                        </p>
                      )}

                      {/* Formulário de Rejeição */}
                      {isRejecting ? (
                        <div className="p-3 bg-red-950/40 border border-red-800 space-y-2">
                          <span className="text-[11px] font-bold uppercase text-bone-aged flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5 text-intention-flesh" />
                            Motivo da Recusa (Opcional)
                          </span>
                          <input
                            type="text"
                            value={rejectionReason}
                            onChange={(e) => setRejectionReason(e.target.value)}
                            placeholder="Ex: Prova incompleta ou ilegível..."
                            className="w-full px-2.5 py-1.5 raw-input text-xs"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setRejectingId(null);
                                setRejectionReason('');
                              }}
                              className="px-3 py-1 visceral-btn-secondary text-xs uppercase"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              disabled={isProcessing}
                              onClick={() =>
                                handleReview(sub.id, 'reject', rejectionReason)
                              }
                              className="px-3 py-1 bg-red-900 hover:bg-red-800 text-bone-aged text-xs font-bold uppercase"
                            >
                              Confirmar Recusa
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={isProcessing}
                            onClick={() => handleReview(sub.id, 'approve')}
                            className="flex-1 min-h-[40px] py-2 px-3 visceral-btn text-xs font-bold uppercase flex items-center justify-center gap-1.5"
                          >
                            {isProcessing ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            )}
                            <span>Consagrar</span>
                          </button>
                          <button
                            type="button"
                            disabled={isProcessing}
                            onClick={() => setRejectingId(sub.id)}
                            className="flex-1 min-h-[40px] py-2 px-3 visceral-btn-secondary text-xs font-bold uppercase flex items-center justify-center gap-1.5"
                          >
                            <X className="w-3.5 h-3.5 text-red-400" />
                            <span>Recusar</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ABA 2: ARQUITETO DE RITOS (SEÇÕES E DESAFIOS) */}
        {activeTab === 'ARCHITECT' && isAdmin && (
          <div className="space-y-5">
            {/* Form de Criação de Seção */}
            <form
              onSubmit={handleCreateSection}
              className="p-4 bg-void/85 border border-intention-deep/50 space-y-3"
            >
              <div className="flex items-center gap-2 text-bone-aged font-ritual text-sm font-bold">
                <Layers className="w-4 h-4 text-intention-arterial" />
                <span>Erguer Nova Seção</span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  required
                  value={sectionTitle}
                  onChange={(e) => setSectionTitle(e.target.value)}
                  placeholder="Nome da Seção (ex: Provações da Madrugada)"
                  className="flex-1 px-3 py-2 raw-input text-xs"
                />
                <button
                  type="submit"
                  disabled={isCreatingSection}
                  className="px-5 py-2 visceral-btn text-xs font-bold uppercase tracking-wider shrink-0 flex items-center justify-center gap-1.5"
                >
                  {isCreatingSection ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <PlusCircle className="w-3.5 h-3.5" />
                  )}
                  <span>Adicionar Seção</span>
                </button>
              </div>
            </form>

            {/* Lista das Seções com Ação Inline de Criar Desafio */}
            <div className="space-y-4">
              {sections.length === 0 ? (
                <p className="text-xs text-bone-muted/60 italic p-2 text-center">
                  Nenhuma seção criada ainda. Use o campo acima para erguer a primeira seção.
                </p>
              ) : (
                sections.map((sec) => {
                  const secChallenges = challenges.filter(
                    (c) => c.section_id === sec.id,
                  );
                  const isFormOpen = openSectionFormId === sec.id;

                  return (
                    <div
                      key={sec.id}
                      className="border border-intention-deep/40 bg-void/70 space-y-3 p-4"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-intention-deep/30 pb-2">
                        <div>
                          <h3 className="font-ritual text-sm text-bone-aged font-bold">
                            {sec.title}
                          </h3>
                          <span className="text-[10px] text-bone-muted font-mono">
                            {secChallenges.length} desafio(s) cadastrado(s)
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenSectionFormId(isFormOpen ? null : sec.id)
                            }
                            className="px-2.5 py-1 visceral-btn text-xs font-bold uppercase flex items-center gap-1"
                          >
                            <PlusCircle className="w-3.5 h-3.5" />
                            <span>{isFormOpen ? 'Fechar' : 'Novo Desafio'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSection(sec.id)}
                            title="Excluir Seção e Desafios"
                            className="p-1.5 text-intention-crimson hover:text-bone-aged transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Form colapsável de criação de desafio nesta seção */}
                      {isFormOpen && (
                        <form
                          onSubmit={(e) => handleCreateChallenge(e, sec.id)}
                          className="p-4 bg-charcoal border-l-4 border-intention-crimson space-y-3 animate-in fade-in duration-150"
                        >
                          <span className="text-xs font-bold uppercase tracking-wider text-bone-aged block">
                            Novo Desafio em &quot;{sec.title}&quot;
                          </span>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <input
                              type="text"
                              required
                              value={chTitle}
                              onChange={(e) => setChTitle(e.target.value)}
                              placeholder="Título da Provação"
                              className="px-3 py-2 raw-input text-xs"
                            />
                            <select
                              value={chType}
                              onChange={(e) =>
                                setChType(e.target.value as any)
                              }
                              className="px-3 py-2 raw-input text-xs"
                            >
                              <option value="individual">
                                Individual (Exclusivo — 1 Jogador trava)
                              </option>
                              <option value="collective">
                                Coletivo (Vários participantes)
                              </option>
                            </select>
                          </div>

                          <textarea
                            rows={2}
                            value={chDesc}
                            onChange={(e) => setChDesc(e.target.value)}
                            placeholder="Descrição das instruções e regras da prova..."
                            className="w-full px-3 py-2 raw-input text-xs"
                          />

                          <input
                            type="text"
                            value={chReward}
                            onChange={(e) => setChReward(e.target.value)}
                            placeholder="Decreto de Recompensa (ex: Dose no Santuário, Imunidade)..."
                            className="w-full px-3 py-2 raw-input text-xs"
                          />

                          <div className="flex justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setOpenSectionFormId(null)}
                              className="px-3 py-1.5 visceral-btn-secondary text-xs uppercase"
                            >
                              Cancelar
                            </button>
                            <button
                              type="submit"
                              disabled={isCreatingChallenge}
                              className="px-4 py-1.5 visceral-btn text-xs font-bold uppercase flex items-center gap-1.5"
                            >
                              {isCreatingChallenge && (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              )}
                              <span>Decretar Desafio</span>
                            </button>
                          </div>
                        </form>
                      )}

                      {/* Lista resumida de desafios da seção */}
                      {secChallenges.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          {secChallenges.map((c) => (
                            <div
                              key={c.id}
                              className="px-3 py-2 bg-void/90 flex items-center justify-between text-xs border border-intention-deep/20"
                            >
                              <div className="flex items-center gap-2 truncate pr-2">
                                <span className="text-[10px] uppercase font-bold text-bone-muted/80 font-mono">
                                  [{c.type === 'individual' ? 'IND' : 'COL'}]
                                </span>
                                <span className="font-semibold text-bone-aged truncate">
                                  {c.title}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDeleteChallenge(c.id)}
                                title="Excluir desafio"
                                className="p-1 text-intention-crimson hover:text-bone-aged transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modal de Mídia Expandida */}
      {expandedMediaUrl && (() => {
        const isExpandedVideo = isVideoMedia(expandedMediaUrl);
        return (
          <div
            onClick={() => setExpandedMediaUrl(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-void/90 backdrop-blur-md cursor-pointer animate-in fade-in duration-150"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-2xl max-h-[90vh] overflow-hidden border-2 border-intention-crimson bg-void cursor-default"
            >
              {isExpandedVideo ? (
                <video
                  src={expandedMediaUrl}
                  controls
                  autoPlay
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-contain max-h-[calc(90vh-3.5rem)] bg-black"
                />
              ) : (
                <img
                  src={expandedMediaUrl}
                  alt="Mídia Comprobatória"
                  className="w-full h-full object-contain max-h-[calc(90vh-3.5rem)]"
                />
              )}
              <div className="absolute top-2 right-2 flex items-center gap-2">
                <a
                  href={buildDownloadUrl(expandedMediaUrl)}
                  download
                  onClick={(e) => e.stopPropagation()}
                  className="min-h-[36px] px-3 py-1.5 bg-void/95 hover:bg-charcoal text-bone-aged border border-intention-crimson text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition"
                >
                  <Download className="w-4 h-4 text-intention-arterial" />
                  <span>{isExpandedVideo ? 'Baixar Vídeo' : 'Baixar Imagem'}</span>
                </a>
                <button
                  type="button"
                  onClick={() => setExpandedMediaUrl(null)}
                  aria-label={isExpandedVideo ? 'Fechar vídeo' : 'Fechar imagem'}
                  className="min-h-[36px] min-w-[36px] p-1.5 bg-void/95 hover:bg-charcoal text-bone-aged border border-intention-crimson flex items-center justify-center transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
}
