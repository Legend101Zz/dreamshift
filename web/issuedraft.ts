// Guard live remote updates against overwriting an active edit in the to-do detail editor (web/Issues.tsx, #7592).
// A clean, unfocused field adopts incoming updates; a focused or unsaved field keeps the user's text until blur saves it.

export type FieldSyncState = {
  value: string;
  lastSynced: string;
};

export const initFieldSync = (initial: string): FieldSyncState => ({
  value: initial,
  lastSynced: initial,
});

/** True when a remote update may overwrite the field: not focused and no unsaved local edit. */
export function shouldSyncField(state: FieldSyncState, focused: boolean): boolean {
  return !focused && state.value === state.lastSynced;
}

/** Apply an incoming remote value only when the field is idle and clean. */
export function applyRemoteField(state: FieldSyncState, incoming: string, focused: boolean): FieldSyncState {
  if (!shouldSyncField(state, focused)) return state;
  if (incoming === state.value && incoming === state.lastSynced) return state;
  return { value: incoming, lastSynced: incoming };
}

/** Mark a locally saved or reverted value as synchronized with the server. */
export const markFieldSynced = (value: string): FieldSyncState => ({
  value,
  lastSynced: value,
});
