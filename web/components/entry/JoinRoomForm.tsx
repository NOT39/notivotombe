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
  Flame,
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
      errs.roomCode = 'Informe o código da sala (ex: NOT-1234).';
    } else if (cleanCode.length < 3) {
      errs.roomCode = 'Código de sala inválido ou incompleto.';
    }

    if (!username.trim()) {
      errs.username = 'Informe seu nome ou apelido de iniciado.';
    } else if (username.trim().length < 2) {
      errs.username = 'O nome deve ter pelo menos 2 caracteres.';
    } else if (username.trim().length > 30) {
      errs.username = 'O nome deve ter no máximo 30 caracteres.';
    }

    if (!password) {
      errs.password = 'Defina sua senha de sangue individual.';
    } else if (password.length < 4) {
      errs.password = 'A senha deve conter ao menos 4 caracteres.';
    }

    if (!acceptedTerms) {
      errs.terms = 'Você deve confirmar ter 18 anos ou mais e aceitar os edictos.';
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
          'Não foi possível atravessar o umbral. Tente novamente.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-lg mx-auto flex flex-col gap-6 py-2">
      {/* Top Navigation */}
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-bone-muted hover:text-bone-aged transition py-2 px-2 -ml-2 rounded-lg min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4 text-intention-arterial" />
          <span>Voltar ao Santuário</span>
        </Link>

        <span className="text-[11px] font-bold text-bone-aged uppercase tracking-widest flex items-center gap-1">
          <Users className="w-3.5 h-3.5 text-intention-crimson" />
          Iniciação
        </span>
      </div>

      {/* Header */}
      <header className="space-y-1.5 text-center">
        <h1 className="font-ritual text-3xl sm:text-4xl text-bone-aged tracking-wide drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]">
          Entrar na Sala
        </h1>
        <p className="text-xs text-bone-muted/80 max-w-sm mx-auto">
          Digite o código da câmara ritualística, seu nome de iniciado e sua senha pessoal de acesso.
        </p>
      </header>

      {/* Server Error Alert */}
      {serverError && (
        <div className="p-3.5 bg-red-950/70 border border-intention-crimson text-xs text-bone-aged flex flex-col gap-2.5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-intention-flesh shrink-0 mt-0.5" />
            <span className="leading-relaxed">{serverError}</span>
          </div>

          {isExpired && expiredCode && (
            <Link
              href={`/sala/${expiredCode}/encerrada`}
              className="mt-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 min-h-[44px] visceral-btn-secondary text-xs font-bold transition"
            >
              <Clock className="w-3.5 h-3.5 text-intention-crimson" />
              <span>Ver Detalhes do Expurgo 24h</span>
            </Link>
          )}
        </div>
      )}

      {/* Form Card (Torn Paper) */}
      <form onSubmit={handleSubmit} className="torn-dark-paper p-6 sm:p-8 space-y-4" noValidate>
        <Input
          label="Código da Sala"
          placeholder="Ex: NOT-4082"
          value={roomCode}
          onChange={(e) => {
            setRoomCode(e.target.value.toUpperCase());
            if (errors.roomCode) setErrors({ ...errors, roomCode: '' });
          }}
          error={errors.roomCode}
          helperText="Código alfanumérico da câmara."
          required
        />

        <Input
          label="Seu Nome / Apelido"
          placeholder="Ex: Arthur Cervero"
          value={username}
          onChange={(e) => {
            setUsername(e.target.value);
            if (errors.username) setErrors({ ...errors, username: '' });
          }}
          error={errors.username}
          helperText="Identificação nas provas e julgamentos."
          required
        />

        <Input
          label="Sua Senha de Sangue"
          type="password"
          placeholder="••••••••"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (errors.password) setErrors({ ...errors, password: '' });
          }}
          error={errors.password}
          helperText="Protege seu perfil de iniciado contra impostores."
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
            icon={<Flame className="w-4 h-4" />}
          >
            Atravessar o Umbral
          </Button>
        </div>
      </form>

      {/* Identity Protection Notice */}
      <div className="p-3.5 border border-intention-deep/50 bg-charcoal/60 text-bone-muted text-xs flex items-center gap-2.5 font-mono">
        <Shield className="w-4 h-4 text-intention-crimson shrink-0" />
        <span>
          Sua senha vincula sua identidade à câmara. Se desconectar, retorne com as mesmas credenciais.
        </span>
      </div>
    </div>
  );
};
