'use server';

import {
  createShopFormSchema,
  displayFromHabits,
  shopHabitsSchema,
  invitationTokenSchema,
  PRODUCT_PHOTO_MAX_BYTES,
  SHOP_MARKS,
  SHOP_SECTIONS,
  updateOrganizationSchema,
  type MeDto,
  type OrganizationDto,
  type OrganizationWithRoleDto,
  type ShopMarkKind,
} from '@nagaw/shared';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { apiAsUser, getSession } from '@/lib/api/server';
import {
  formFields,
  parseForm,
  parseValues,
  type FormState,
} from '@/lib/auth/schemas';
import { rememberOrganization } from '@/lib/workspace/remember';

async function requireSession() {
  const session = await getSession();
  if (session.status !== 'signed-in') redirect('/connexion');
  return session;
}

export async function createOrganization(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  // « Comment travaillez-vous ? » chooses what the shop shows (ADR-067).
  const { credit, stock, documents, team, ...shop } = formFields(formData);
  const parsed = parseValues(createShopFormSchema, shop);
  const habits = parseValues(shopHabitsSchema, {
    credit,
    stock,
    documents,
    team,
  });
  if (!parsed.ok) return parsed.state;
  if (!habits.ok) return habits.state;

  const result = await apiAsUser<OrganizationWithRoleDto>(session.accessToken, {
    method: 'POST',
    path: '/organizations',
    body: {
      ...parsed.data,
      ...displayFromHabits(parsed.data.offer, habits.data),
    },
  });
  if (!result.ok) return { status: 'error', message: result.message };
  await rememberOrganization(result.data.id);
  redirect('/espace');
}

/**
 * Switches the active organization, only to one the API lists for this
 * user. The cookie is a display preference, never an authorization.
 */
export async function selectOrganization(formData: FormData): Promise<void> {
  const session = await requireSession();
  const requested = formData.get('organizationId')?.toString();
  const me = await apiAsUser<MeDto>(session.accessToken, { path: '/me' });
  if (!me.ok) throw new Error(`Boutiques indisponibles : ${me.message}`);
  if (requested && me.data.organizations.some((org) => org.id === requested)) {
    await rememberOrganization(requested);
  }
  redirect('/espace');
}

export async function updateOrganization(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  const organizationId = formData.get('organizationId')?.toString();
  formData.delete('organizationId');
  const parsed = parseForm(updateOrganizationSchema, formData);
  if (!parsed.ok) return parsed.state;
  if (!organizationId)
    return { status: 'error', message: 'Boutique inconnue.' };

  // The API checks membership and the organization.update permission.
  const result = await apiAsUser<OrganizationDto>(session.accessToken, {
    method: 'PATCH',
    path: '/organizations/current',
    organizationId,
    body: parsed.data,
  });
  if (!result.ok) return { status: 'error', message: result.message };
  // Re-render the shell too (organization name in the sidebar).
  refresh();
  return { status: 'success', message: 'Paramètres enregistrés.' };
}

/**
 * « Mon application » (ADR-067): the offer, the parts shown and whether a
 * new product counts its stock. « Tout afficher » shows everything again.
 */
export async function updateDisplay(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  const organizationId = formData.get('organizationId')?.toString();
  if (!organizationId)
    return { status: 'error', message: 'Boutique inconnue.' };
  const all = formData.get('intent') === 'all';
  const shown = formData.getAll('show').map(String);
  const parsed = parseValues(
    updateOrganizationSchema,
    all
      ? { hiddenSections: [], countsStockByDefault: true }
      : {
          offer: formData.get('offer')?.toString(),
          hiddenSections: SHOP_SECTIONS.filter(
            (section) => !shown.includes(section),
          ),
          // Not asked of a shop of services, which has no stock to count.
          // An option, never turned on by « Tout afficher » (ADR-072).
          ...(formData.has('ordersAsked')
            ? { ordersEnabled: formData.get('ordersEnabled') === 'on' }
            : {}),
          ...(formData.has('stockAsked')
            ? {
                countsStockByDefault:
                  formData.get('countsStockByDefault') === 'on',
              }
            : {}),
        },
  );
  if (!parsed.ok) return parsed.state;

  // The API checks membership and the organization.update permission.
  const result = await apiAsUser<OrganizationDto>(session.accessToken, {
    method: 'PATCH',
    path: '/organizations/current',
    organizationId,
    body: parsed.data,
  });
  if (!result.ok) return { status: 'error', message: result.message };
  // The menus, the bottom bar and the home page follow at once.
  refresh();
  return {
    status: 'success',
    message: all ? 'Toute l’application est affichée.' : 'Enregistré.',
  };
}

