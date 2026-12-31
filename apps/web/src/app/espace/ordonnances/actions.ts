'use server';

import {
  countLotSchema,
  createInsurerSchema,
  createPrescriptionSchema,
  parseExpiry,
  pharmacySettingsSchema,
  PRODUCT_PHOTO_MAX_BYTES,
  PRODUCT_PHOTO_TYPES,
  receiveLotSchema,
  servePrescriptionSchema,
  settleClaimsSchema,
  updateInsurerSchema,
  updateLotSchema,
  updatePrescriptionSchema,
  verifyPrescriptionSchema,
  withdrawLotSchema,
  type PrescriptionDto,
  type SaleDto,
} from '@nagaw/shared';
import { refresh } from 'next/cache';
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

/** A pharmacy (ADR-094): lots, prescriptions, insurances. */

/** « 12 », « 2,5 »: NaN when unreadable. */
const quantityOf = (formData: FormData, name: string) => {
  const typed = text(formData, name).replace(/\s/g, '').replace(',', '.');
  return typed === '' ? Number.NaN : Number(typed);
};
const moneyIn = (formData: FormData, prefix: string) => {
  const method = text(formData, `${prefix}Method`);
  return {
    method,
    provider:
      method === 'mobile_money'
        ? text(formData, `${prefix}Provider`) || null
        : null,
    reference: text(formData, `${prefix}Reference`),
  };
};

export async function savePharmacySettings(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const pharmacists = jsonOf(formData, 'pharmacists');
  if (!pharmacists) return unreadable;
  return call(
    formData,
    'PUT',
    '/pharmacy/settings',
    () =>
      parseValues(pharmacySettingsSchema, {
        rows: whole(formData, 'rows'),
        columns: whole(formData, 'columns'),
        alertDays: whole(formData, 'alertDays'),
        pharmacists,
      }),
    'Réglages enregistrés.',
  );
}

export async function receiveLot(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return call(
    formData,
    'POST',
    `/pharmacy/products/${id(formData, 'productId')}/lots`,
    (shop) =>
      parseValues(receiveLotSchema, {
        clientOperationId: text(formData, 'clientOperationId'),
        code: text(formData, 'code'),
        expiresOn: parseExpiry(text(formData, 'expiresOn')) ?? '',
        quantity: quantityOf(formData, 'quantity'),
        place: text(formData, 'place') || null,
        fromStock: text(formData, 'fromStock') === '1',
        unitCost: text(formData, 'unitCost')
          ? amountOf(text(formData, 'unitCost'), shop.currency)
          : null,
        supplierId: text(formData, 'supplierId') || null,
      }),
    'Lot rangé.',
  );
}

/** Its place, or « Mettre devant ». */
export async function changeLot(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const front = text(formData, 'front');
  return call(
    formData,
    'PATCH',
    `/pharmacy/lots/${id(formData, 'lotId')}`,
    () =>
      parseValues(
        updateLotSchema,
        front
          ? { front: front === '1' }
          : { place: text(formData, 'place') || null },
      ),
    front ? 'Noté.' : 'Lot déplacé.',
  );
}

export async function countLot(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return call(
    formData,
    'POST',
    `/pharmacy/lots/${id(formData, 'lotId')}/count`,
    () =>
      parseValues(countLotSchema, {
        quantity: quantityOf(formData, 'counted'),
      }),
    'Compte enregistré.',
  );
}

export async function withdrawLot(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return call(
    formData,
    'POST',
    `/pharmacy/lots/${id(formData, 'lotId')}/withdraw`,
    () =>
      parseValues(withdrawLotSchema, {
        clientOperationId: text(formData, 'clientOperationId'),
        quantity: quantityOf(formData, 'quantity'),
        reason: text(formData, 'reason'),
      }),
    'Sorti du stock.',
  );
}

// --- The prescriptions ---------------------------------------------------------

export async function savePrescription(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const lines = jsonOf(formData, 'lines');
  if (!lines) return unreadable;
  const typedDay = text(formData, 'prescribedOn');
  const known = text(formData, 'prescriptionId');
  if (known) {
    const parsed = parseValues(updatePrescriptionSchema, {
      prescriber: text(formData, 'prescriber'),
      prescribedOn: typedDay || null,
      lines,
    });
    if (!parsed.ok) return parsed.state;
    const saved = await shop.send(
      'PATCH',
      `/pharmacy/prescriptions/${encodeURIComponent(known)}`,
      parsed.data,
    );
    if (!saved.ok) return apiErrorState(saved);
    refresh();
    return { status: 'success', message: 'Ordonnance enregistrée.' };
  }
  const patient = await customerOf(shop, formData);
  if ('error' in patient) return patient.error;
  const parsed = parseValues(createPrescriptionSchema, {
    clientOperationId: text(formData, 'clientOperationId'),
    customerId: patient.id ?? '',
    prescriber: text(formData, 'prescriber'),
    prescribedOn: typedDay || null,
    lines,
  });
  if (!parsed.ok) return parsed.state;
  const created = await shop.send<PrescriptionDto>(
    'POST',
    '/pharmacy/prescriptions',
    parsed.data,
  );
  if (!created.ok) return apiErrorState(created);
  redirect(`/espace/ordonnances/${created.data.id}`);
}

