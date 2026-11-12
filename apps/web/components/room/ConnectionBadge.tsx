'use client';

import React from 'react';
import { SocketConnectionStatus } from '@/lib/socket';
import { Wifi, WifiOff, RefreshCw } from 'lucide-react';

interface ConnectionBadgeProps {
  status: SocketConnectionStatus;
  className?: string;
  showText?: boolean;
}

export const ConnectionBadge: React.FC<ConnectionBadgeProps> = ({
  status,
  className = '',
  showText = true,
}) => {
  const configs = {
    connected: {
      color: 'bg-emerald-500',
      pingColor: 'bg-emerald-400',
      textColor: 'text-emerald-400',
      borderColor: 'border-emerald-500/30 bg-emerald-500/10',
      label: 'Sincronizado',
      icon: <Wifi className="w-3 h-3 text-emerald-400" />,
    },
    connecting: {
      color: 'bg-amber-500',
      pingColor: 'bg-amber-400',
      textColor: 'text-amber-400',
      borderColor: 'border-amber-500/30 bg-amber-500/10',
      label: 'Reconectando...',
      icon: <RefreshCw className="w-3 h-3 text-amber-400 animate-spin" />,
    },
    disconnected: {
      color: 'bg-red-500',
      pingColor: 'bg-red-400',
      textColor: 'text-red-400',
      borderColor: 'border-red-500/30 bg-red-500/10',
      label: 'Desconectado',
      icon: <WifiOff className="w-3 h-3 text-red-400" />,
    },
    error: {
      color: 'bg-red-600',
      pingColor: 'bg-red-500',
      textColor: 'text-red-400',
      borderColor: 'border-red-600/30 bg-red-600/10',
      label: 'Erro de Conexão',
      icon: <WifiOff className="w-3 h-3 text-red-400" />,
    },
  };

  const current = configs[status] || configs.disconnected;

  return (
    <div
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium transition-all ${current.borderColor} ${className}`}
      title={`Status da Conexão: ${current.label}`}
    >
      <span className="relative flex h-2 w-2">
        {status === 'connected' && (
          <span
            className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${current.pingColor}`}
          />
        )}
        <span
          className={`relative inline-flex rounded-full h-2 w-2 ${current.color}`}
        />
      </span>

      {showText && (
        <span
          className={`${current.textColor} text-[11px] font-semibold tracking-wide`}
        >
          {current.label}
        </span>
      )}
    </div>
  );
};
