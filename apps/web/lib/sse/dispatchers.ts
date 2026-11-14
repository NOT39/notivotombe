import {
  PresenceUser,
  RoomPageActions,
  RoomSnapshotPayload,
  RoomSseEvent,
} from './types';

export interface RoomSseDispatcher {
  readonly types: readonly string[];
  receive(event: RoomSseEvent, actions: RoomPageActions): void;
}

const sectionsDispatcher: RoomSseDispatcher = {
  types: ['section:created', 'section:deleted'],
  receive(_event, actions) {
    actions.refreshSections();
    actions.refreshChallenges();
  },
};

const challengesDispatcher: RoomSseDispatcher = {
  types: ['challenge:created', 'challenge:updated'],
  receive(_event, actions) {
    actions.refreshChallenges();
  },
};

const submissionsDispatcher: RoomSseDispatcher = {
  types: ['submission:created', 'submission:reviewed', 'moderation:alert'],
  receive(event, actions) {
    if (event.type !== 'moderation:alert') {
      actions.refreshChallenges();
    }
    actions.fetchPendingSubmissions();
  },
};

const membersDispatcher: RoomSseDispatcher = {
  types: ['member:promoted', 'member:demoted'],
  receive(_event, actions) {
    actions.fetchMembers();
    actions.fetchAuthMe();
    actions.refreshChallenges();
    actions.fetchPendingSubmissions();
  },
};

const rosterDispatcher: RoomSseDispatcher = {
  types: ['player:joined', 'player:left'],
  receive(_event, actions) {
    actions.fetchMembers();
  },
};

const presenceDispatcher: RoomSseDispatcher = {
  types: ['room:presence'],
  receive(event, actions) {
    const list = Array.isArray(event.payload)
      ? (event.payload as PresenceUser[])
      : [];
    actions.setPresenceList(list);
  },
};

const closureDispatcher: RoomSseDispatcher = {
  types: ['room:closed', 'room:purged'],
  receive(event, actions) {
    const payload = event.payload as { reason?: string } | null;
    actions.closeRoom(
      typeof payload?.reason === 'string' ? payload.reason : undefined,
    );
  },
};

const snapshotDispatcher: RoomSseDispatcher = {
  types: ['room:snapshot'],
  receive(event, actions) {
    if (event.payload && typeof event.payload === 'object') {
      const snapshot = event.payload as RoomSnapshotPayload;
      actions.applySnapshot?.(snapshot);
      if (Array.isArray(snapshot.presence)) {
        actions.setPresenceList(snapshot.presence);
      }
    }
  },
};

const DISPATCHERS: RoomSseDispatcher[] = [
  snapshotDispatcher,
  sectionsDispatcher,
  challengesDispatcher,
  submissionsDispatcher,
  membersDispatcher,
  rosterDispatcher,
  presenceDispatcher,
  closureDispatcher,
];

export function createRoomEventReceiver(dispatchers = DISPATCHERS) {
  const byType = new Map<string, RoomSseDispatcher>();
  for (const dispatcher of dispatchers) {
    for (const type of dispatcher.types) {
      byType.set(type, dispatcher);
    }
  }

  return {
    receive(event: RoomSseEvent, actions: RoomPageActions) {
      byType.get(event.type)?.receive(event, actions);
    },
  };
}
