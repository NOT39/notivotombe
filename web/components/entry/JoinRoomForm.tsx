'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  LogIn,
  KeyRound,
  ArrowLeft,
  Shield,
  AlertTriangle,
  Users,
  Clock,
} from 'lucide-react';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { TermsNotice } from '@/components/ui/TermsNotice';

interface JoinRoomFormProps {
  initialCode?: string;
}

export const JoinRoomForm: React.FC<JoinRoomFormProps> = ({
  initialCode = '',
}) => {
  const router = useRouter();
  const searchParams = useSearchParams();

  const queryCode = searchParams?.get('code') || '';
  const defaultCode = (initialCode || queryCode).trim().toUpperCase();

  const [roomCode, setRoomCode] = useState(defaultCode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isExpired, setIsExpired] = useState(false);
  const [expiredCode, setExpiredCode] = useState('');

  useEffect(() => {
    if (defaultCode) {
      setRoomCode((prev) => (prev ? prev : defaultCode));
    }
  }, [defaultCode]);

  const validate = () => {
    const errs: Record<string, string> = {};

    const cleanCode = roomCode.trim().toUpperCase();
    if (!cleanCode) {
      errs.roomCode = 'Informe o código da sala (ex: NOT-1234 ou 6 dígitos).';
    } else if (cleanCode.length < 3) {
      errs.roomCode = 'Código de sala inválido ou incompleto.';
    }

    if (!username.trim()) {
      errs.username = 'Informe seu nome ou apelido na festa.';
    } else if (username.trim().length < 2) {
      errs.username = 'O nome deve ter pelo menos 2 caracteres.';
    } else if (username.trim().length > 30) {
      errs.username = 'O nome deve ter no máximo 30 caracteres.';
    }

    if (!password) {
      errs.password =
        'Defina sua senha pessoal para proteger seu perfil nesta sala.';
    } else if (password.length < 4) {
      errs.password = 'A senha deve conter ao menos 4 caracteres.';
    }

    if (!acceptedTerms) {
      errs.terms = 'Você deve confirmar ter 18 anos ou mais e aceitar as regras.';
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setIsExpired(false);
    setExpiredCode('');

    if (!validate()) return;

    setIsSubmitting(true);
    try {
      const cleanCode = roomCode.trim().toUpperCase();
      const res = await fetch('/api/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomCode: cleanCode,
          username: username.trim(),
          password,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 410 || data?.expired) {
          setIsExpired(true);
          setExpiredCode(cleanCode);
        }
        throw new Error(
          data.error ||
            data.message ||
            'Código de sala incorreto ou senha inválida.',
        );
      }

      router.push(`/sala/${cleanCode}`);
    } catch (err: any) {
      setServerError(
        err.message ||
          'Não foi possível entrar na sala ritualística. Tente novamente.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 py-2">
      {/* Top Navigation */}
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-gray-400 hover:text-white transition py-2 px-2 -ml-2 rounded-lg min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar ao início</span>
        </Link>

        <span className="text-[11px] font-semibold text-ritual-flame uppercase tracking-widest flex items-center gap-1">
          <Users className="w-3.5 h-3.5" />
          Iniciação
        </span>
      </div>

      {/* Header */}
      <header className="space-y-1.5">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white flex items-center gap-2.5">
          <span>Entrar na Sala</span>
          <LogIn className="w-5 h-5 text-ritual-flame" />
        </h1>
        <p className="text-xs text-gray-400 leading-relaxed">
          Digite o código da sala fornecido pelo anfitrião, escolha seu apelido e defina sua senha individual de jogador.
        </p>
      </header>

      {/* Server Error Alert */}
      {serverError && (
        <div className="p-3.5 rounded-xl bg-red-950/40 border border-red-800/80 text-xs text-red-200 flex flex-col gap-2.5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{serverError}</span>
          </div>

          {isExpired && expiredCode && (
            <Link
              href={`/sala/${expiredCode}/encerrada`}
              className="mt-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 min-h-[44px] rounded-lg bg-surface hover:bg-surface-elevated text-ritual-flame border border-ritual-flame/40 text-xs font-bold transition"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Ver Detalhes do Expurgo 24h</span>
            </Link>
          )}
        </div>
      )}

      {/* Form Card */}
      <form onSubmit={handleSubmit} className="card-ritual space-y-4" noValidate>
        <Input
          label="Código da Sala"
          placeholder="Ex: NOT-4082"
          value={roomCode}
          onChange={(e) => {
            setRoomCode(e.target.value.toUpperCase());
            if (errors.roomCode) setErrors({ ...errors, roomCode: '' });
          }}
          error={errors.roomCode}
          helperText="Código alfanumérico gerado pelo Mestre da festa."
          required
        />

        <Input
          label="Seu Nome / Apelido"
          placeholder="Ex: Gabriel, Lari, Fantasma..."
          value={username}
          onChange={(e) => {
            setUsername(e.target.value);
            if (errors.username) setErrors({ ...errors, username: '' });
          }}
          error={errors.username}
          helperText="Como você será identificado nas provas e julgamentos."
          required
        />

        <Input
          label="Sua Senha Pessoal de Jogador"
          type="password"
          placeholder="Defina uma senha pessoal para esta sala"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (errors.password) setErrors({ ...errors, password: '' });
          }}
          error={errors.password}
          helperText="Impede que outro participante use seu nome ou envie provas por você."
          required
        />

        {/* Termos e Maioridade */}
        <div className="pt-2">
          <TermsNotice
            checked={acceptedTerms}
            onChange={(checked) => {
              setAcceptedTerms(checked);
              if (errors.terms) setErrors({ ...errors, terms: '' });
            }}
            error={errors.terms}
            actionLabel="entrar na sala e cumprir desafios"
          />
        </div>

        {/* Submit */}
        <div className="pt-2">
          <Button
            type="submit"
            variant="primary"
            fullWidth
            isLoading={isSubmitting}
            icon={<KeyRound className="w-4 h-4" />}
          >
            Adentrar ao Ritual
          </Button>
        </div>
      </form>

      {/* Identity Protection Notice */}
      <div className="p-3.5 rounded-xl border border-surface-border bg-surface/50 text-gray-400 text-xs flex items-center gap-2.5">
        <Shield className="w-4 h-4 text-ritual-flame shrink-0" />
        <span>
          Sua senha vincula seu navegador ao jogador. Se seu celular descarregar, basta reconectar com o mesmo nome e senha.
        </span>
      </div>
    </div>
  );
};
