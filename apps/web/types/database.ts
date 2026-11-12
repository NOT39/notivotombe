/**
 * Tipos TypeScript canônicos e interfaces do domínio do Notivotombe.
 */

export type UserRole = 'admin' | 'moderator' | 'player';
export type UserStatus = 'active' | 'blocked';
export type ChallengeType = 'individual' | 'collective';
export type ChallengeStatus = 'available' | 'locked' | 'completed';
export type ProofType = 'media' | 'in_person';
export type SubmissionStatus = 'pending' | 'approved' | 'rejected';

export interface Room {
  id: string;
  code: string;
  title: string;
  created_at: Date;
  updated_at: Date;
  expires_at: Date;
}

export interface RoomUser {
  id: string;
  room_id: string;
  username: string;
  password_hash: string | null;
  role: UserRole;
  status: UserStatus;
  created_at: Date;
  last_seen_at: Date;
}

export interface Section {
  id: string;
  room_id: string;
  title: string;
  order_index: number;
  created_at: Date;
}

export interface Challenge {
  id: string;
  room_id: string;
  section_id: string;
  title: string;
  description: string;
  type: ChallengeType;
  reward: string;
  status: ChallengeStatus;
  created_at: Date;
}

export interface ChallengeWithDetails extends Challenge {
  section_title?: string;
  locked_by_user_id?: string | null;
  is_rejected?: boolean;
}

export interface UserChallengeStatus {
  hasPendingSubmission: boolean;
  pendingChallengeId?: string | null;
  activeLockedChallengeId: string | null;
}

export interface ChallengeLock {
  challenge_id: string;
  user_id: string;
  room_id: string;
  locked_at: Date;
}

export interface ChallengeRejection {
  challenge_id: string;
  user_id: string;
  room_id: string;
  rejected_at: Date;
}

export interface Submission {
  id: string;
  room_id: string;
  challenge_id: string;
  user_id: string;
  proof_type: ProofType;
  media_path: string | null;
  description: string | null;
  status: SubmissionStatus;
  reviewed_by: string | null;
  rejection_reason: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface PendingSubmission {
  id: string;
  room_id: string;
  challenge_id: string;
  user_id: string;
  proof_type: ProofType;
  media_path: string | null;
  description: string | null;
  status: SubmissionStatus;
  created_at: Date | string;
  updated_at: Date | string;
  username: string;
  user_role: UserRole;
  challenge_title: string;
  challenge_type: ChallengeType;
  challenge_reward?: string;
  section_title?: string;
}

export interface BlockedUserRecord {
  challenge_id: string;
  user_id: string;
  room_id: string;
  rejected_at: Date | string;
  username: string;
  user_role: UserRole;
  challenge_title: string;
  challenge_type: ChallengeType;
  section_title?: string;
}
