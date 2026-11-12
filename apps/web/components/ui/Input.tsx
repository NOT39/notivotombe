'use client';

import React, { forwardRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  helperText?: string;
  icon?: React.ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      error,
      helperText,
      icon,
      type = 'text',
      className = '',
      ...props
    },
    ref,
  ) => {
    const [showPassword, setShowPassword] = useState(false);
    const isPassword = type === 'password';
    const inputType = isPassword ? (showPassword ? 'text' : 'password') : type;

    return (
      <div className="w-full space-y-1.5">
        <label className="block text-xs uppercase tracking-wider text-bone-aged font-bold">
          {label}
          {props.required && <span className="text-intention-arterial ml-1">*</span>}
        </label>

        <div className="relative flex items-center">
          {icon && (
            <div className="absolute left-3.5 text-intention-flesh pointer-events-none flex items-center">
              {icon}
            </div>
          )}

          <input
            ref={ref}
            type={inputType}
            className={`w-full raw-input text-sm text-bone-aged placeholder:text-bone-muted/40 py-3 px-3.5 transition-all duration-150 disabled:opacity-50 ${
              icon ? 'pl-10' : ''
            } ${isPassword ? 'pr-11' : ''} ${
              error
                ? 'border-red-600 focus:border-red-500'
                : 'focus:border-intention-arterial'
            } ${className}`}
            {...props}
          />

          {isPassword && (
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-1 p-2 min-w-[44px] min-h-[44px] flex items-center justify-center text-bone-muted hover:text-bone-aged transition focus:outline-none"
              tabIndex={-1}
              aria-label={showPassword ? 'Ocultar senha' : 'Exibir senha'}
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4 text-intention-flesh" />
              ) : (
                <Eye className="w-4 h-4 text-intention-flesh" />
              )}
            </button>
          )}
        </div>

        {error ? (
          <p className="text-xs text-intention-flesh font-medium tracking-wide flex items-center gap-1 mt-1">
            {error}
          </p>
        ) : helperText ? (
          <p className="text-[11px] text-bone-muted/70">{helperText}</p>
        ) : null}
      </div>
    );
  },
);

Input.displayName = 'Input';
