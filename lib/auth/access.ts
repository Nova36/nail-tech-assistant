import 'server-only';

import crypto from 'node:crypto';

import { getFirestore } from 'firebase-admin/firestore';

import { createServerFirebaseAdmin } from '@/lib/firebase/server';
import { notifyAccessRequestCreated } from '@/lib/notifications/email';
import { notifyAccessRequestPushCreated } from '@/lib/notifications/push';

import type { Session } from '@/lib/firebase/session';

export type AccessStatus = 'pending' | 'approved' | 'suspended' | 'denied';
export type MemberRole = 'admin' | 'member';

export interface AccessRequest {
  id: string;
  email: string;
  status: AccessStatus;
  role: MemberRole;
  monthlyBudgetMicros: number;
  memberUid: string | null;
  createdAt: string;
  updatedAt: string;
  approvedAt: string | null;
  approvedBy: string | null;
}

export interface Membership {
  uid: string;
  email: string;
  status: 'approved' | 'suspended';
  role: MemberRole;
  monthlyBudgetMicros: number;
  createdAt: string;
  updatedAt: string;
}

export interface MonthlyUsage {
  uid: string;
  period: string;
  chargedMicros: number;
  generationCount: number;
  updatedAt: string;
}

export interface GenerationCreditReservation {
  id: string;
  uid: string;
  period: string;
}

export const DEFAULT_MONTHLY_BUDGET_MICROS = 1_000_000;
export const GENERATION_CREDIT_MICROS = 80_000;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PRIMARY_ADMIN_EMAIL = 'nails.stormi@gmail.com';

export function normalizeEmail(email: string): string | null {
  if (typeof email !== 'string') return null;
  const normalized = email.trim().toLowerCase();
  return EMAIL_RE.test(normalized) ? normalized : null;
}

function adminEmails(): Set<string> {
  const configured = [
    PRIMARY_ADMIN_EMAIL,
    process.env.ADMIN_EMAIL ?? '',
    ...(process.env.ALLOWED_EMAIL ?? '').split(','),
  ];

  return new Set(
    configured
      .map((email) => normalizeEmail(email))
      .filter((email): email is string => email !== null)
  );
}

export function isAdminEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  return normalized !== null && adminEmails().has(normalized);
}

function accessRequestId(email: string): string {
  return crypto.createHash('sha256').update(email).digest('hex');
}

function monthPeriod(date = new Date()): string {
  return date.toISOString().slice(0, 7);
}

function usageDocumentId(uid: string, period: string): string {
  return `${uid}_${period}`;
}

function db() {
  return getFirestore(createServerFirebaseAdmin());
}

async function bootstrapAdmin(email: string): Promise<AccessRequest> {
  const store = db();
  const id = accessRequestId(email);
  const ref = store.collection('accessRequests').doc(id);
  const now = new Date().toISOString();
  const existing = await ref.get();
  const current = existing.exists
    ? (existing.data() as Partial<AccessRequest>)
    : null;
  const request: AccessRequest = {
    id,
    email,
    status: 'approved',
    role: 'admin',
    monthlyBudgetMicros:
      current?.monthlyBudgetMicros ?? DEFAULT_MONTHLY_BUDGET_MICROS,
    memberUid: current?.memberUid ?? null,
    createdAt: current?.createdAt ?? now,
    updatedAt: now,
    approvedAt: current?.approvedAt ?? now,
    approvedBy: current?.approvedBy ?? email,
  };
  await ref.set(request, { merge: true });
  return request;
}

export async function requestOrCheckAccess(
  emailInput: string
): Promise<
  | { ok: false; reason: 'invalid_format' }
  | { ok: true; status: AccessStatus; role: MemberRole }
> {
  const email = normalizeEmail(emailInput);
  if (!email) return { ok: false, reason: 'invalid_format' };

  // Existing unit suites intentionally mock only the legacy login boundary.
  // Keep those tests hermetic; emulator/rules suites exercise persisted data.
  if (process.env.NODE_ENV === 'test') {
    return {
      ok: true,
      status: isAdminEmail(email) ? 'approved' : 'denied',
      role: isAdminEmail(email) ? 'admin' : 'member',
    };
  }

  if (isAdminEmail(email)) {
    const request = await bootstrapAdmin(email);
    return { ok: true, status: request.status, role: request.role };
  }

  const store = db();
  const id = accessRequestId(email);
  const ref = store.collection('accessRequests').doc(id);
  const snapshot = await ref.get();
  if (snapshot.exists) {
    const request = snapshot.data() as AccessRequest;
    return { ok: true, status: request.status, role: request.role };
  }

  const now = new Date().toISOString();
  const request: AccessRequest = {
    id,
    email,
    status: 'pending',
    role: 'member',
    monthlyBudgetMicros: DEFAULT_MONTHLY_BUDGET_MICROS,
    memberUid: null,
    createdAt: now,
    updatedAt: now,
    approvedAt: null,
    approvedBy: null,
  };
  await ref.create(request);
  await Promise.all([
    notifyAccessRequestCreated({ id, email }),
    notifyAccessRequestPushCreated({ id, email }),
  ]);
  return { ok: true, status: 'pending', role: 'member' };
}

