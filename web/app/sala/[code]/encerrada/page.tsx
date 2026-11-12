import React from 'react';
import Link from 'next/link';
import {
  Flame,
  Skull,
  ShieldCheck,
  Trash2,
  Lock,
  ArrowLeft,
  Sparkles,
  LogIn,
  Crown,
  Clock,
} from 'lucide-react';

interface SalaEncerradaPageProps {
  params: {
    code: string;
  };
}

export default function SalaEncerradaPage({ params }: SalaEncerradaPageProps) {
  const code = params.code ? decodeURIComponent(params.code).toUpperCase() : '';

  return (
    <div className="flex flex-col gap-6 py-4 animate-in fade-in duration-300">
      {/* Top Bar Navigation */}
      <div className="flex items-center justify-between border-b border-surface-border/50 pb-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-gray-400 hover:text-white transition py-2 px-2 -ml-2 rounded-lg min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4 text-ritual-flame" />
          <span>Voltar ao Início</span>
        </Link>

        <span className="text-[11px] font-mono uppercase tracking-widest text-gray-500 bg-void/60 px-2.5 py-1.5 rounded-lg border border-surface-border">
          CÂMARA: {code || '---'}
        </span>
      </div>

      {/* Hero: Chama Apagada */}
      <div className="card-ritual p-6 text-center space-y-4 bg-gradient-to-b from-surface via-abyss to-void border-ritual-crimson/30 relative overflow-hidden">
        <div className="absolute -top-12 left-1/2 -translate-x-1/2 w-48 h-48 bg-ritual-crimson/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative mx-auto w-16 h-16 rounded-2xl bg-void border border-surface-border flex items-center justify-center shadow-xl">
          <Skull className="w-8 h-8 text-rose-500/80 animate-pulse" />
        </div>

        <div className="space-y-1.5 relative">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-red-950/60 text-rose-400 border border-red-800/60">
            <Clock className="w-3.5 h-3.5" />
            <span>Ciclo Encerrado • Expurgo Concluído</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight pt-1">
            A Chama se Apagou
          </h1>

          <p className="text-xs sm:text-sm text-gray-400 max-w-sm mx-auto leading-relaxed">
            A câmara <span className="font-mono font-bold text-gray-200">{code}</span> atingiu o fim do seu ciclo de 24 horas e foi consumida pelas trevas.
          </p>
        </div>
      </div>

      {/* Explicação da Efemeridade e Política D-06 */}
      <div className="card-ritual p-5 space-y-3.5 border-surface-border bg-surface/80">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-300">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Política de Privacidade & Efemeridade (D-06)</span>
        </div>

        <p className="text-xs text-gray-400 leading-relaxed">
          No <span className="text-white font-semibold">Notivotombe</span>, todos os rituais são estritamente efêmeros. O expurgo automático irreversível foi executado para proteger os participantes da festa:
        </p>

        <ul className="space-y-2.5 text-xs text-gray-300">
          <li className="flex items-start gap-2.5">
            <Trash2 className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>
              <strong className="text-white">Mídias Excluídas:</strong> Todas as fotos e vídeos submetidos como prova foram permanentemente deletados do disco do servidor.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              <strong className="text-white">Registros Purgados:</strong> Reservas, pontuações, senhas de acesso e votos foram eliminados do banco de dados relacional.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <Flame className="w-4 h-4 text-ritual-flame shrink-0 mt-0.5" />
            <span>
              <strong className="text-white">Sem Rastros:</strong> Nenhum dado da celebração permanece armazenado.
            </span>
          </li>
        </ul>
      </div>

      {/* Ações Mobile-First (Touch targets >= 44px) */}
      <div className="space-y-3 pt-2">
        <Link
          href="/criar-sala"
          className="btn-ritual w-full min-h-[48px] py-3.5 px-5 text-sm font-bold flex items-center justify-center gap-2 rounded-xl text-white shadow-lg shadow-ritual-crimson/25"
        >
          <Crown className="w-4 h-4" />
          <span>Consagrar Nova Câmara</span>
        </Link>

        <Link
          href="/entrar"
          className="btn-ritual-secondary w-full min-h-[48px] py-3.5 px-5 text-sm font-semibold flex items-center justify-center gap-2 rounded-xl text-gray-200 hover:text-white"
        >
          <LogIn className="w-4 h-4" />
          <span>Entrar em Outra Câmara</span>
        </Link>

        <div className="text-center pt-2">
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-1.5 text-xs text-gray-400 hover:text-white transition py-2 px-3 rounded-lg min-h-[44px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Retornar ao Portal Principal</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
