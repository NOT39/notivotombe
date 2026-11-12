import React from 'react';
import Link from 'next/link';
import {
  Flame,
  ShieldAlert,
  Sparkles,
  PlusCircle,
  LogIn,
  Users,
} from 'lucide-react';

export default function HomePage() {
  return (
    <div className="flex flex-col gap-6 py-4">
      {/* Hero Badge & Title */}
      <header className="text-center space-y-3">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-ritual-crimson/30 bg-ritual-crimson/10 text-ritual-flame text-xs font-semibold tracking-wider uppercase">
          <Flame className="w-3.5 h-3.5 animate-pulse text-ritual-flame" />
          <span>O Ritual da Festa</span>
        </div>

        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
          Notivo<span className="text-ritual-flame">tombe</span>
        </h1>

        <p className="text-sm text-gray-400 max-w-xs mx-auto leading-relaxed">
          Crie ou entre em uma sala. Cumpra desafios, envie suas provas em foto ou vídeo e sobreviva aos julgamentos da noite.
        </p>
      </header>

      {/* Main Actions for Mobile Guests */}
      <section className="flex flex-col gap-3">
        <Link
          href="/entrar"
          className="btn-primary w-full min-h-[48px] flex items-center justify-center gap-2.5 text-base py-3.5"
        >
          <LogIn className="w-5 h-5" />
          <span>Entrar com Código da Sala</span>
        </Link>

        <Link
          href="/criar-sala"
          className="btn-secondary w-full min-h-[48px] flex items-center justify-center gap-2.5 text-sm py-3.5"
        >
          <PlusCircle className="w-4 h-4 text-ritual-flame" />
          <span>Criar Nova Sala (Anfitrião)</span>
        </Link>
      </section>

      {/* Quick Status / Mechanics Preview */}
      <section className="grid grid-cols-2 gap-3 pt-2">
        <div className="card-ritual flex flex-col items-center text-center p-4">
          <Users className="w-6 h-6 text-ritual-flame mb-2" />
          <span className="text-xs font-bold text-gray-200">
            Sincronia Realtime
          </span>
          <span className="text-[11px] text-gray-400 mt-1">
            Presença e avisos instantâneos
          </span>
        </div>

        <div className="card-ritual flex flex-col items-center text-center p-4">
          <Sparkles className="w-6 h-6 text-ritual-gold mb-2" />
          <span className="text-xs font-bold text-gray-200">
            Provas em Mídia
          </span>
          <span className="text-[11px] text-gray-400 mt-1">
            Envio ágil de fotos e vídeos
          </span>
        </div>
      </section>

      {/* Security & Moderation Footer */}
      <footer className="pt-4 border-t border-surface-border/60 text-center space-y-2">
        <div className="inline-flex items-center gap-1.5 text-xs text-gray-500">
          <ShieldAlert className="w-3.5 h-3.5 text-gray-400" />
          <span>Salas efêmeras com expurgo automático em 24h</span>
        </div>
        <p className="text-[10px] text-gray-600">
          Notivotombe © 2026 • Modo Festa Mobile
        </p>
      </footer>
    </div>
  );
}