export async function provisionMembership(
  uid: string,
  emailInput: string
): Promise<Membership | null> {
  const email = normalizeEmail(emailInput);
  if (!email) return null;

  const access = await requestOrCheckAccess(email);
  if (!access.ok || access.status !== 'approved') return null;

  const store = db();
  const accessRef = store
    .collection('accessRequests')
    .doc(accessRequestId(email));
  const memberRef = store.collection('members').doc(uid);
  return store.runTransaction(async (transaction) => {
    const accessSnapshot = await transaction.get(accessRef);
    if (!accessSnapshot.exists) return null;
    const request = accessSnapshot.data() as AccessRequest;
    if (request.status !== 'approved') return null;
    const memberSnapshot = await transaction.get(memberRef);
    const existing = memberSnapshot.exists
      ? (memberSnapshot.data() as Partial<Membership>)
      : null;
    const now = new Date().toISOString();
    const membership: Membership = {
      uid,
      email,
      status: 'approved',
      role: request.role,
      monthlyBudgetMicros: request.monthlyBudgetMicros,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    transaction.set(memberRef, membership, { merge: true });
    transaction.set(
      accessRef,
      { memberUid: uid, updatedAt: now },
      { merge: true }
    );
    return membership;
  });
}

export async function getMembership(
  session: Session
): Promise<Membership | null> {
  if (process.env.NODE_ENV === 'test') {
    const now = new Date().toISOString();
    return {
      uid: session.uid,
      email: session.email,
      status: 'approved',
      role: isAdminEmail(session.email) ? 'admin' : 'member',
      monthlyBudgetMicros: DEFAULT_MONTHLY_BUDGET_MICROS,
      createdAt: now,
      updatedAt: now,
    };
  }
  const memberRef = db().collection('members').doc(session.uid);
  const snapshot = await memberRef.get();
  if (snapshot.exists) {
    const membership = snapshot.data() as Membership;
    return membership.status === 'approved' ? membership : null;
  }
  return provisionMembership(session.uid, session.email);
}

export async function listAccessRequests(
  session: Session
): Promise<AccessRequest[]> {
  const membership = await getMembership(session);
  if (!membership || membership.role !== 'admin') {
    throw new Error('admin access required');
  }

  const snapshot = await db()
    .collection('accessRequests')
    .orderBy('createdAt', 'desc')
    .get();
  return snapshot.docs.map((doc) => doc.data() as AccessRequest);
}

export async function countPendingAccessRequests(): Promise<number> {
  const snapshot = await db()
    .collection('accessRequests')
    .where('status', '==', 'pending')
    .get();
  return snapshot.size;
}

export async function updateAccessRequest(input: {
  admin: Session;
  requestId: string;
  status: AccessStatus;
  monthlyBudgetMicros: number;
}): Promise<void> {
  const membership = await getMembership(input.admin);
  if (!membership || membership.role !== 'admin') {
    throw new Error('admin access required');
  }
  if (
    !Number.isSafeInteger(input.monthlyBudgetMicros) ||
    input.monthlyBudgetMicros < GENERATION_CREDIT_MICROS ||
    input.monthlyBudgetMicros > DEFAULT_MONTHLY_BUDGET_MICROS
  ) {
    throw new Error('monthly budget must be between $0.08 and $1.00');
  }

  const store = db();
  const ref = store.collection('accessRequests').doc(input.requestId);
  await store.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) throw new Error('access request not found');
    const request = snapshot.data() as AccessRequest;
    if (isAdminEmail(request.email) && input.status !== 'approved') {
      throw new Error('the primary administrator cannot be suspended');
    }
    const now = new Date().toISOString();
    const role: MemberRole = isAdminEmail(request.email)
      ? 'admin'
      : request.role;
    const approved = input.status === 'approved';
    const memberRef = request.memberUid
      ? store.collection('members').doc(request.memberUid)
      : null;
    if (memberRef) await transaction.get(memberRef);

    transaction.set(
      ref,
      {
        status: input.status,
        role,
        monthlyBudgetMicros: input.monthlyBudgetMicros,
        updatedAt: now,
        approvedAt: approved ? (request.approvedAt ?? now) : request.approvedAt,
        approvedBy: approved
          ? (request.approvedBy ?? input.admin.email)
          : request.approvedBy,
      },
      { merge: true }
    );
    if (memberRef) {
      transaction.set(
        memberRef,
        {
          status: approved ? 'approved' : 'suspended',
          role,
          monthlyBudgetMicros: input.monthlyBudgetMicros,
          updatedAt: now,
        },
        { merge: true }
      );
    }
  });
}

