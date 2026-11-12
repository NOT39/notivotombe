'use client';

import React, { useState } from 'react';
import { ShieldCheck, ChevronDown, ChevronUp, AlertCircle } from 'lucide-react';

interface TermsNoticeProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
  actionLabel?: string;
}

export const TermsNotice: React.FC<TermsNoticeProps> = ({
  checked,
  onChange,
  error,
  actionLabel = 'participar',
}) => {
  const [showDetails, setShowDetails] = useState(false);

  return (
    <div className="space-y-2.5">
      <div
        className={`p-3.5 border transition-all ${
          error
            ? 'border-red-600 bg-red-950/40 text-bone-aged'
            : checked
            ? 'border-intention-crimson bg-charcoal text-bone-aged'
            : 'border-intention-deep/60 bg-void/80 text-bone-muted'
        }`}
      >
        <label className="flex items-start gap-3 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            className="mt-1 h-4 w-4 rounded-none border-intention-deep bg-void text-intention-crimson focus:ring-intention-arterial"
          />
          <div className="flex-1 text-xs text-bone-muted leading-relaxed">
            <span className="font-bold text-bone-aged uppercase tracking-wider block">
              Declaração de Sangue e Maioridade
            </span>
            <p className="mt-0.5 text-bone-muted/80">
              Declaro sob juramento possuir <strong className="text-bone-aged">18 anos ou mais</strong> e concordo com os ritos, provações e sigilo mútuo para {actionLabel} do Notivotombe.
            </p>
          </div>
        </label>

        <div className="mt-2 pt-2 border-t border-intention-deep/40 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setShowDetails(!showDetails)}
            className="text-[11px] text-intention-arterial hover:text-intention-flesh uppercase tracking-wider inline-flex items-center gap-1 font-bold"
          >
            <span>
              {showDetails ? 'Ocultar Edictos' : 'Ler Edictos do Ritual'}
            </span>
            {showDetails ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          <span className="text-[10px] text-bone-muted/70 flex items-center gap-1 font-mono">
            <ShieldCheck className="w-3 h-3 text-intention-arterial" />
            Expurgo 24h
          </span>
        </div>

        {showDetails && (
          <div className="mt-2.5 pt-2 text-[11px] text-bone-muted/90 border-t border-intention-deep/40 space-y-1.5 leading-relaxed bg-void/90 p-2.5 font-mono">
            <p>
              • <strong>Memória Efêmera:</strong> Todo sangue, provas e relatórios serão incinerados automaticamente após 24 horas de silêncio na câmara.
            </p>
            <p>
              • <strong>Consentimento Inviolável:</strong> Nenhum participante pode ser forçado a quebrar seus limites morais ou físicos.
            </p>
            <p>
              • <strong>Autoridade Soberana:</strong> O Mestre e os Carrascos decidem sumariamente o destino de cada submissão.
            </p>
          </div>
        )}
      </div>

      {error && (
        <p className="text-xs text-intention-flesh font-medium flex items-center gap-1">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
};
