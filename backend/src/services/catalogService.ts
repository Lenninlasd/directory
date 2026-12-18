import { reviewDraft, type PriceDoubt } from '../domain/catalogDoubts.ts';
import { contentFingerprint, type FingerprintProduct } from '../domain/catalogFingerprint.ts';
import { savedProductFromFields, type SavedProductFields } from '../domain/catalogItem.ts';
import type { CatalogCurrency } from '../domain/catalogPrice.ts';
import { isPhotoName } from '../domain/photoName.ts';
import type {
  CatalogBusiness,
  PublicCatalog,
  PublishedCatalog,
  PublishedPhotoUpdate,
  StoredDraft,
  StoredDraftItem,
} from '../repositories/catalogRepository.ts';

/**
 * The business catalog routes, with no framework (business-catalog spec, "Public catalog", "Reading the draft",
 * "Saving a draft product", "Publishing a catalog", and "Product photo update"; add-catalog-api design D-3, D-6,
 * D-7, and D-8; add-product-photos design D-23 and D-24). Each function checks from the cheapest to the most
 * expensive, so a malformed request never reaches the database. A database failure is thrown to the caller.
 */

/** The repository functions the routes use, already bound to the database. */
export interface CatalogDependencies {
  findPublicCatalog(businessId: string): Promise<PublicCatalog | null>;
  findCatalogBusiness(businessId: string): Promise<CatalogBusiness | null>;
  findDraft(businessId: string): Promise<StoredDraft | null>;
  saveDraftItem(businessId: string, position: number, fields: SavedProductFields & { excluded: boolean }): Promise<boolean>;
  publishDraft(publication: { businessId: string; revision: number; contentSha256: string }): Promise<{ productCount: number } | null>;
  findPublishedCatalog(businessId: string): Promise<{ published: PublishedCatalog | null } | null>;
  savePublishedPhoto(update: PublishedPhotoUpdate): Promise<boolean>;
}

/** A product under review as the admin reads it: its values, its price text, its review flags, and its doubts. */
export interface DraftItemView {
  position: number;
  category: string | null;
  name: string;
  variant: string | null;
  priceText: string | null;
  price: number | null;
  priceNote: string | null;
  description: string | null;
  /** The stored name of its photo, or `null` (business-catalog spec, "Reading the draft"). */
  photo: string | null;
  excluded: boolean;
  edited: boolean;
  doubts: PriceDoubt[];
}

export interface DraftView {
  currency: CatalogCurrency;
  importedAt: string;
  revision: number;
  canPublish: boolean;
  items: DraftItemView[];
}

type NotFound = { status: 'not_found' };
type NoDraft = { status: 'no_draft' };

export type ReadPublicCatalogOutcome = NotFound | { status: 'found'; catalog: PublicCatalog };
export type ReadCatalogDraftOutcome = NotFound | NoDraft | { status: 'found'; draft: DraftView };
export type SaveCatalogDraftItemOutcome = { status: 'invalid_item' } | NotFound | NoDraft | { status: 'saved'; draft: DraftView };
export type PublishCatalogDraftOutcome =
  | { status: 'invalid_request' }
  | NotFound
  | NoDraft
  | { status: 'draft_changed' }
  | { status: 'empty_draft' }
  | { status: 'doubtful_prices'; positions: number[] }
  | { status: 'published'; catalog: PublicCatalog };
export type UpdateProductPhotoOutcome =
  | { status: 'invalid_photo' }
  | NotFound
  | { status: 'promoted_catalog' }
  | { status: 'catalog_changed' }
  | { status: 'updated'; catalog: PublicCatalog };

// The canonical form only, as `openingHoursService.ts` checks it: a malformed id answers `404` before it reaches
// the `uuid` cast.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A position as the URL gives it: a whole number from 0, written without a sign or leading zeros. */
const POSITION = /^(?:0|[1-9]\d*)$/;
const SAVED_ITEM_FIELDS = ['category', 'name', 'variant', 'price', 'priceNote', 'description', 'excluded'];
const PHOTO_UPDATE_FIELDS = ['productIds', 'photo'];
/** The most products one photo goes to: the rows shown as one product (spec, "Product photo update"). */
const MAX_PHOTO_PRODUCTS = 50;
/** How many times the photo route reads and writes before it gives up (add-product-photos design D-23). */
const PHOTO_UPDATE_ATTEMPTS = 3;