/** Saves the trade of the shop and what it does (ADR-085). */
export async function updateTrade(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  const organizationId = formData.get('organizationId')?.toString();
  if (!organizationId)
    return { status: 'error', message: 'Boutique inconnue.' };
  const trade = formData.get('trade')?.toString() || null;
  const parsed = parseValues(updateOrganizationSchema, {
    trade,
    activity: formData.get('activity')?.toString() ?? '',
  });
  if (!parsed.ok) return parsed.state;

  // The API checks membership and the organization.update permission.
  const result = await apiAsUser<OrganizationDto>(session.accessToken, {
    method: 'PATCH',
    path: '/organizations/current',
    organizationId,
    body: parsed.data,
  });
  if (!result.ok) return { status: 'error', message: result.message };
  // The frame, the home page and the checkout change with it.
  refresh();
  return {
    status: 'success',
    message: trade
      ? 'Votre métier est enregistré : l’application a changé de visage.'
      : 'Votre boutique a retrouvé ses anciens écrans.',
  };
}

/** Saves or removes the shop's logo, already resized on the device. */
export async function updateLogo(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  const organizationId = formData.get('organizationId')?.toString();
  if (!organizationId)
    return { status: 'error', message: 'Boutique inconnue.' };
  const file = formData.get('photo');
  const logo = file instanceof File && file.size > 0 ? file : null;
  if (logo && logo.size > PRODUCT_PHOTO_MAX_BYTES)
    return {
      status: 'error',
      message: 'Logo non enregistré.',
      fieldErrors: { photo: 'Logo trop lourd : 512 Ko au plus.' },
    };
  if (!logo && formData.get('removePhoto') !== 'on')
    return {
      status: 'error',
      message: 'Logo non enregistré.',
      fieldErrors: { photo: 'Choisissez d’abord une image.' },
    };

  // The API checks membership and the organization.update permission.
  const result = await apiAsUser<OrganizationDto>(session.accessToken, {
    method: logo ? 'PUT' : 'DELETE',
    path: '/organizations/current/logo',
    organizationId,
    ...(logo ? { rawBody: { data: logo, contentType: logo.type } } : {}),
  });
  if (!result.ok) return { status: 'error', message: result.message };
  refresh();
  return { status: 'success', message: 'Logo enregistré.' };
}

/** Saves or removes the signature or the stamp of the invoices. */
export async function updateMark(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  const organizationId = formData.get('organizationId')?.toString();
  const kind = formData.get('kind')?.toString();
  if (!organizationId || !SHOP_MARKS.includes(kind as ShopMarkKind))
    return { status: 'error', message: 'Demande incomplète.' };
  const file = formData.get('photo');
  const image = file instanceof File && file.size > 0 ? file : null;
  if (image && image.size > PRODUCT_PHOTO_MAX_BYTES)
    return {
      status: 'error',
      message: 'Image non enregistrée.',
      fieldErrors: { photo: 'Image trop lourde : 512 Ko au plus.' },
    };
  if (!image && formData.get('removePhoto') !== 'on')
    return {
      status: 'error',
      message: 'Image non enregistrée.',
      fieldErrors: { photo: 'Choisissez d’abord une image.' },
    };

  // The API checks membership and the organization.update permission.
  const result = await apiAsUser<OrganizationDto>(session.accessToken, {
    method: image ? 'PUT' : 'DELETE',
    path: `/organizations/current/marks/${kind}`,
    organizationId,
    ...(image ? { rawBody: { data: image, contentType: image.type } } : {}),
  });
  if (!result.ok) return { status: 'error', message: result.message };
  refresh();
  return { status: 'success', message: 'Image enregistrée.' };
}

/** Joins the organization of an invitation, then opens it. */
export async function acceptInvitation(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  const token = invitationTokenSchema.safeParse(formData.get('token'));
  if (!token.success)
    return { status: 'error', message: 'Lien d’invitation invalide.' };

  const result = await apiAsUser<OrganizationWithRoleDto>(session.accessToken, {
    method: 'POST',
    path: '/invitations/accept',
    body: { token: token.data },
  });
  if (!result.ok) return { status: 'error', message: result.message };
  await rememberOrganization(result.data.id);
  redirect('/espace');
}
