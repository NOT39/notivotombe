'use client';

import React, { useState } from 'react';
import {
  X,
  Flame,
  AlertTriangle,
  Users,
  User,
  Gift,
  Layers,
  Plus,
} from 'lucide-react';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Section, Challenge, ChallengeType } from '@/types/database';

interface CreateChallengeModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomCode: string;
  sections: Section[];
  onChallengeCreated: (challenge: Challenge) => void;
  onOpenCreateSection?: () => void;
}

export const CreateChallengeModal: React.FC<CreateChallengeModalProps> = ({
  isOpen,
  onClose,
  roomCode,
  sections = [],
  onChallengeCreated,
  onOpenCreateSection,
}) => {
  const [sectionId, setSectionId] = useState(sections[0]?.id || '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<ChallengeType>('individual');
  const [reward, setReward] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  React.useEffect(() => {
    if (sections.length > 0 && !sectionId) {
      setSectionId(sections[0].id);
    }
  }, [sections, sectionId]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!sectionId) {
      setError('Selecione uma seção para o desafio.');
      return;
    }

    const trimmedTitle = title.trim();
    if (!trimmedTitle || trimmedTitle.length < 3) {
      setError('O título do desafio deve conter pelo menos 3 caracteres.');
      return;
    }
    if (trimmedTitle.length > 150) {
      setError('O título deve ter no máximo 150 caracteres.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/rooms/${roomCode}/challenges`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sectionId,
          title: trimmedTitle,
          description: description.trim(),
          type,
          reward: reward.trim(),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao decretar desafio.');
      }

      onChallengeCreated(data.challenge);
      setTitle('');
      setDescription('');
      setReward('');
      setType('individual');
      onClose();
    } catch (err: any) {
      setError(err.message || 'Erro de conexão com o servidor.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-void/80 backdrop-blur-sm animate-in fade-in duration-150 overflow-y-auto">
      <div className="card-ritual w-full max-w-lg p-5 space-y-4 shadow-2xl border-surface-border my-6">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-surface-border/60 pb-3">
          <div className="flex items-center gap-2">
            <Flame className="w-5 h-5 text-ritual-flame" />
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
              Decretar Novo Desafio
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-1 min-w-[44px] min-h-[44px] flex items-center justify-center text-gray-400 hover:text-white transition rounded-lg"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="p-3 rounded-xl bg-red-950/40 border border-red-800/80 text-xs text-red-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {sections.length === 0 ? (
          <div className="p-4 rounded-xl border border-dashed border-surface-border bg-surface/50 text-center space-y-3">
            <Layers className="w-8 h-8 text-gray-500 mx-auto" />
            <p className="text-xs text-gray-400 leading-relaxed">
              Você ainda não consagrou nenhuma seção na câmara. Crie uma seção antes de decretar desafios.
            </p>
            {onOpenCreateSection && (
              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  onClose();
                  onOpenCreateSection();
                }}
                icon={<Plus className="w-4 h-4" />}
              >
                Criar Seção Agora
              </Button>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {/* Seletor de Seção */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-300">
                Seção de Destino <span className="text-ritual-flame">*</span>
              </label>
              <div className="relative">
                <select
                  value={sectionId}
                  onChange={(e) => setSectionId(e.target.value)}
                  className="w-full rounded-xl bg-surface border border-surface-border text-sm text-gray-100 py-3.5 px-4 focus:outline-none focus:ring-2 focus:ring-ritual-crimson focus:border-transparent transition"
                  required
                >
                  {sections.map((sec) => (
                    <option
                      key={sec.id}
                      value={sec.id}
                      className="bg-surface text-gray-100"
                    >
                      {sec.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Título do Desafio */}
            <Input
              label="Título do Desafio"
              placeholder="Ex: Virar um shot vendado, Declarar um segredo..."
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError(null);
              }}
              helperText="Nome chamativo que aparecerá no card do mural."
              required
            />

            {/* Descrição */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-300">
                Regras e Condições da Prova
              </label>
              <textarea
                rows={3}
                placeholder="Ex: O iniciado deve permanecer imóvel por 40 segundos enquanto os outros tentam fazê-lo rir..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl bg-surface border border-surface-border text-sm text-gray-100 placeholder:text-gray-500 p-3.5 focus:outline-none focus:ring-2 focus:ring-ritual-crimson focus:border-transparent transition resize-none"
              />
            </div>

            {/* Tipo de Desafio (Individual vs Coletivo) */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-300">
                Modalidade do Desafio <span className="text-ritual-flame">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setType('individual')}
                  className={`min-h-[48px] flex flex-col items-start p-3 rounded-xl border text-left transition ${
                    type === 'individual'
                      ? 'border-ritual-crimson bg-ritual-crimson/10 text-white'
                      : 'border-surface-border bg-surface text-gray-400 hover:text-gray-200'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold text-xs">
                    <User className="w-3.5 h-3.5 text-ritual-flame" />
                    <span>Individual</span>
                  </div>
                  <span className="text-[10px] text-gray-400 mt-1 leading-tight">
                    Primeiro que solicitar trava exclusividade para si até julgamento (D-02).
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setType('collective')}
                  className={`min-h-[48px] flex flex-col items-start p-3 rounded-xl border text-left transition ${
                    type === 'collective'
                      ? 'border-ritual-crimson bg-ritual-crimson/10 text-white'
                      : 'border-surface-border bg-surface text-gray-400 hover:text-gray-200'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold text-xs">
                    <Users className="w-3.5 h-3.5 text-ritual-amber" />
                    <span>Coletivo</span>
                  </div>
                  <span className="text-[10px] text-gray-400 mt-1 leading-tight">
                    Múltiplos iniciados podem tentar e enviar provas simultaneamente.
                  </span>
                </button>
              </div>
            </div>

            {/* Recompensa (D-09 - Texto Livre) */}
            <Input
              label="Recompensa Ritualística (Texto Livre)"
              placeholder="Ex: 1 Shot Especial, Salvação de Castigo, 100 Pontos..."
              value={reward}
              onChange={(e) => setReward(e.target.value)}
              helperText="O prêmio ou decreto concedido ao cumprir o desafio com louvor."
              icon={<Gift className="w-4 h-4" />}
            />

            {/* Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-surface-border/50">
              <Button
                type="button"
                variant="secondary"
                onClick={onClose}
                disabled={isSubmitting}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                variant="primary"
                isLoading={isSubmitting}
                icon={<Flame className="w-4 h-4" />}
              >
                Decretar Desafio
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
