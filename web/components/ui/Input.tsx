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
        <label className="block text-xs font-semibold uppercase tracking-wider text-gray-300">
          {label}
          {props.required && <span className="text-ritual-flame ml-1">*</span>}
        </label>

        <div className="relative flex items-center">
          {icon && (
            <div className="absolute left-3.5 text-gray-400 pointer-events-none flex items-center">
              {icon}
            </div>
          )}

          <input
            ref={ref}
            type={inputType}
            className={`w-full rounded-xl bg-surface border text-base text-gray-100 placeholder:text-gray-500 py-3.5 px-4 transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-ritual-crimson focus:border-transparent disabled:opacity-50 disabled:bg-abyss ${
              icon ? 'pl-11' : ''
            } ${isPassword ? 'pr-11' : ''} ${
              error
                ? 'border-red-500/80 focus:ring-red-500'
                : 'border-surface-border hover:border-gray-600'
            } ${className}`}
            {...props}
          />

          {isPassword && (
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-1 p-2 min-w-[44px] min-h-[44px] flex items-center justify-center text-gray-400 hover:text-gray-200 transition focus:outline-none"
              tabIndex={-1}
              aria-label={showPassword ? 'Ocultar senha' : 'Exibir senha'}
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        {error ? (
          <p className="text-xs text-red-400 font-medium tracking-wide flex items-center gap-1 mt-1">
            {error}
          </p>
        ) : helperText ? (
          <p className="text-[11px] text-gray-500">{helperText}</p>
        ) : null}
      </div>
    );
  },
);

Input.displayName = 'Input';
