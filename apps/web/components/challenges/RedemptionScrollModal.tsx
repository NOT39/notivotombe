'use client';

import React from 'react';
import { Award, CheckCircle2, ScrollText, X } from 'lucide-react';

export interface ApprovedSubmissionReward {
  id: string;
  challenge_id: string;
  proof_type: string;
  challenge_title: string;
  reward_decree: string;
}

interface RedemptionScrollModalProps {
  submission: ApprovedSubmissionReward | null;
  onClose: () => void;
}

export function RedemptionScrollModal({
  submission,
  onClose,
}: RedemptionScrollModalProps) {
  if (!submission) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-void/85 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg torn-parchment-blood text-[#1c0b0b] p-7 space-y-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 text-[#1c0b0b]/60 hover:text-[#1c0b0b] p-1.5 transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-sm border border-[#1c0b0b]/40 text-[11px] uppercase tracking-widest text-[#1c0b0b] font-bold">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#7f1d1d]" />
            Recompensa Liberada
          </div>
          <h2 className="font-ritual text-2xl tracking-wide pt-1 font-bold">
            {submission.challenge_title}
          </h2>
          <p className="text-xs text-[#1c0b0b]/80">
            Provação Consagrada pelos Moderadores
          </p>
        </div>

        <div className="scar-divider" />

        <div className="p-5 bg-black/5 border-2 border-[#1c0b0b]/40 space-y-3">
          <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.2em] text-[#1c0b0b] font-bold">
            <Award className="w-4 h-4 text-[#7f1d1d]" />
            Decreto de Recompensa
          </div>
          <p className="font-serif text-lg leading-relaxed italic">
            “{submission.reward_decree}”
          </p>
        </div>

        <p className="text-center text-xs font-bold text-[#1c0b0b]/80">
          Apresente esta tela ao Administrador (Mestre) para retirar sua recompensa.
        </p>

        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2 visceral-btn text-xs font-bold uppercase tracking-wider"
          >
            Fechar Selo
          </button>
        </div>
      </div>
    </div>
  );
}
