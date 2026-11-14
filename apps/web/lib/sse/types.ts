import type { UserChallengeStatus, UserRole } from '@/types/database';

export type RoomConnectionStatus =
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'error';

export interface PresenceUser {
  userId: string;
  username: string;
  role: UserRole;
  connectedAt?: string;
}

export interface RoomSseEvent {
  type: string;
  roomId: string;
  payload: unknown;
}

export interface RoomSnapshotPayload {
  user?: {
    id: string;
    roomId?: string;
    username: string;
    role: UserRole;
  };
  users?: unknown[];
  sections?: unknown[];
  challenges?: unknown[];
  userStatus?: UserChallengeStatus | null;
  myApprovedSubmissions?: unknown[];
  pendingSubmissions?: unknown[];
  presence?: PresenceUser[];
}

export interface RoomRefreshActions {
  refreshSections: () => void;
  refreshChallenges: () => void;
  fetchMembers: () => void;
  fetchPendingSubmissions: () => void;
  fetchAuthMe: () => void;
  closeRoom: (reason?: string) => void;
  catchUp: () => void | Promise<unknown>;
  applySnapshot?: (snapshot: RoomSnapshotPayload) => void;
}

export interface RoomPageActions extends RoomRefreshActions {
  setPresenceList: (users: PresenceUser[]) => void;
}
