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
    'relative inline-flex items-center justify-center font-bold uppercase tracking-wider text-xs transition-all duration-150 active:scale-[0.98] focus:outline-none disabled:opacity-50 disabled:pointer-events-none disabled:active:scale-100 min-h-[44px]';

  const variantStyles = {
    primary: 'visceral-btn text-bone-aged',
    secondary: 'visceral-btn-secondary text-bone-muted',
    ghost:
      'bg-transparent text-bone-muted hover:text-bone-aged hover:bg-intention-deep/20',
    danger:
      'bg-red-950/80 border border-intention-crimson text-bone-aged hover:bg-red-900/80 focus:ring-2 focus:ring-intention-crimson',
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
