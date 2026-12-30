'use server';

import {
  enrollSchema,
  payFeesSchema,
  rollCallSchema,
  schoolClassSchema,
  schoolSettingsSchema,
  updateEnrollmentSchema,
  updateSchoolClassSchema,
  type FamilyDto,
  type SaleDto,
} from '@nagaw/shared';
import { redirect } from 'next/navigation';
import { apiErrorState } from '@/lib/api/form-error';
import { parseValues, type FormState } from '@/lib/auth/schemas';
import {
  amountOf,
  call,
  customerOf,
  id,
  jsonOf,
  shopOf,
  text,
  unreadable,
  whole,
} from '@/lib/workspace/trade-action';

/** A school (ADR-093): classes, registrations, monthly fees, roll call. */

export async function saveSchoolSettings(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return call(
    formData,
    'PUT',
    '/school/settings',
    () =>
      parseValues(schoolSettingsSchema, {
        startMonth: whole(formData, 'startMonth'),
        months: whole(formData, 'months'),
        dueDay: whole(formData, 'dueDay'),
      }),
    'Année enregistrée.',
  );
}

export async function saveClass(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const classId = text(formData, 'classId');
  if (classId && text(formData, 'archived') === '1') {
    const shop = await shopOf(formData);
    if (!shop.ok) return shop.error;
    const removed = await shop.send(
      'PATCH',
      `/school/classes/${encodeURIComponent(classId)}`,
      { archived: true },
    );
    if (!removed.ok) return apiErrorState(removed);
    redirect('/espace/classes');
  }
  return call(
    formData,
    classId ? 'PATCH' : 'POST',
    classId
      ? `/school/classes/${encodeURIComponent(classId)}`
      : '/school/classes',
    (shop) =>
      parseValues(classId ? updateSchoolClassSchema : schoolClassSchema, {
        name: text(formData, 'name'),
        section: text(formData, 'section'),
        monthlyFee:
          text(formData, 'monthlyFee') === ''
            ? Number.NaN
            : amountOf(text(formData, 'monthlyFee'), shop.currency),
        registrationFee: amountOf(
          text(formData, 'registrationFee'),
          shop.currency,
        ),
      }),
    classId ? 'Classe enregistrée.' : 'Classe ajoutée.',
  );
}

export async function callRoll(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return call(
    formData,
    'PUT',
    `/school/classes/${id(formData, 'classId')}/roll-call`,
    () =>
      parseValues(rollCallSchema, { absent: jsonOf(formData, 'absent') ?? 0 }),
    'Appel enregistré.',
  );
}

/** A new child, or one of the last year. */
export async function enrollPupil(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const studentId = text(formData, 'studentId') || null;
  const parent = studentId ? { id: null } : await customerOf(shop, formData);
  if ('error' in parent) return parent.error;
  const parsed = parseValues(enrollSchema, {
    clientOperationId: text(formData, 'clientOperationId'),
    studentId,
    customerId: parent.id,
    firstName: text(formData, 'firstName'),
    lastName: text(formData, 'lastName'),
    classId: text(formData, 'classId'),
    monthlyFee:
      text(formData, 'monthlyFee') === ''
        ? null
        : amountOf(text(formData, 'monthlyFee'), shop.currency),
    registrationFee:
      text(formData, 'registrationFee') === ''
        ? null
        : amountOf(text(formData, 'registrationFee'), shop.currency),
    firstMonth: text(formData, 'firstMonth') || null,
    pending: text(formData, 'pending') === '1',
  });
  if (!parsed.ok) return parsed.state;
  const enrolled = await shop.send<FamilyDto>(
    'POST',
    '/school/registrations',
    parsed.data,
  );
  if (!enrolled.ok) return apiErrorState(enrolled);
  redirect(
    parsed.data.pending
      ? '/espace/inscriptions'
      : `/espace/familles/${enrolled.data.customerId}`,
  );
}

/** « Valider », « Refuser ». */
export async function answerRegistration(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const status = text(formData, 'status');
  return call(
    formData,
    'PATCH',
    `/school/registrations/${id(formData, 'enrollmentId')}`,
    () => parseValues(updateEnrollmentSchema, { status }),
    status === 'active' ? 'Élève inscrit.' : 'Inscription retirée.',
  );
}

export async function savePupil(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return call(
    formData,
    'PATCH',
    `/school/registrations/${id(formData, 'enrollmentId')}`,
    (shop) =>
      parseValues(updateEnrollmentSchema, {
        firstName: text(formData, 'firstName'),
        lastName: text(formData, 'lastName'),
        classId: text(formData, 'classId'),
        monthlyFee:
          text(formData, 'monthlyFee') === ''
            ? Number.NaN
            : amountOf(text(formData, 'monthlyFee'), shop.currency),
        lastMonth: text(formData, 'lastMonth') || null,
      }),
    'Élève enregistré.',
  );
}

/** « Recevoir 25 000 F »: one receipt for the family. */
export async function payFees(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const enrollmentIds = jsonOf(formData, 'enrollmentIds');
  if (!enrollmentIds) return unreadable;
  const method = text(formData, 'feeMethod');
  const parsed = parseValues(payFeesSchema, {
    clientOperationId: text(formData, 'clientOperationId'),
    enrollmentIds,
    payment: {
      method,
      amount: whole(formData, 'amount'),
      provider:
        method === 'mobile_money'
          ? text(formData, 'feeProvider') || null
          : null,
      reference: text(formData, 'feeReference'),
    },
    restOn: text(formData, 'restOn') || null,
  });
  if (!parsed.ok) return parsed.state;
  const paid = await shop.send<SaleDto>(
    'POST',
    `/school/families/${id(formData, 'customerId')}/payments`,
    parsed.data,
  );
  if (!paid.ok) return apiErrorState(paid);
  redirect(`/espace/ventes/${paid.data.id}`);
}

/** WhatsApp opens beside: this only remembers the day. */
export async function markReminded(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return call(
    formData,
    'POST',
    `/school/families/${id(formData, 'customerId')}/reminders`,
    () => ({ ok: true, data: {} }),
    'Noté.',
  );
}
