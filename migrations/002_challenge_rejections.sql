-- Migration 002: Tabela de Bloqueio de Desafios por Rejeição (Regras D-03 e D-07)
-- Solicitantes rejeitados ficam impedidos de tentar novamente o desafio na sala até liberação pelo Admin

CREATE TABLE IF NOT EXISTS challenge_rejections (
    challenge_id UUID NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES room_users(id) ON DELETE CASCADE,
    room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    rejected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (challenge_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_challenge_rejections_room ON challenge_rejections(room_id);
CREATE INDEX IF NOT EXISTS idx_challenge_rejections_user ON challenge_rejections(user_id);
