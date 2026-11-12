'use client';

import React from 'react';
import { Loader2 } from 'lucide-react';

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  isLoading?: boolean;
  fullWidth?: boolean;
  icon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  isLoading = false,
  fullWidth = false,
  icon,
  className = '',
  disabled,
  ...props
}) => {
  const baseStyles =
    'relative inline-flex items-center justify-center font-semibold rounded-xl text-sm transition-all duration-150 active:scale-[0.98] focus:outline-none disabled:opacity-50 disabled:pointer-events-none disabled:active:scale-100';

  const variantStyles = {
    primary:
      'bg-gradient-to-r from-ritual-crimson to-ritual-blood text-white shadow-lg shadow-ritual-crimson/25 hover:brightness-110 focus:ring-2 focus:ring-ritual-crimson focus:ring-offset-2 focus:ring-offset-void',
    secondary:
      'bg-surface border border-surface-border text-gray-200 hover:bg-surface-elevated hover:text-white focus:ring-2 focus:ring-surface-border',
    ghost:
      'bg-transparent text-gray-400 hover:text-gray-100 hover:bg-surface/50',
    danger:
      'bg-red-950/60 border border-red-800/80 text-red-200 hover:bg-red-900/60 focus:ring-2 focus:ring-red-600',
  };

  const widthStyle = fullWidth ? 'w-full' : '';
  const paddingStyle = 'py-3.5 px-5';

  return (
    <button
      className={`${baseStyles} ${variantStyles[variant]} ${widthStyle} ${paddingStyle} ${className}`}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading ? (
        <span className="flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-current" />
          <span>Processando...</span>
        </span>
      ) : (
        <span className="flex items-center justify-center gap-2">
          {icon && <span className="shrink-0">{icon}</span>}
          <span>{children}</span>
        </span>
      )}
    </button>
  );
};
