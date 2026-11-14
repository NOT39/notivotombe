export type RoomConnectionStatus =
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'error';

export interface PresenceUser {
  userId: string;
  username: string;
  role: 'admin' | 'moderator' | 'player';
  connectedAt?: string;
}

export interface RoomSseEvent {
  type: string;
  roomId: string;
  payload: unknown;
}

export interface RoomRefreshActions {
  refreshSections: () => void;
  refreshChallenges: () => void;
  fetchMembers: () => void;
  fetchPendingSubmissions: () => void;
  fetchAuthMe: () => void;
  closeRoom: (reason?: string) => void;
  catchUp: () => void | Promise<unknown>;
}

export interface RoomPageActions extends RoomRefreshActions {
  setPresenceList: (users: PresenceUser[]) => void;
}
