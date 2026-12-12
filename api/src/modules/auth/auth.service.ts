import bcrypt from 'bcryptjs';
import { AppError, ForbiddenError, NotFoundError } from '@resqgrid/contracts';
import type { AppContext } from '../../http/register';
import { mapStaffUser, type UserRow } from '../../db/mappers';
import { areaName } from '../../services/jurisdiction';
import { signStaff } from '../../services/tokens';
import { writeAudit } from '../../services/audit';

// Compared against when the account does not exist, so a wrong account and a wrong password
// take the same time and return the same message.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 4);
const WRONG = 'Wrong account or password';

function issue(ctx: AppContext, user: UserRow, action: 'staff.login' | 'staff.demo_switch') {
  const now = Date.now();
  const { token, expiresAt } = signStaff(ctx.cfg, {
    id: user.id, role: user.role, jurisdictionType: user.jurisdiction_type, jurisdictionId: user.jurisdiction_id,
  }, now);
  writeAudit(ctx.db, { kind: 'staff', sub: user.id, role: user.role, jType: user.jurisdiction_type, jId: user.jurisdiction_id },
    action, 'user', user.id, undefined, undefined, now);
  const name = areaName(ctx.db, { type: user.jurisdiction_type, id: user.jurisdiction_id });
  return { token, expiresAt, user: mapStaffUser(user, name) };
}

function findUser(ctx: AppContext, identifier: string): UserRow | undefined {
  return ctx.db.prepare('SELECT * FROM users WHERE identifier = ? COLLATE NOCASE').get(identifier.trim()) as UserRow | undefined;
}

export async function loginStaff(ctx: AppContext, identifier: string, password: string) {
  const user = findUser(ctx, identifier);
  const ok = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok) throw new AppError('AUTH', WRONG);
  return issue(ctx, user, 'staff.login');
}

/** One-tap switch between seeded demo accounts. Only in DEMO_MODE; never accepts a password. */
export function demoSwitch(ctx: AppContext, identifier: string) {
  if (!ctx.cfg.DEMO_MODE) throw new ForbiddenError('The demo switch is only available in demo mode');
  const user = findUser(ctx, identifier);
  if (!user) throw new NotFoundError('No demo account with that name');
  return issue(ctx, user, 'staff.demo_switch');
}
