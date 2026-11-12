'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Crown, ArrowLeft, Shield, AlertTriangle, PlusCircle } from 'lucide-react';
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
      errs.roomName = 'Informe o nome da câmara.';
    } else if (roomName.trim().length < 3) {
      errs.roomName = 'O nome da câmara deve ter pelo menos 3 caracteres.';
    } else if (roomName.trim().length > 50) {
      errs.roomName = 'O nome da câmara deve ter no máximo 50 caracteres.';
    }

    if (!adminUsername.trim()) {
      errs.adminUsername = 'Informe seu nome ou título de Mestre.';
    } else if (adminUsername.trim().length < 2) {
      errs.adminUsername = 'O nome deve ter pelo menos 2 caracteres.';
    } else if (adminUsername.trim().length > 30) {
      errs.adminUsername = 'O nome deve ter no máximo 30 caracteres.';
    }

    if (!adminPassword) {
      errs.adminPassword = 'Crie a senha de autoridade do Mestre.';
    } else if (adminPassword.length < 4) {
      errs.adminPassword = 'A senha deve conter ao menos 4 caracteres.';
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
        throw new Error(data.message || 'Falha ao erguer câmara ritualística.');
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
        err.message || 'Erro de conexão com o santuário. Tente novamente.',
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
          <Crown className="w-3.5 h-3.5 text-intention-crimson" />
          Mestre da Noite
        </span>
      </div>

      {/* Header */}
      <header className="space-y-1.5 text-center">
        <h1 className="font-ritual text-3xl sm:text-4xl text-bone-aged tracking-wide drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]">
          Erguer Nova Câmara
        </h1>
        <p className="text-xs text-bone-muted/80 max-w-sm mx-auto">
          Defina o título da câmara e suas credenciais de Mestre para reger os desafios e julgamentos.
        </p>
      </header>

      {/* Server Error Alert */}
      {serverError && (
        <div className="p-3.5 bg-red-950/70 border border-intention-crimson text-xs text-bone-aged flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-intention-flesh shrink-0 mt-0.5" />
          <span>{serverError}</span>
        </div>
      )}

      {/* Form Card (Torn Dark Paper) */}
      <form onSubmit={handleSubmit} className="torn-dark-paper p-6 sm:p-8 space-y-4" noValidate>
        <Input
          label="Nome da Câmara"
          placeholder="Ex: Mesa Hexatombe - Círculo Negro"
          value={roomName}
          onChange={(e) => {
            setRoomName(e.target.value);
            if (errors.roomName) setErrors({ ...errors, roomName: '' });
          }}
          error={errors.roomName}
          helperText="Título sagrado visível a todos os iniciados."
          required
        />

        <Input
          label="Seu Nome / Título (Mestre)"
          placeholder="Ex: Rafael, Oráculo da Noite..."
          value={adminUsername}
          onChange={(e) => {
            setAdminUsername(e.target.value);
            if (errors.adminUsername) setErrors({ ...errors, adminUsername: '' });
          }}
          error={errors.adminUsername}
          helperText="Identificação do Administrador da câmara."
          required
        />

        <Input
          label="Senha de Autoridade do Mestre"
          type="password"
          placeholder="••••••••"
          value={adminPassword}
          onChange={(e) => {
            setAdminPassword(e.target.value);
            if (errors.adminPassword) setErrors({ ...errors, adminPassword: '' });
          }}
          error={errors.adminPassword}
          helperText="Permite reaver seu posto de Mestre caso mude de dispositivo."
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
            actionLabel="erguer e conduzir uma câmara"
          />
        </div>

        {/* Submit */}
        <div className="pt-2">
          <Button
            type="submit"
            variant="primary"
            fullWidth
            isLoading={isSubmitting}
            icon={<PlusCircle className="w-4 h-4" />}
          >
            Fundar Câmara Ritual
          </Button>
        </div>
      </form>

      {/* Security Info Notice */}
      <div className="p-3.5 border border-intention-deep/50 bg-charcoal/60 text-bone-muted text-xs flex items-center gap-2.5 font-mono">
        <Shield className="w-4 h-4 text-intention-crimson shrink-0" />
        <span>
          A câmara gerará um código único e link direto de invocação para compartilhar com os participantes.
        </span>
      </div>
    </div>
  );
}
