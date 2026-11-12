import React from 'react';
import Link from 'next/link';
import {
  Flame,
  Skull,
  ShieldCheck,
  Trash2,
  Lock,
  ArrowLeft,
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
    <div className="w-full max-w-lg mx-auto flex flex-col gap-6 py-4 animate-in fade-in duration-300">
      {/* Top Bar Navigation */}
      <div className="flex items-center justify-between border-b border-intention-deep/50 pb-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-bone-muted hover:text-bone-aged transition py-2 px-2 -ml-2 rounded-lg min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4 text-intention-arterial" />
          <span>Voltar ao Santuário</span>
        </Link>

        <span className="text-[11px] font-mono uppercase tracking-widest text-bone-aged bg-intention-blood/40 px-2.5 py-1 rounded-none border border-intention-crimson">
          CÂMARA: {code || '---'}
        </span>
      </div>

      {/* Hero: A Chama se Apagou (Torn Dark Paper) */}
      <div className="torn-dark-paper p-8 text-center space-y-4">
        <div className="mx-auto w-16 h-16 bg-void border border-intention-crimson flex items-center justify-center shadow-xl">
          <Skull className="w-8 h-8 text-intention-crimson animate-pulse" />
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-bold uppercase tracking-wider bg-red-950/80 text-bone-aged border border-intention-crimson">
            <Clock className="w-3.5 h-3.5 text-intention-arterial" />
            <span>Ciclo Encerrado • Expurgo Concluído</span>
          </div>

          <h1 className="font-ritual text-3xl sm:text-4xl text-bone-aged tracking-wide drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
            A Chama se Apagou
          </h1>

          <p className="text-xs sm:text-sm text-bone-muted/80 max-w-sm mx-auto leading-relaxed">
            A câmara <span className="font-mono font-bold text-bone-aged">{code}</span> atingiu o fim do seu ciclo de 24 horas e foi consumida pelas trevas.
          </p>
        </div>
      </div>

      {/* Explicação da Efemeridade e Política D-06 */}
      <div className="p-5 space-y-3.5 border border-intention-deep/60 bg-charcoal/80 text-bone-muted">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-bone-aged">
          <ShieldCheck className="w-4 h-4 text-intention-arterial" />
          <span>Edictos de Sigilo & Expurgo (D-06)</span>
        </div>

        <p className="text-xs text-bone-muted/80 leading-relaxed font-sans">
          No <span className="text-bone-aged font-bold">Notivotombe</span>, todos os rituais são estritamente efêmeros. O expurgo irreversível foi consumado para preservar o sigilo dos iniciados:
        </p>

        <ul className="space-y-2.5 text-xs text-bone-muted font-mono">
          <li className="flex items-start gap-2.5">
            <Trash2 className="w-4 h-4 text-intention-arterial shrink-0 mt-0.5" />
            <span>
              <strong className="text-bone-aged">Mídias Incineradas:</strong> Todas as fotos e vídeos submetidos como prova foram permanentemente apagados dos discos.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-intention-crimson shrink-0 mt-0.5" />
            <span>
              <strong className="text-bone-aged">Registros Purgados:</strong> Provações, votos e senhas foram eliminados da memória da câmara.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <Flame className="w-4 h-4 text-intention-flesh shrink-0 mt-0.5" />
            <span>
              <strong className="text-bone-aged">Cinzas ao Vento:</strong> Nenhum dado da celebração permanece registrado no santuário.
            </span>
          </li>
        </ul>
      </div>

      {/* Ações */}
      <div className="space-y-3 pt-2">
        <Link
          href="/criar-sala"
          className="visceral-btn w-full min-h-[48px] py-3.5 px-5 text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2"
        >
          <Crown className="w-4 h-4" />
          <span>Erguer Nova Câmara</span>
        </Link>

        <Link
          href="/entrar"
          className="visceral-btn-secondary w-full min-h-[48px] py-3.5 px-5 text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2"
        >
          <LogIn className="w-4 h-4" />
          <span>Atravessar Outro Umbral</span>
        </Link>

        <div className="text-center pt-2">
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-1.5 text-xs text-bone-muted hover:text-bone-aged transition py-2 px-3 rounded-lg min-h-[44px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Retornar ao Santuário Inicial</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
