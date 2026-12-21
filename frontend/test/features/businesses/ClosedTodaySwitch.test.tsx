import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchBusinesses, type Business } from '../../../src/api/businesses.ts';
import { fetchCatalog } from '../../../src/api/catalog.ts';
import { saveClosedToday } from '../../../src/api/closedToday.ts';
import { UnauthorizedError } from '../../../src/api/openingHours.ts';
import { getAdminKey, setAdminKey } from '../../../src/features/businesses/adminKey.ts';
import { BUSINESS_ID, renderStorePage, storeCatalog } from '../store/storeFixtures.tsx';

// Business-editing spec, "Closed today control" (add-store-open-status design D-9; edit-hours-on-store-page design D-8),
// through the store page in admin mode with a mocked API layer. The thumb's movement and reduced motion cannot be seen
// in jsdom; they are checked by hand.
vi.mock('../../../src/api/businesses.ts', () => ({ fetchBusinesses: vi.fn() }));
vi.mock('../../../src/api/catalog.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../src/api/catalog.ts')>()),
  fetchCatalog: vi.fn(),
}));
vi.mock('../../../src/api/closedToday.ts', () => ({ saveClosedToday: vi.fn() }));

const fetchBusinessesMock = vi.mocked(fetchBusinesses);
const fetchCatalogMock = vi.mocked(fetchCatalog);
const saveMock = vi.mocked(saveClosedToday);

// Saturday 2026-12-05, 10:00 in Colombia.
const SATURDAY = new Date('2026-12-05T15:00:00Z');
const TODAY = '2026-12-05';
const SWITCH_NAME = 'Recibir pedidos hoy';
const KEY_TITLE = 'Clave de administrador';

const store: Business = {
  id: BUSINESS_ID,
  name: 'Panadería La Esquina',
  category: 'Panadería',
  locationSummary: 'Local 12',
  hasPhysicalStore: true,
  whatsappNumber: null,
  websiteUrl: null,
  openingHours: [1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, opens: '08:00', closes: '18:00' })),
  mapsUrl: null,
  description: null,
  instagramUrl: null,
  hasCatalog: true,
  closedOn: null,
  storeName: null,
};

/** A promise the test settles by hand, to look at the saving state. */
function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((onResolve) => {
    resolve = onResolve;
  });
  return { promise, resolve };
}

/** Renders the store page in admin mode with the business as stored, opens its dialog, and returns the switch. */
async function openSwitch(business: Business = store): Promise<HTMLElement> {
  fetchBusinessesMock.mockResolvedValue([business]);
  fetchCatalogMock.mockResolvedValue(storeCatalog);
  renderStorePage(business.id, { adminMode: true });
  // The page renders the summary twice, and CSS shows one (add-store-page design D-14); jsdom shows both.
  const [opener] = await screen.findAllByRole('button', { name: 'Información del negocio' });
  fireEvent.click(opener as HTMLElement);
  const dialog = screen.getByRole('dialog', { name: business.name });
  return within(dialog).getByRole('switch', { name: SWITCH_NAME });
}

/** After a save, the reloaded list holds the business with this `closedOn`. */
function reloadWith(closedOn: string | null) {
  fetchBusinessesMock.mockResolvedValue([{ ...store, closedOn }]);
}

const keyDialog = () => screen.getByRole('dialog', { name: KEY_TITLE });
const queryKeyDialog = () => screen.queryByRole('dialog', { name: KEY_TITLE });

function enterKey(key: string) {
  fireEvent.change(within(keyDialog()).getByLabelText(KEY_TITLE), { target: { value: key } });
  fireEvent.click(within(keyDialog()).getByRole('button', { name: 'Continuar' }));
}

/** The live region that holds `text`, so the test also checks that screen readers announce it. */
function statusWith(text: string): HTMLElement | null {
  return screen.getByText(text).closest('[role="status"]');
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(SATURDAY);
  fetchBusinessesMock.mockReset();
  fetchCatalogMock.mockReset();
  saveMock.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  sessionStorage.clear();
});

describe('ClosedTodaySwitch: position', () => {
  it('is a native button named "Recibir pedidos hoy", so Space and Enter turn it with no key handling', async () => {
    const toggle = await openSwitch();

    expect(toggle.tagName).toBe('BUTTON');
    expect(toggle).toHaveAttribute('type', 'button');
    expect(toggle).not.toHaveAttribute('aria-disabled');
  });

  it('is on and described by "Según el horario" when the business has no mark', async () => {
    const toggle = await openSwitch();

    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(toggle).toHaveAccessibleDescription('Según el horario');
  });

  it('is on when the business was closed on an earlier date (scenario "An expired mark")', async () => {
    const toggle = await openSwitch({ ...store, closedOn: '2026-12-04' });

    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(toggle).toHaveAccessibleDescription('Según el horario');
  });

  it('is off and described by "Cerrada por hoy" when the business is closed today', async () => {
    const toggle = await openSwitch({ ...store, closedOn: TODAY });

    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(toggle).toHaveAccessibleDescription('Cerrada por hoy');
  });
});

