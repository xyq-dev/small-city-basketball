/** Product cooling-off choice, not a statutory period. Final closure is irreversible. */
export type AccountClosureStatus = 'PENDING' | 'BLOCKED' | 'CANCELLED' | 'EXPIRED_AUTH' | 'CLOSED';
export interface AccountClosureData {
  id: string;
  version: number;
  status: AccountClosureStatus;
  coolingOffDays: number;
  requestedAt: string;
  executeAfter: string;
  finishedAt: string | null;
  blockers: string[];
}
export interface AccountClosureWorkspace {
  enabled: boolean;
  request: AccountClosureData | null;
  notice: 'HISTORY_RETAINED_AND_RESTORE_QUARANTINE_REQUIRED';
}
/** Exactly one, current legacy password OR a fresh action-scoped mobile proof. */
export type AccountClosureCredential =
  { password: string; reauthToken?: never } | { reauthToken: string; password?: never };
export type AccountClosureRequestInput = {
  clientRequestId: string;
  coolingOffDays?: number;
} & AccountClosureCredential;
export type AccountClosureCancelInput = {
  clientRequestId: string;
  requestId: string;
  expectedVersion: number;
} & AccountClosureCredential;
