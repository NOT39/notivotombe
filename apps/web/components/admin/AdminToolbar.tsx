'use client';

import React from 'react';
import { Crown, Sparkles, Shield, Layers, Scale, PowerOff } from 'lucide-react';

interface AdminToolbarProps {
  onOpenCreateSection: () => void;
  onOpenCreateChallenge: () => void;
  onOpenManagePlayers: () => void;
  onOpenModerationQueue?: () => void;
  onCloseRoom?: () => void;
  pendingSubmissionsCount?: number;
  className?: string;
}

export const AdminToolbar: React.FC<AdminToolbarProps> = ({
  onOpenCreateSection,
  onOpenCreateChallenge,
  onOpenManagePlayers,
  onOpenModerationQueue,
  onCloseRoom,
  pendingSubmissionsCount = 0,
  className = '',
}) => {
  return (
    <div
      className={`card-ritual p-3.5 border-ritual-crimson/40 bg-gradient-to-r from-ritual-crimson/15 via-surface to-surface-elevated space-y-2.5 ${className}`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ritual-flame">
          <Crown className="w-4 h-4" />
          <span>Painel do Mestre da Câmara</span>
        </div>
        <span className="text-[10px] text-gray-400 bg-void/60 px-2 py-0.5 rounded border border-surface-border">
          Modo Anfitrião
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={onOpenCreateSection}
          className="btn-secondary min-h-[44px] py-2 px-2.5 text-xs flex items-center justify-center gap-1.5 truncate"
          title="Consagrar uma nova seção no mural"
        >
          <Layers className="w-3.5 h-3.5 text-ritual-flame shrink-0" />
          <span className="truncate">+ Seção</span>
        </button>

        <button
          type="button"
          onClick={onOpenCreateChallenge}
          className="btn-secondary min-h-[44px] py-2 px-2.5 text-xs flex items-center justify-center gap-1.5 truncate"
          title="Decretar um novo desafio ritualístico"
        >
          <Sparkles className="w-3.5 h-3.5 text-ritual-amber shrink-0" />
          <span className="truncate">+ Desafio</span>
        </button>

        <button
          type="button"
          onClick={onOpenManagePlayers}
          className="btn-secondary min-h-[44px] py-2 px-2.5 text-xs flex items-center justify-center gap-1.5 truncate"
          title="Promover participantes a moderadores"
        >
          <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="truncate">Conselho</span>
        </button>

        {onOpenModerationQueue && (
          <button
            type="button"
            onClick={onOpenModerationQueue}
            className="btn-secondary min-h-[44px] py-2 px-2.5 text-xs flex items-center justify-center gap-1.5 truncate border-ritual-flame/40 text-ritual-flame hover:bg-ritual-flame/10"
            title="Abrir tribunal de moderação e julgar provas"
          >
            <Scale className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Tribunal</span>
            {pendingSubmissionsCount > 0 && (
              <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-ritual-flame text-white animate-pulse">
                {pendingSubmissionsCount}
              </span>
            )}
          </button>
        )}

        {onCloseRoom && (
          <button
            type="button"
            onClick={onCloseRoom}
            className="btn-secondary min-h-[44px] py-2 px-2.5 text-xs flex items-center justify-center gap-1.5 truncate border-red-900/60 text-rose-300 hover:bg-red-950/40 col-span-2 sm:col-span-4"
            title="Encerrar câmara e expurgar todos os dados e mídias permanentemente"
          >
            <PowerOff className="w-3.5 h-3.5 shrink-0 text-rose-400" />
            <span className="truncate">Encerrar Rito e Expurgar Câmara (D-06)</span>
          </button>
        )}
      </div>
    </div>
  );
};
