import React from 'react';

export const IntentionSigilWatermark: React.FC<{ className?: string }> = ({
  className = 'w-96 h-96',
}) => {
  return (
    <svg
      viewBox="0 0 240 240"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`pointer-events-none select-none opacity-15 ${className}`}
    >
      {/* Anel externo de suturas */}
      <circle
        cx="120"
        cy="120"
        r="108"
        stroke="#e11d48"
        strokeWidth="1.5"
        strokeDasharray="6 6"
      />
      <circle
        cx="120"
        cy="120"
        r="96"
        stroke="#881337"
        strokeWidth="2"
      />
      {/* Hexagrama anatômico de Hexatombe */}
      <polygon
        points="120,24 203,168 37,168"
        stroke="#dc2626"
        strokeWidth="1.8"
        fill="rgba(136,19,55,0.06)"
      />
      <polygon
        points="120,216 203,72 37,72"
        stroke="#b91c1c"
        strokeWidth="1.8"
        fill="rgba(185,28,28,0.06)"
      />
      {/* Olho / Núcleo Arterial da Intenção */}
      <path
        d="M65 120C82 92 158 92 175 120C158 148 82 148 65 120Z"
        stroke="#f43f5e"
        strokeWidth="2"
        fill="rgba(220,38,38,0.12)"
      />
      <circle
        cx="120"
        cy="120"
        r="14"
        stroke="#fef3c7"
        strokeWidth="1.5"
        fill="#881337"
      />
      <circle cx="120" cy="120" r="5" fill="#fef3c7" />
      {/* Linhas de tendões radiais */}
      <line x1="120" y1="12" x2="120" y2="54" stroke="#881337" strokeWidth="1.5" />
      <line x1="120" y1="186" x2="120" y2="228" stroke="#881337" strokeWidth="1.5" />
      <line x1="12" y1="120" x2="54" y2="120" stroke="#881337" strokeWidth="1.5" />
      <line x1="186" y1="120" x2="228" y2="120" stroke="#881337" strokeWidth="1.5" />
    </svg>
  );
};
