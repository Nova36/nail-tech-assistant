'use server';

import { revalidatePath } from 'next/cache';

import {
  DEFAULT_MONTHLY_BUDGET_MICROS,
  GENERATION_CREDIT_MICROS,
  updateAccessRequest,
  type AccessStatus,
} from '@/lib/auth/access';
import { getSessionForServerAction } from '@/lib/firebase/session';

const VALID_STATUSES = new Set<AccessStatus>([
  'pending',
  'approved',
  'suspended',
  'denied',
]);

export async function updateMemberAction(formData: FormData): Promise<void> {
  const admin = await getSessionForServerAction();
  if (!admin) throw new Error('sign in required');

  const requestId = String(formData.get('requestId') ?? '').trim();
  const rawStatus = String(formData.get('status') ?? '').trim();
  const budgetDollars = Number(formData.get('monthlyBudgetDollars'));
  if (!requestId || !VALID_STATUSES.has(rawStatus as AccessStatus)) {
    throw new Error('invalid member update');
  }
  if (!Number.isFinite(budgetDollars) || budgetDollars <= 0) {
    throw new Error('monthly budget must be greater than zero');
  }

  const monthlyBudgetMicros = Math.round(budgetDollars * 1_000_000);
  if (monthlyBudgetMicros < GENERATION_CREDIT_MICROS) {
    throw new Error('monthly budget must cover at least one generation');
  }
  if (monthlyBudgetMicros > DEFAULT_MONTHLY_BUDGET_MICROS) {
    throw new Error('monthly budget cannot exceed $1.00');
  }

  await updateAccessRequest({
    admin,
    requestId,
    status: rawStatus as AccessStatus,
    monthlyBudgetMicros,
  });
  revalidatePath('/admin/members');
}
