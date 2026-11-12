import React, { Suspense } from 'react';
import { JoinRoomForm } from '@/components/entry/JoinRoomForm';

interface EntrarComCodigoPageProps {
  params: {
    code: string;
  };
}

export default function EntrarComCodigoPage({
  params,
}: EntrarComCodigoPageProps) {
  const code = params.code ? decodeURIComponent(params.code).toUpperCase() : '';

  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-gray-500 animate-pulse">
          Carregando portal de entrada...
        </div>
      }
    >
      <JoinRoomForm initialCode={code} />
    </Suspense>
  );
}
