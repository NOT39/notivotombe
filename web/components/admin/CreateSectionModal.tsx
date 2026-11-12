'use client';

import React, { useState } from 'react';
import { X, Layers, AlertTriangle } from 'lucide-react';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Section } from '@/types/database';

interface CreateSectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomCode: string;
  onSectionCreated: (section: Section) => void;
}

export const CreateSectionModal: React.FC<CreateSectionModalProps> = ({
  isOpen,
  onClose,
  roomCode,
  onSectionCreated,
}) => {
  const [title, setTitle] = useState('');
  const [orderIndex, setOrderIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = title.trim();
    if (!trimmed || trimmed.length < 2) {
      setError('O título da seção deve conter pelo menos 2 caracteres.');
      return;
    }
    if (trimmed.length > 120) {
      setError('O título da seção deve conter no máximo 120 caracteres.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/rooms/${roomCode}/sections`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: trimmed,
          orderIndex: Number(orderIndex) || 0,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao consagrar nova seção.');
      }

      onSectionCreated(data.section);
      setTitle('');
      setOrderIndex(0);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Erro de conexão com o servidor.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-void/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="card-ritual w-full max-w-md p-5 space-y-4 shadow-2xl border-surface-border">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-surface-border/60 pb-3">
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-ritual-flame" />
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
              Nova Seção da Câmara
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

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <Input
            label="Título da Seção"
            placeholder="Ex: Rituais de Boas-Vindas, Desafios da Meia-Noite..."
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError(null);
            }}
            helperText="Agrupa desafios da mesma categoria no mural dos participantes."
            required
            autoFocus
          />

          <Input
            label="Ordem de Exibição"
            type="number"
            min={0}
            max={99}
            value={orderIndex}
            onChange={(e) => setOrderIndex(Number(e.target.value) || 0)}
            helperText="Número para ordenar esta seção no mural (0 = primeira)."
          />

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
              icon={<Layers className="w-4 h-4" />}
            >
              Consagrar Seção
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
