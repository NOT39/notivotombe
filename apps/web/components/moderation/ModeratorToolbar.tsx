'use client';

import React from 'react';
import { ShieldCheck, Scale } from 'lucide-react';

interface ModeratorToolbarProps {
  onOpenModerationQueue: () => void;
  pendingSubmissionsCount?: number;
  className?: string;
}

export const ModeratorToolbar: React.FC<ModeratorToolbarProps> = ({
  onOpenModerationQueue,
  pendingSubmissionsCount = 0,
  className = '',
}) => {
  return (
    <div
      className={`card-ritual p-3.5 border-indigo-800/50 bg-gradient-to-r from-indigo-950/30 via-surface to-surface-elevated space-y-2.5 ${className}`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-300">
          <ShieldCheck className="w-4 h-4 text-indigo-400" />
          <span>Conselho Moderador da Câmara</span>
        </div>
        <span className="text-[10px] text-indigo-300 bg-indigo-950/80 px-2 py-0.5 rounded border border-indigo-800">
          Autoridade de Julgamento
        </span>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-gray-400 leading-snug">
          Você possui autoridade para avaliar e homologar as comprovações dos iniciados.
        </p>

        <button
          type="button"
          onClick={onOpenModerationQueue}
          className="btn-ritual min-h-[44px] py-2.5 px-4 text-xs flex items-center justify-center gap-2 shrink-0 relative shadow-md shadow-ritual-flame/20"
        >
          <Scale className="w-3.5 h-3.5" />
          <span>Abrir Tribunal</span>

          {pendingSubmissionsCount > 0 && (
            <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-white text-ritual-crimson animate-pulse">
              {pendingSubmissionsCount}
            </span>
          )}
        </button>
      </div>
    </div>
  );
};
