import type { Claims } from '@resqgrid/contracts';

/** Who is making the request. Set by the authenticate middleware on every request. */
export type Actor = Claims | { kind: 'anonymous' };
export type StaffActor = Extract<Actor, { kind: 'staff' }>;
export type CitizenActor = Extract<Actor, { kind: 'citizen' }>;
export type GuestActor = Extract<Actor, { kind: 'guest' }>;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      actor: Actor;
    }
  }
}
