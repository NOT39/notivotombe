export type UserRole = 'admin' | 'moderator' | 'player';

export interface SessionPayload {
  userId: string;
  roomId: string;
  username: string;
  role: UserRole;
  [key: string]: unknown;
}

export const AUTH_COOKIE_NAME = 'notivotombe_session';
