'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Crown,
  Flame,
  KeyRound,
  LogIn,
  PlusCircle,
  Users,
  AlertTriangle,
  Clock,
} from 'lucide-react';
import { TermsNotice } from '@/components/ui/TermsNotice';

export default function HomePage() {
  const router = useRouter();
  const [entryMode, setEntryMode] = useState<'JOIN' | 'CREATE'>('JOIN');

  // Estado Join
  const [joinRoomCode, setJoinRoomCode] = useState('');
  const [joinUsername, setJoinUsername] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [joinTerms, setJoinTerms] = useState(false);

  // Estado Create
  const [createRoomName, setCreateRoomName] = useState('');
  const [createHostName, setCreateHostName] = useState('');
  const [createHostPassword, setCreateHostPassword] = useState('');
  const [createTerms, setCreateTerms] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanCode = joinRoomCode.trim().toUpperCase();
    if (!cleanCode) {
      setErrorMessage('Informe o código da câmara ritualística.');
      return;
    }
    if (!joinUsername.trim()) {
      setErrorMessage('Informe seu nome de iniciado.');
      return;
    }
    if (!joinPassword) {
      setErrorMessage('Defina sua senha de sangue.');
      return;
    }
    if (!joinTerms) {
      setErrorMessage('Você deve declarar ter 18 anos ou mais e aceitar os edictos.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomCode: cleanCode,
          username: joinUsername.trim(),
          password: joinPassword,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || data.message || 'Código de câmara inválido ou senha incorreta.');
      }

      router.push(`/sala/${cleanCode}`);
    } catch (err: any) {
      setErrorMessage(err.message || 'Erro ao atravessar o umbral.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!createRoomName.trim()) {
      setErrorMessage('Informe o nome da câmara.');
      return;
    }
    if (!createHostName.trim()) {
      setErrorMessage('Informe o nome do Administrador/Mestre.');
      return;
    }
    if (!createHostPassword) {
      setErrorMessage('Defina a senha de autoridade do Mestre.');
      return;
    }
    if (!createTerms) {
      setErrorMessage('Você deve declarar ter 18 anos ou mais e aceitar os edictos.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: createRoomName.trim(),
          hostUsername: createHostName.trim(),
          hostPassword: createHostPassword,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || data.message || 'Falha ao erguer a câmara ritualística.');
      }

      const data = await res.json();
      const roomCode = data.room?.code || data.code;
      if (roomCode) {
        router.push(`/sala/${roomCode}`);
      } else {
        router.push('/entrar');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Erro ao erguer a câmara.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full flex flex-col justify-center items-center py-6 sm:py-12">
      <div className="w-full max-w-lg space-y-6">
        {/* Título Principal */}
        <div className="text-center space-y-2">
          <span className="inline-block px-3 py-1 bg-intention-blood/40 border-l-4 border-intention-crimson text-[11px] font-bold uppercase tracking-[0.25em] text-bone-aged">
            Notivotombe • Santuário da Intenção
          </span>
          <h1 className="font-ritual text-4xl sm:text-5xl text-bone-aged tracking-wider drop-shadow-[0_4px_12px_rgba(0,0,0,0.9)]">
            NOTIVOTOMBE
          </h1>
          <p className="text-xs sm:text-sm text-bone-muted/80 max-w-sm mx-auto">
            Entre em uma câmara existente com o código sagrado ou erga uma nova câmara como Mestre.
          </p>
        </div>

        {/* Folha Rasgada de Entrada / Criação */}
        <div className="torn-dark-paper overflow-hidden">
          {/* Abas */}
          <div className="grid grid-cols-2 border-b border-intention-deep/70">
            <button
              type="button"
              onClick={() => {
                setEntryMode('JOIN');
                setErrorMessage(null);
              }}
              className={`py-4 px-4 text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2 transition ${
                entryMode === 'JOIN'
                  ? 'bg-intention-blood/60 text-bone-aged border-b-2 border-intention-crimson'
                  : 'bg-void/60 text-bone-muted/70 hover:text-bone-aged'
              }`}
            >
              <Users className="w-4 h-4" />
              Entrar em uma Sala
            </button>

            <button
              type="button"
              onClick={() => {
                setEntryMode('CREATE');
                setErrorMessage(null);
              }}
              className={`py-4 px-4 text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2 transition ${
                entryMode === 'CREATE'
                  ? 'bg-intention-blood/60 text-bone-aged border-b-2 border-intention-crimson'
                  : 'bg-void/60 text-bone-muted/70 hover:text-bone-aged'
              }`}
            >
              <Crown className="w-4 h-4" />
              Criar Nova Sala
            </button>
          </div>

          <div className="p-6 sm:p-8 space-y-5">
            {errorMessage && (
              <div className="p-3.5 bg-red-950/70 border border-intention-crimson text-xs text-bone-aged flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-intention-flesh shrink-0 mt-0.5" />
                <span className="leading-relaxed">{errorMessage}</span>
              </div>
            )}

            {entryMode === 'JOIN' ? (
              <form onSubmit={handleJoinSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs uppercase tracking-wider text-bone-aged font-bold mb-1.5">
                    Código da Sala
                  </label>
                  <input
                    type="text"
                    required
                    value={joinRoomCode}
                    onChange={(e) => setJoinRoomCode(e.target.value.toUpperCase())}
                    placeholder="Ex: NOT-4082"
                    className="w-full px-3.5 py-2.5 raw-input text-sm font-mono uppercase"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase tracking-wider text-bone-aged font-bold mb-1.5">
                    Seu Nome / Apelido
                  </label>
                  <input
                    type="text"
                    required
                    value={joinUsername}
                    onChange={(e) => setJoinUsername(e.target.value)}
                    placeholder="Digite seu nome de iniciado"
                    className="w-full px-3.5 py-2.5 raw-input text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase tracking-wider text-bone-aged font-bold mb-1.5">
                    Sua Senha de Sangue
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-intention-flesh absolute left-3.5 top-3" />
                    <input
                      type="password"
                      required
                      value={joinPassword}
                      onChange={(e) => setJoinPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-10 pr-3.5 py-2.5 raw-input text-sm"
                    />
                  </div>
                </div>

                <TermsNotice
                  checked={joinTerms}
                  onChange={setJoinTerms}
                  actionLabel="entrar na câmara"
                />

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3.5 visceral-btn text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2"
                  >
                    <Flame className="w-4 h-4" />
                    {loading ? 'Atravessando a Membrana...' : 'Entrar na Sala'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleCreateSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs uppercase tracking-wider text-bone-aged font-bold mb-1.5">
                    Nome da Sala
                  </label>
                  <input
                    type="text"
                    required
                    value={createRoomName}
                    onChange={(e) => setCreateRoomName(e.target.value)}
                    placeholder="Ex: Mesa Hexatombe - Sábado"
                    className="w-full px-3.5 py-2.5 raw-input text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs uppercase tracking-wider text-bone-aged font-bold mb-1.5">
                      Nome do Administrador
                    </label>
                    <input
                      type="text"
                      required
                      value={createHostName}
                      onChange={(e) => setCreateHostName(e.target.value)}
                      placeholder="Seu nome de Mestre"
                      className="w-full px-3.5 py-2.5 raw-input text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs uppercase tracking-wider text-bone-aged font-bold mb-1.5">
                      Senha do Administrador
                    </label>
                    <input
                      type="password"
                      required
                      value={createHostPassword}
                      onChange={(e) => setCreateHostPassword(e.target.value)}
                      placeholder="Senha do Mestre"
                      className="w-full px-3.5 py-2.5 raw-input text-sm"
                    />
                  </div>
                </div>

                <TermsNotice
                  checked={createTerms}
                  onChange={setCreateTerms}
                  actionLabel="erguer nova câmara"
                />

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3.5 visceral-btn text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2"
                  >
                    <PlusCircle className="w-4 h-4" />
                    {loading ? 'Erguendo a Câmara...' : 'Criar Nova Sala'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        {/* Rodapé de Informação Ritual */}
        <div className="text-center space-y-1.5 text-xs text-bone-muted/60">
          <p className="flex items-center justify-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-intention-crimson" />
            Salas efêmeras sem atividade por 24h são purgadas automaticamente
          </p>
          <p className="text-[11px] font-mono text-bone-muted/40">
            NOTIVOTOMBE • RITO DE PROVAÇÕES
          </p>
        </div>
      </div>
    </div>
  );
}