function isBusinessId(id: string): boolean {
  return UUID.test(id);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The draft as the admin reads it. The doubts are computed now, never stored (design D-3). */
function toDraftView(draft: StoredDraft): DraftView {
  const review = reviewDraft(draft.items, draft.currency);
  return {
    currency: draft.currency,
    importedAt: draft.importedAt,
    revision: draft.revision,
    canPublish: review.canPublish,
    items: draft.items.map((item, index) => ({
      position: item.position,
      category: item.category,
      name: item.name,
      variant: item.variant,
      priceText: item.priceText,
      price: item.price,
      priceNote: item.priceNote,
      description: item.description,
      photo: item.photo,
      excluded: item.excluded,
      edited: item.edited,
      doubts: review.doubts[index] ?? [],
    })),
  };
}

/** When there is no open draft to read: tells an unknown or inactive business from one with no draft. */
async function missingDraft(id: string, dependencies: Pick<CatalogDependencies, 'findCatalogBusiness'>): Promise<NotFound | NoDraft> {
  return (await dependencies.findCatalogBusiness(id)) === null ? { status: 'not_found' } : { status: 'no_draft' };
}

/** The body of a saved product: exactly the seven fields, `excluded` true or false, and the field rules of D-5. */
function readSavedItem(body: unknown): (SavedProductFields & { excluded: boolean }) | null {
  if (!isPlainObject(body)) {
    return null;
  }
  const keys = Object.keys(body);
  if (keys.length !== SAVED_ITEM_FIELDS.length || !SAVED_ITEM_FIELDS.every((field) => keys.includes(field))) {
    return null;
  }
  if (typeof body.excluded !== 'boolean') {
    return null;
  }
  const result = savedProductFromFields({
    category: body.category,
    name: body.name,
    variant: body.variant,
    price: body.price,
    priceNote: body.priceNote,
    description: body.description,
  });
  return result.valid ? { ...result.product, excluded: body.excluded } : null;
}

/**
 * The body of a photo update: exactly `productIds`, 1 to 50 different UUIDs, and `photo`, a stored name or `null`.
 * The ids are lowercased, as the database writes them, so a repeated id is found whatever its case.
 */
function readPhotoUpdate(body: unknown): { productIds: string[]; photo: string | null } | null {
  if (!isPlainObject(body)) {
    return null;
  }
  const keys = Object.keys(body);
  if (keys.length !== PHOTO_UPDATE_FIELDS.length || !PHOTO_UPDATE_FIELDS.every((field) => keys.includes(field))) {
    return null;
  }
  const { productIds, photo } = body;
  if (!Array.isArray(productIds) || productIds.length === 0 || productIds.length > MAX_PHOTO_PRODUCTS) {
    return null;
  }
  if (!productIds.every((id): id is string => typeof id === 'string' && UUID.test(id))) {
    return null;
  }
  const ids = productIds.map((id) => id.toLowerCase());
  if (new Set(ids).size !== ids.length) {
    return null;
  }
  if (photo !== null && !isPhotoName(photo)) {
    return null;
  }
  return { productIds: ids, photo };
}

/**
 * The product's values the fingerprint covers, with the price as the database's text (design D-8, D-12), and its
 * photo, which the fingerprint adds only when there is one (add-product-photos design D-12).
 */
function toFingerprintProduct(item: StoredDraftItem, currency: CatalogCurrency): FingerprintProduct {
  return {
    position: item.position,
    category: item.category,
    name: item.name,
    variant: item.variant,
    price: item.databasePrice,
    priceNote: item.priceNote,
    currency,
    description: item.description,
    photo: item.photo,
  };
}

/** `GET /businesses/{id}/catalog`: the published catalog of an active business. */
export async function readPublicCatalog(
  input: { id: string },
  dependencies: Pick<CatalogDependencies, 'findPublicCatalog'>,
): Promise<ReadPublicCatalogOutcome> {
  if (!isBusinessId(input.id)) {
    return { status: 'not_found' };
  }
  const catalog = await dependencies.findPublicCatalog(input.id);
  return catalog === null ? { status: 'not_found' } : { status: 'found', catalog };
}

/** `GET /businesses/{id}/catalog/draft`: the open draft with the doubts of each product. */
export async function readCatalogDraft(
  input: { id: string },
  dependencies: Pick<CatalogDependencies, 'findDraft' | 'findCatalogBusiness'>,
): Promise<ReadCatalogDraftOutcome> {
  if (!isBusinessId(input.id)) {
    return { status: 'not_found' };
  }
  const draft = await dependencies.findDraft(input.id);
  return draft === null ? missingDraft(input.id, dependencies) : { status: 'found', draft: toDraftView(draft) };
}

/**
 * `PUT /businesses/{id}/catalog/draft/items/{position}`: replaces one product of the open draft. The checks go
 * in the order of the spec's scenario "Order of the checks when saving": the body, the business, the open draft,
 * and the position. The save itself is one statement (design D-6); when it saves nothing, the draft was
 * published or replaced meanwhile.
 */
export async function saveCatalogDraftItem(
  input: { id: string; position: string; body: unknown },
  dependencies: Pick<CatalogDependencies, 'findCatalogBusiness' | 'saveDraftItem' | 'findDraft'>,
): Promise<SaveCatalogDraftItemOutcome> {
  const fields = readSavedItem(input.body);
  if (fields === null) {
    return { status: 'invalid_item' };
  }
  if (!isBusinessId(input.id)) {
    return { status: 'not_found' };
  }
  const business = await dependencies.findCatalogBusiness(input.id);
  if (business === null) {
    return { status: 'not_found' };
  }
  if (business.draft === null) {
    return { status: 'no_draft' };
  }
  const position = POSITION.test(input.position) ? Number(input.position) : null;
  if (position === null || position >= business.draft.productCount) {
    return { status: 'not_found' };
  }

  if (!(await dependencies.saveDraftItem(input.id, position, fields))) {
    return { status: 'no_draft' };
  }
  const draft = await dependencies.findDraft(input.id);
  return draft === null ? { status: 'no_draft' } : { status: 'saved', draft: toDraftView(draft) };
}

/**
 * `POST /businesses/{id}/catalog/draft/publish`: publishes the open draft at the revision the admin reviewed.
 * The checks go in the order of the spec's scenario "Order of the checks when publishing". The revision is
 * compared before the doubts, so a stale request never gets the doubts of a revision nobody reviewed. The doubts
 * and the fingerprint come from the draft read at that revision, and the statement publishes only at that
 * revision, so what was checked is what is published (design D-7).
 */
export async function publishCatalogDraft(
  input: { id: string; revision: unknown },
  dependencies: CatalogDependencies,
): Promise<PublishCatalogDraftOutcome> {
  const { revision } = input;
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision)) {
    return { status: 'invalid_request' };
  }
  if (!isBusinessId(input.id)) {
    return { status: 'not_found' };
  }
  const draft = await dependencies.findDraft(input.id);
  if (draft === null) {
    return missingDraft(input.id, dependencies);
  }
  if (draft.revision !== revision) {
    return { status: 'draft_changed' };
  }
  const published = draft.items.filter((item) => !item.excluded);
  if (published.length === 0) {
    return { status: 'empty_draft' };
  }
  const review = reviewDraft(draft.items, draft.currency);
  if (review.blockingPositions.length > 0) {
    return { status: 'doubtful_prices', positions: review.blockingPositions };
  }

  const contentSha256 = contentFingerprint(published.map((item) => toFingerprintProduct(item, draft.currency)));
  const result = await dependencies.publishDraft({ businessId: input.id, revision, contentSha256 });
  if (result === null) {
    return { status: 'draft_changed' };
  }
  const catalog = await dependencies.findPublicCatalog(input.id);
  if (catalog === null) {
    // The business stopped being active right after its catalog was published.
    throw new Error('The published catalog could not be read back');
  }
  return { status: 'published', catalog };
}

