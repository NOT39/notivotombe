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
        className={`rounded-xl border p-3.5 transition-all ${
          error
            ? 'border-red-500/80 bg-red-950/20'
            : checked
            ? 'border-ritual-crimson/50 bg-ritual-crimson/5'
            : 'border-surface-border bg-surface'
        }`}
      >
        <label className="flex items-start gap-3 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            className="mt-1 h-5 w-5 rounded border-gray-600 bg-abyss text-ritual-crimson focus:ring-ritual-crimson focus:ring-offset-void transition"
          />
          <div className="flex-1 text-xs text-gray-300 leading-relaxed">
            <span className="font-semibold text-white">
              Declaração de Maioridade e Termos de Uso
            </span>
            <p className="mt-0.5 text-gray-400">
              Confirmo que possuo <strong className="text-gray-200">18 anos ou mais</strong> e concordo com as regras ritualísticas e de respeito mútuo para {actionLabel} do Notivotombe.
            </p>
          </div>
        </label>

        <div className="mt-2 pt-2 border-t border-surface-border/50 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setShowDetails(!showDetails)}
            className="text-[11px] text-ritual-flame hover:underline inline-flex items-center gap-1 font-medium"
          >
            <span>
              {showDetails ? 'Ocultar detalhes' : 'Ler regras e privacidade'}
            </span>
            {showDetails ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          <span className="text-[10px] text-gray-500 flex items-center gap-1">
            <ShieldCheck className="w-3 h-3 text-emerald-400" />
            Expurgo em 24h
          </span>
        </div>

        {showDetails && (
          <div className="mt-2.5 pt-2 text-[11px] text-gray-400 border-t border-surface-border/40 space-y-1.5 leading-relaxed bg-abyss/40 p-2.5 rounded-lg">
            <p>
              • <strong>Conteúdo Efêmero:</strong> Todas as fotos, vídeos e registros da sala são purgados automaticamente após 24 horas de inatividade.
            </p>
            <p>
              • <strong>Consentimento e Limites:</strong> Ninguém é obrigado a cumprir desafios que violem seus limites físicos, morais ou legais.
            </p>
            <p>
              • <strong>Responsabilidade:</strong> O anfitrião e moderadores possuem autoridade sobre a sala e o julgamento dos desafios.
            </p>
          </div>
        )}
      </div>

      {error && (
        <p className="text-xs text-red-400 font-medium flex items-center gap-1">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
};