describe('ClosedTodaySwitch: saving with a kept key', () => {
  it('closes for today: off at once, "Guardando…", then "Estado actualizado" once the list is loaded again', async () => {
    setAdminKey('the-key');
    const toggle = await openSwitch();
    const save = deferred<string | null>();
    saveMock.mockReturnValue(save.promise);

    fireEvent.click(toggle);

    // TanStack Query starts the mutation on the next microtask: "at once" for the admin.
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'));
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(saveMock.mock.calls[0]?.[0]).toEqual({ businessId: BUSINESS_ID, closedToday: true, adminKey: 'the-key' });
    expect(toggle).toHaveAccessibleDescription('Cerrada por hoy');
    expect(statusWith('Guardando…')).not.toBeNull();

    reloadWith(TODAY);
    save.resolve(TODAY);

    await screen.findByText('Estado actualizado');
    expect(statusWith('Estado actualizado')).not.toBeNull();
    expect(fetchBusinessesMock).toHaveBeenCalledTimes(2);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(toggle).toHaveAccessibleDescription('Cerrada por hoy');
  });

  it('ignores activation and keeps the focus while saving', async () => {
    setAdminKey('the-key');
    const toggle = await openSwitch();
    saveMock.mockReturnValue(new Promise(() => undefined));
    toggle.focus();

    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute('aria-disabled', 'true'));
    fireEvent.click(toggle);
    fireEvent.keyDown(toggle, { key: ' ' });

    await Promise.resolve();
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(toggle).not.toBeDisabled();
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveAttribute('aria-checked', 'false');
  });

  it('reopens: on at once, sends false, and follows the hours again (scenario "Reopening")', async () => {
    setAdminKey('the-key');
    const toggle = await openSwitch({ ...store, closedOn: TODAY });
    const save = deferred<string | null>();
    saveMock.mockReturnValue(save.promise);

    fireEvent.click(toggle);

    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'));
    expect(saveMock.mock.calls[0]?.[0]).toEqual({ businessId: BUSINESS_ID, closedToday: false, adminKey: 'the-key' });
    expect(statusWith('Guardando…')).not.toBeNull();

    reloadWith(null);
    save.resolve(null);

    await screen.findByText('Estado actualizado');
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(toggle).toHaveAccessibleDescription('Según el horario');
  });
});

describe('ClosedTodaySwitch: the admin key', () => {
  it('asks for the key when none is kept, keeping the position, and sends the change after "Continuar"', async () => {
    const toggle = await openSwitch();
    saveMock.mockResolvedValue(TODAY);
    reloadWith(TODAY);

    fireEvent.click(toggle);

    expect(keyDialog()).toBeInTheDocument();
    expect(saveMock).not.toHaveBeenCalled();
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    enterKey('new-key');

    expect(queryKeyDialog()).not.toBeInTheDocument();
    expect(getAdminKey()).toBe('new-key');
    await screen.findByText('Estado actualizado');
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(saveMock.mock.calls[0]?.[0]).toEqual({ businessId: BUSINESS_ID, closedToday: true, adminKey: 'new-key' });
  });

  it('sends nothing when the key dialog is closed', async () => {
    const toggle = await openSwitch();

    fireEvent.click(toggle);
    fireEvent.click(within(keyDialog()).getByRole('button', { name: 'Cerrar' }));

    expect(queryKeyDialog()).not.toBeInTheDocument();
    expect(saveMock).not.toHaveBeenCalled();
    expect(toggle).toHaveAttribute('aria-checked', 'true');
  });

  it('forgets a rejected key, goes back, asks again with "Clave incorrecta", and resends (scenario "Wrong key")', async () => {
    setAdminKey('old-key');
    const toggle = await openSwitch();
    saveMock.mockRejectedValueOnce(new UnauthorizedError()).mockResolvedValueOnce(TODAY);

    fireEvent.click(toggle);

    const reopened = await screen.findByRole('dialog', { name: KEY_TITLE });
    expect(within(reopened).getByText('Clave incorrecta')).toBeInTheDocument();
    expect(getAdminKey()).toBeNull();
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByText('No pudimos cambiar el estado. Inténtalo de nuevo.')).not.toBeInTheDocument();

    reloadWith(TODAY);
    enterKey('new-key');

    await screen.findByText('Estado actualizado');
    expect(saveMock).toHaveBeenCalledTimes(2);
    expect(saveMock.mock.calls[1]?.[0]).toEqual({ businessId: BUSINESS_ID, closedToday: true, adminKey: 'new-key' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
  });
});

describe('ClosedTodaySwitch: a failure', () => {
  it('goes back to its position and announces the failure', async () => {
    setAdminKey('the-key');
    const toggle = await openSwitch();
    saveMock.mockRejectedValue(new Error('PUT failed with status 500'));

    fireEvent.click(toggle);

    await screen.findByText('No pudimos cambiar el estado. Inténtalo de nuevo.');
    expect(statusWith('No pudimos cambiar el estado. Inténtalo de nuevo.')).not.toBeNull();
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(toggle).not.toHaveAttribute('aria-disabled');
    expect(queryKeyDialog()).not.toBeInTheDocument();
    expect(fetchBusinessesMock).toHaveBeenCalledTimes(1);
  });

  it('can be turned again after a failure', async () => {
    setAdminKey('the-key');
    const toggle = await openSwitch();
    saveMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(TODAY);

    fireEvent.click(toggle);
    await screen.findByText('No pudimos cambiar el estado. Inténtalo de nuevo.');
    reloadWith(TODAY);
    fireEvent.click(toggle);

    await screen.findByText('Estado actualizado');
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'));
    expect(screen.queryByText('No pudimos cambiar el estado. Inténtalo de nuevo.')).not.toBeInTheDocument();
  });
});
