-- Migration inicial: Tabelas, tipos, constraints e índices do Notivotombe

-- Extensão para geração de UUID
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Tipos ENUM
DO $$ BEGIN
    CREATE TYPE user_role AS ENUM ('admin', 'moderator', 'player');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE user_status AS ENUM ('active', 'blocked');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE challenge_type AS ENUM ('individual', 'collective');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE challenge_status AS ENUM ('available', 'locked', 'completed');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE proof_type AS ENUM ('media', 'in_person');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE submission_status AS ENUM ('pending', 'approved', 'rejected');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- 2. Tabela de Salas (rooms)
CREATE TABLE IF NOT EXISTS rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(12) NOT NULL UNIQUE,
    title VARCHAR(120) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours')
);

CREATE INDEX IF NOT EXISTS idx_rooms_code ON rooms(code);
CREATE INDEX IF NOT EXISTS idx_rooms_expires_at ON rooms(expires_at);

-- 3. Tabela de Usuários por Sala (room_users)
CREATE TABLE IF NOT EXISTS room_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    username VARCHAR(50) NOT NULL,
    password_hash TEXT NULL, -- Hash seguro Argon2id para admin/moderadores
    role user_role NOT NULL DEFAULT 'player',
    status user_status NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Unicidade de nome de usuário por sala (case-insensitive)
CREATE UNIQUE INDEX IF NOT EXISTS uq_room_users_username_lower ON room_users(room_id, LOWER(username));
CREATE INDEX IF NOT EXISTS idx_room_users_room_id ON room_users(room_id);
CREATE INDEX IF NOT EXISTS idx_room_users_role ON room_users(room_id, role);

-- 4. Tabela de Seções (sections)
CREATE TABLE IF NOT EXISTS sections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    title VARCHAR(120) NOT NULL,
    order_index INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sections_room_id ON sections(room_id, order_index);

-- 5. Tabela de Desafios (challenges)
CREATE TABLE IF NOT EXISTS challenges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    section_id UUID NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
    title VARCHAR(150) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    type challenge_type NOT NULL DEFAULT 'individual',
    reward TEXT NOT NULL DEFAULT '', -- Recompensa em texto livre (D-09)
    status challenge_status NOT NULL DEFAULT 'available',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_challenges_room_id ON challenges(room_id);
CREATE INDEX IF NOT EXISTS idx_challenges_section_id ON challenges(section_id);
CREATE INDEX IF NOT EXISTS idx_challenges_status ON challenges(room_id, status);

-- 6. Tabela de Travas Atômicas de Desafio Individual (challenge_locks)
-- Garante a regra D-02: o primeiro que clica para submeter trava individualmente
CREATE TABLE IF NOT EXISTS challenge_locks (
    challenge_id UUID PRIMARY KEY REFERENCES challenges(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES room_users(id) ON DELETE CASCADE,
    room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    locked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_challenge_locks_user ON challenge_locks(user_id);
CREATE INDEX IF NOT EXISTS idx_challenge_locks_room ON challenge_locks(room_id);

-- 7. Tabela de Requisições de Conclusão / Provas (submissions)
CREATE TABLE IF NOT EXISTS submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    challenge_id UUID NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES room_users(id) ON DELETE CASCADE,
    proof_type proof_type NOT NULL DEFAULT 'media',
    media_path TEXT NULL,
    description TEXT NULL,
    status submission_status NOT NULL DEFAULT 'pending',
    reviewed_by UUID NULL REFERENCES room_users(id) ON DELETE SET NULL,
    rejection_reason TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Regra de integridade: se proof_type = 'media', media_path é obrigatório
    CONSTRAINT chk_submissions_media_required CHECK (
        (proof_type = 'in_person') OR
        (proof_type = 'media' AND media_path IS NOT NULL AND length(trim(media_path)) > 0)
    )
);

CREATE INDEX IF NOT EXISTS idx_submissions_room_id ON submissions(room_id);
CREATE INDEX IF NOT EXISTS idx_submissions_challenge_id ON submissions(challenge_id);
CREATE INDEX IF NOT EXISTS idx_submissions_user_id ON submissions(user_id);
CREATE INDEX IF NOT EXISTS idx_submissions_status ON submissions(room_id, status);