/**
 * `PUT /businesses/{id}/catalog/photo`: gives a photo to published products, or removes it (add-product-photos design
 * D-23, D-24). The checks go in the order of the spec's scenario "Order of the checks when changing a photo": the
 * body, the business, a promoted catalog, and the ids. The new fingerprint is computed from the products as read,
 * and the statement writes only while they and the stored fingerprint are still those. Otherwise another change
 * came first, and the catalog is read again, up to three attempts in all.
 */
export async function updateProductPhoto(
  input: { id: string; body: unknown },
  dependencies: Pick<CatalogDependencies, 'findPublishedCatalog' | 'savePublishedPhoto' | 'findPublicCatalog'>,
): Promise<UpdateProductPhotoOutcome> {
  const update = readPhotoUpdate(input.body);
  if (update === null) {
    return { status: 'invalid_photo' };
  }
  if (!isBusinessId(input.id)) {
    return { status: 'not_found' };
  }
  const chosen = new Set(update.productIds);
  for (let attempt = 1; attempt <= PHOTO_UPDATE_ATTEMPTS; attempt += 1) {
    const business = await dependencies.findPublishedCatalog(input.id);
    if (business === null) {
      return { status: 'not_found' };
    }
    const { published } = business;
    if (published?.promoted === true) {
      return { status: 'promoted_catalog' };
    }
    if (published === null || published.products.filter((product) => chosen.has(product.id)).length !== chosen.size) {
      return { status: 'catalog_changed' };
    }

    const products = published.products.map((product) => (chosen.has(product.id) ? { ...product, photo: update.photo } : product));
    const saved = await dependencies.savePublishedPhoto({
      businessId: input.id,
      importId: published.importId,
      previousContentSha256: published.contentSha256,
      contentSha256: contentFingerprint(products),
      productIds: update.productIds,
      photo: update.photo,
    });
    if (saved) {
      const catalog = await dependencies.findPublicCatalog(input.id);
      if (catalog === null) {
        // The business stopped being active right after the photo was saved.
        throw new Error('The published catalog could not be read back');
      }
      return { status: 'updated', catalog };
    }
  }
  throw new Error(`The photo was not saved: the catalog changed during ${PHOTO_UPDATE_ATTEMPTS} attempts`);
}
