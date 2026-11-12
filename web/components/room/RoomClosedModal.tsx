'use client';

import React from 'react';
import Link from 'next/link';
import { Skull, ShieldCheck, ArrowRight, Home, Clock } from 'lucide-react';

interface RoomClosedModalProps {
  isOpen: boolean;
  roomCode: string;
  reason?: string | null;
}

export const RoomClosedModal: React.FC<RoomClosedModalProps> = ({
  isOpen,
  roomCode,
  reason,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-void/90 backdrop-blur-md animate-in fade-in duration-200">
      <div className="card-ritual w-full max-w-md p-6 space-y-5 border-ritual-crimson/50 shadow-2xl bg-gradient-to-b from-surface via-abyss to-void text-center relative overflow-hidden">
        {/* Glow Background */}
        <div className="absolute -top-10 left-1/2 -translate-x-1/2 w-40 h-40 bg-ritual-crimson/15 rounded-full blur-3xl pointer-events-none" />

        <div className="relative mx-auto w-14 h-14 rounded-2xl bg-void border border-surface-border flex items-center justify-center shadow-lg">
          <Skull className="w-7 h-7 text-rose-500 animate-pulse" />
        </div>

        <div className="space-y-2 relative">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-red-950/70 text-rose-300 border border-red-800/60">
            <Clock className="w-3.5 h-3.5" />
            <span>Câmara Encerrada • Expurgo 24h</span>
          </div>

          <h3 className="text-xl font-extrabold text-white tracking-tight">
            A Câmara Foi Extinta
          </h3>

          <p className="text-xs text-gray-300 leading-relaxed">
            {reason ||
              `A câmara ${roomCode} atingiu o limite de expurgo ou foi encerrada pelo anfitrião. Todos os ritos, votos e mídias foram eliminados conforme a política D-06.`}
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-void/80 border border-surface-border/60 text-left space-y-1.5 text-[11px] text-gray-400">
          <div className="flex items-center gap-1.5 text-gray-200 font-semibold">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Garantia de Privacidade Efêmera</span>
          </div>
          <p>
            Arquivos de mídia e credenciais foram removidos irreversivelmente do servidor.
          </p>
        </div>

        <div className="space-y-2.5 pt-2">
          <Link
            href={`/sala/${roomCode}/encerrada`}
            className="btn-ritual w-full min-h-[44px] py-3 px-4 text-xs font-bold flex items-center justify-center gap-2 rounded-xl text-white shadow-md shadow-ritual-crimson/25"
          >
            <span>Ver Detalhes do Encerramento</span>
            <ArrowRight className="w-4 h-4" />
          </Link>

          <Link
            href="/"
            className="btn-ritual-secondary w-full min-h-[44px] py-3 px-4 text-xs font-semibold flex items-center justify-center gap-2 rounded-xl text-gray-300 hover:text-white"
          >
            <Home className="w-4 h-4" />
            <span>Voltar ao Portal Principal</span>
          </Link>
        </div>
      </div>
    </div>
  );
};