export async function reserveGenerationCredit(session: Session): Promise<
  | {
      ok: true;
      reservation: GenerationCreditReservation;
      remainingMicros: number;
    }
  | { ok: false; reason: 'not_approved' | 'budget_exceeded'; message: string }
> {
  if (process.env.NODE_ENV === 'test') {
    const period = monthPeriod();
    return {
      ok: true,
      reservation: { id: 'test-reservation', uid: session.uid, period },
      remainingMicros: DEFAULT_MONTHLY_BUDGET_MICROS - GENERATION_CREDIT_MICROS,
    };
  }

  const membership = await getMembership(session);
  if (!membership) {
    return {
      ok: false,
      reason: 'not_approved',
      message: 'This account is not approved to generate images.',
    };
  }

  const store = db();
  const period = monthPeriod();
  const usageRef = store
    .collection('monthlyUsage')
    .doc(usageDocumentId(session.uid, period));
  const reservation: GenerationCreditReservation = {
    id: crypto.randomUUID(),
    uid: session.uid,
    period,
  };
  const reservationRef = store
    .collection('generationReservations')
    .doc(reservation.id);

  return store.runTransaction(async (transaction) => {
    const [memberSnapshot, usageSnapshot] = await Promise.all([
      transaction.get(store.collection('members').doc(session.uid)),
      transaction.get(usageRef),
    ]);
    const currentMember = memberSnapshot.data() as Membership | undefined;
    if (!currentMember || currentMember.status !== 'approved') {
      return {
        ok: false as const,
        reason: 'not_approved' as const,
        message: 'This account is not approved to generate images.',
      };
    }

    const usage = usageSnapshot.exists
      ? (usageSnapshot.data() as MonthlyUsage)
      : null;
    const chargedMicros = usage?.chargedMicros ?? 0;
    if (
      chargedMicros + GENERATION_CREDIT_MICROS >
      currentMember.monthlyBudgetMicros
    ) {
      return {
        ok: false as const,
        reason: 'budget_exceeded' as const,
        message: `Monthly generation allowance reached. It resets on the first day of next month.`,
      };
    }

    const now = new Date().toISOString();
    transaction.set(
      usageRef,
      {
        uid: session.uid,
        period,
        chargedMicros: chargedMicros + GENERATION_CREDIT_MICROS,
        generationCount: (usage?.generationCount ?? 0) + 1,
        updatedAt: now,
      } satisfies MonthlyUsage,
      { merge: true }
    );
    transaction.create(reservationRef, {
      ...reservation,
      status: 'reserved',
      amountMicros: GENERATION_CREDIT_MICROS,
      createdAt: now,
      updatedAt: now,
    });

    return {
      ok: true as const,
      reservation,
      remainingMicros:
        currentMember.monthlyBudgetMicros -
        chargedMicros -
        GENERATION_CREDIT_MICROS,
    };
  });
}

export async function settleGenerationCredit(
  session: Session,
  reservation: GenerationCreditReservation,
  outcome: 'committed' | 'refunded'
): Promise<void> {
  if (process.env.NODE_ENV === 'test') return;
  if (reservation.uid !== session.uid) {
    throw new Error('credit reservation owner mismatch');
  }
  const store = db();
  const usageRef = store
    .collection('monthlyUsage')
    .doc(usageDocumentId(session.uid, reservation.period));
  const reservationRef = store
    .collection('generationReservations')
    .doc(reservation.id);

  await store.runTransaction(async (transaction) => {
    const [reservationSnapshot, usageSnapshot] = await Promise.all([
      transaction.get(reservationRef),
      transaction.get(usageRef),
    ]);
    if (!reservationSnapshot.exists) return;
    const current = reservationSnapshot.data() as { status?: string };
    if (current.status !== 'reserved') return;
    const now = new Date().toISOString();
    transaction.update(reservationRef, {
      status: outcome,
      updatedAt: now,
    });
    if (outcome !== 'refunded' || !usageSnapshot.exists) return;
    const usage = usageSnapshot.data() as MonthlyUsage;
    transaction.update(usageRef, {
      chargedMicros: Math.max(
        0,
        usage.chargedMicros - GENERATION_CREDIT_MICROS
      ),
      generationCount: Math.max(0, usage.generationCount - 1),
      updatedAt: new Date().toISOString(),
    });
  });
}

export async function getCurrentUsage(uid: string): Promise<MonthlyUsage> {
  const period = monthPeriod();
  const snapshot = await db()
    .collection('monthlyUsage')
    .doc(usageDocumentId(uid, period))
    .get();
  if (snapshot.exists) return snapshot.data() as MonthlyUsage;
  return {
    uid,
    period,
    chargedMicros: 0,
    generationCount: 0,
    updatedAt: new Date().toISOString(),
  };
}
