import React, { Suspense } from 'react';
import { JoinRoomForm } from '@/components/entry/JoinRoomForm';

export default function EntrarPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-gray-500 animate-pulse">
          Carregando portal de entrada...
        </div>
      }
    >
      <JoinRoomForm />
    </Suspense>
  );
}
