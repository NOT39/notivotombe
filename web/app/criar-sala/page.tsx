'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Crown, Sparkles, ArrowLeft, Shield, AlertTriangle } from 'lucide-react';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { TermsNotice } from '@/components/ui/TermsNotice';

export default function CriarSalaPage() {
  const router = useRouter();

  const [roomName, setRoomName] = useState('');
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const validate = () => {
    const errs: Record<string, string> = {};

    if (!roomName.trim()) {
      errs.roomName = 'Informe o nome da sala ritual.';
    } else if (roomName.trim().length < 3) {
      errs.roomName = 'O nome da sala deve ter pelo menos 3 caracteres.';
    } else if (roomName.trim().length > 50) {
      errs.roomName = 'O nome da sala deve ter no máximo 50 caracteres.';
    }

    if (!adminUsername.trim()) {
      errs.adminUsername = 'Informe seu nome ou apelido de anfitrião.';
    } else if (adminUsername.trim().length < 2) {
      errs.adminUsername = 'O nome de usuário deve ter pelo menos 2 caracteres.';
    } else if (adminUsername.trim().length > 30) {
      errs.adminUsername = 'O nome de usuário deve ter no máximo 30 caracteres.';
    }

    if (!adminPassword) {
      errs.adminPassword = 'Crie uma senha de acesso para o administrador.';
    } else if (adminPassword.length < 4) {
      errs.adminPassword = 'A senha deve conter ao menos 4 caracteres.';
    }

    if (!acceptedTerms) {
      errs.terms = 'Você deve confirmar ter 18 anos ou mais e aceitar os termos.';
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);

    if (!validate()) return;

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: roomName.trim(),
          hostUsername: adminUsername.trim(),
          hostPassword: adminPassword,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Falha ao criar sala ritualística.');
      }

      const data = await res.json();
      const roomCode = data.room?.code || data.code;
      if (roomCode) {
        router.push(`/sala/${roomCode}`);
      } else {
        router.push('/entrar');
      }
    } catch (err: any) {
      setServerError(
        err.message || 'Erro de conexão com o servidor. Tente novamente.',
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
          <Crown className="w-3.5 h-3.5" />
          Mestre da Noite
        </span>
      </div>

      {/* Header */}
      <header className="space-y-1.5">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white flex items-center gap-2.5">
          <span>Criar Nova Sala</span>
          <Sparkles className="w-5 h-5 text-ritual-flame" />
        </h1>
        <p className="text-xs text-gray-400 leading-relaxed">
          Defina o nome da festa e suas credenciais de anfitrião (Mestre). Você terá controle total sobre os desafios e moderação.
        </p>
      </header>

      {/* Server Error Alert */}
      {serverError && (
        <div className="p-3.5 rounded-xl bg-red-950/40 border border-red-800/80 text-xs text-red-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <span>{serverError}</span>
        </div>
      )}

      {/* Form Card */}
      <form onSubmit={handleSubmit} className="card-ritual space-y-4" noValidate>
        <Input
          label="Nome da Sala"
          placeholder="Ex: Aniversário da Bru, Baile Noturno..."
          value={roomName}
          onChange={(e) => {
            setRoomName(e.target.value);
            if (errors.roomName) setErrors({ ...errors, roomName: '' });
          }}
          error={errors.roomName}
          helperText="O nome que todos os convidados verão ao entrar."
          required
        />

        <Input
          label="Seu Nome / Apelido (Mestre)"
          placeholder="Ex: Not, Rafael, Rainha da Noite..."
          value={adminUsername}
          onChange={(e) => {
            setAdminUsername(e.target.value);
            if (errors.adminUsername) setErrors({ ...errors, adminUsername: '' });
          }}
          error={errors.adminUsername}
          helperText="Identificação pública do administrador da sala."
          required
        />

        <Input
          label="Senha de Acesso do Administrador"
          type="password"
          placeholder="Digite sua senha de anfitrião"
          value={adminPassword}
          onChange={(e) => {
            setAdminPassword(e.target.value);
            if (errors.adminPassword) setErrors({ ...errors, adminPassword: '' });
          }}
          error={errors.adminPassword}
          helperText="Usada para reconectar como anfitrião caso saia ou troque de aba."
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
            actionLabel="criar e conduzir uma sala"
          />
        </div>

        {/* Submit */}
        <div className="pt-2">
          <Button
            type="submit"
            variant="primary"
            fullWidth
            isLoading={isSubmitting}
            icon={<Crown className="w-4 h-4" />}
          >
            Fundar Sala Ritual
          </Button>
        </div>
      </form>

      {/* Security Info Notice */}
      <div className="p-3.5 rounded-xl border border-surface-border bg-surface/50 text-gray-400 text-xs flex items-center gap-2.5">
        <Shield className="w-4 h-4 text-ritual-flame shrink-0" />
        <span>
          A sala gera um código único e link direto para compartilhar com os participantes da festa.
        </span>
      </div>
    </div>
  );
}