/** « Qui paie quoi »: who insures, and how much. */
export async function shareWithInsurance(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const insurerId = text(formData, 'insurerId') || null;
  return call(
    formData,
    'PATCH',
    `/pharmacy/prescriptions/${id(formData, 'prescriptionId')}`,
    () =>
      parseValues(updatePrescriptionSchema, {
        insurerId,
        coveragePercent: insurerId ? whole(formData, 'coveragePercent') : 0,
        policyNumber: text(formData, 'policyNumber'),
      }),
    'Partage enregistré.',
  );
}

export async function verifyPrescription(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return call(
    formData,
    'POST',
    `/pharmacy/prescriptions/${id(formData, 'prescriptionId')}/verify`,
    () =>
      parseValues(verifyPrescriptionSchema, {
        version: whole(formData, 'version'),
      }),
    'Ordonnance vérifiée.',
  );
}

export async function servePrescription(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const parsed = parseValues(servePrescriptionSchema, {
    clientOperationId: text(formData, 'clientOperationId'),
    expectedTotal: whole(formData, 'expectedTotal'),
    payment: text(formData, 'free') === '1' ? null : moneyIn(formData, 'share'),
  });
  if (!parsed.ok) return parsed.state;
  const served = await shop.send<SaleDto>(
    'POST',
    `/pharmacy/prescriptions/${id(formData, 'prescriptionId')}/serve`,
    parsed.data,
  );
  if (!served.ok) return apiErrorState(served);
  redirect(`/espace/ventes/${served.data.id}`);
}

export async function cancelPrescription(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const cancelled = await shop.send(
    'POST',
    `/pharmacy/prescriptions/${id(formData, 'prescriptionId')}/cancel`,
    {},
  );
  if (!cancelled.ok) return apiErrorState(cancelled);
  redirect('/espace/ordonnances');
}

export async function addPrescriptionPhoto(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const file = formData.get('photo');
  if (!(file instanceof File) || file.size === 0)
    return {
      status: 'error',
      message: 'Prenez ou choisissez d’abord une photo.',
      fieldErrors: { photo: 'Aucune photo choisie.' },
    };
  if (
    file.size > PRODUCT_PHOTO_MAX_BYTES ||
    !(PRODUCT_PHOTO_TYPES as readonly string[]).includes(file.type)
  )
    return {
      status: 'error',
      message: 'Vérifiez la photo.',
      fieldErrors: { photo: 'Photo trop lourde ou format non pris en charge.' },
    };
  const saved = await shop.raw({
    method: 'POST',
    path: `/pharmacy/prescriptions/${id(formData, 'prescriptionId')}/photos`,
    rawBody: { data: file, contentType: file.type },
  });
  if (!saved.ok) return apiErrorState(saved);
  refresh();
  return { status: 'success', message: 'Photo enregistrée.' };
}

export async function removePrescriptionPhoto(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const removed = await shop.raw({
    method: 'DELETE',
    path: `/pharmacy/prescriptions/${id(formData, 'prescriptionId')}/photos/${id(formData, 'photoId')}`,
  });
  if (!removed.ok) return apiErrorState(removed);
  refresh();
  return { status: 'success', message: 'Photo retirée.' };
}

// --- The insurances --------------------------------------------------------------

export async function saveInsurer(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const known = text(formData, 'insurerId');
  return known
    ? call(
        formData,
        'PATCH',
        `/pharmacy/insurers/${encodeURIComponent(known)}`,
        () =>
          parseValues(updateInsurerSchema, {
            coveragePercent: whole(formData, 'coveragePercent'),
          }),
        'Assurance enregistrée.',
      )
    : call(
        formData,
        'POST',
        '/pharmacy/insurers',
        () =>
          parseValues(createInsurerSchema, {
            clientOperationId: text(formData, 'clientOperationId'),
            name: text(formData, 'name'),
            phone: text(formData, 'phone'),
            coveragePercent: whole(formData, 'coveragePercent'),
          }),
        'Assurance ajoutée.',
      );
}

export async function settleClaims(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const saleIds = jsonOf(formData, 'saleIds');
  if (!saleIds) return unreadable;
  return call(
    formData,
    'POST',
    `/pharmacy/insurers/${id(formData, 'insurerId')}/settlements`,
    () =>
      parseValues(settleClaimsSchema, {
        clientOperationId: text(formData, 'clientOperationId'),
        saleIds,
        payment: moneyIn(formData, 'claims'),
      }),
    'Paiement enregistré.',
  );
}
