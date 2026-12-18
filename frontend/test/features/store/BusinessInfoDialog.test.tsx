import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchBusinesses, type Business } from '../../../src/api/businesses.ts';
import { fetchCatalog } from '../../../src/api/catalog.ts';
import { interpretOpeningHours, saveOpeningHours } from '../../../src/api/openingHours.ts';
import { setAdminKey } from '../../../src/features/businesses/adminKey.ts';
import { stubVisualViewport } from '../../fakeVisualViewport.ts';
import { renderStorePage, SATURDAY, storeBusiness, storeCatalog } from './storeFixtures.tsx';

vi.mock('../../../src/api/businesses.ts', () => ({ fetchBusinesses: vi.fn() }));
vi.mock('../../../src/api/catalog.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../src/api/catalog.ts')>()),
  fetchCatalog: vi.fn(),
}));
vi.mock('../../../src/api/openingHours.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../src/api/openingHours.ts')>()),
  interpretOpeningHours: vi.fn(),
  saveOpeningHours: vi.fn(),
}));

const fetchBusinessesMock = vi.mocked(fetchBusinesses);
const fetchCatalogMock = vi.mocked(fetchCatalog);
const interpretMock = vi.mocked(interpretOpeningHours);
const saveMock = vi.mocked(saveOpeningHours);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(SATURDAY);
});

afterEach(() => {
  vi.useRealTimers();
  fetchBusinessesMock.mockReset();
  fetchCatalogMock.mockReset();
  interpretMock.mockReset();
  saveMock.mockReset();
  sessionStorage.clear();
  document.documentElement.classList.remove('overflow-hidden');
});

/**
 * Opens the store page of `business` and its information dialog from the summary of the left column. The page
 * renders the summary twice, and CSS shows one (design D-14); jsdom shows both.
 */
async function openDialog(business: Business = storeBusiness(), { adminMode = false }: { adminMode?: boolean } = {}) {
  fetchBusinessesMock.mockResolvedValue([business]);
  fetchCatalogMock.mockResolvedValue(storeCatalog);
  renderStorePage(business.id, { adminMode });
  const [opener] = await screen.findAllByRole('button', { name: 'Información del negocio' });
  if (opener === undefined) {
    throw new Error('No "Información del negocio" button');
  }
  opener.focus();
  fireEvent.click(opener);
  return { opener, dialog: screen.getByRole('dialog', { name: business.name }) };
}

/** The `dd` texts of the row labeled `label`. */
function rowValues(dialog: HTMLElement, label: string): (string | null)[] {
  const term = within(dialog).getByText(label, { selector: 'dt, dt *' }).closest('div');
  expect(term).not.toBeNull();
  return Array.from((term as HTMLElement).querySelectorAll('dd')).map((value) => value.textContent);
}

// directory spec, "Store page information dialog"; add-store-page design D-17.
describe('BusinessInfoDialog', () => {
  it('opens from "Información del negocio" with the business name as its title', async () => {
    const { dialog } = await openDialog();

    expect(dialog).toHaveAttribute('open');
    expect(within(dialog).getByRole('heading', { name: 'Panadería La Esquina' })).toBeInTheDocument();
  });

  it('shows the category, the store type badge, and the whole description', async () => {
    const { dialog } = await openDialog();

    expect(within(dialog).getByText('Panadería')).toBeInTheDocument();
    expect(within(dialog).getByText('En tienda')).toBeInTheDocument();
    const description = within(dialog).getByText(/Pan artesanal/);
    expect(description.textContent).toBe('Pan artesanal todos los días.\nTortas por encargo.');
    expect(description).not.toHaveClass('line-clamp-3');
  });

  it('shows "Solo domicilios" for a business without a physical store', async () => {
    const { dialog } = await openDialog(storeBusiness({ hasPhysicalStore: false }));

    expect(within(dialog).getByText('Solo domicilios')).toBeInTheDocument();
  });

  it('shows the location with its Maps link', async () => {
    const { dialog } = await openDialog();

    expect(rowValues(dialog, 'Ubicación')).toEqual(['Torre 2, local 3', 'Ver en Google Maps']);
    expect(within(dialog).getByRole('link', { name: 'Ver en Google Maps' })).toHaveAttribute(
      'href',
      'https://maps.app.goo.gl/abc123',
    );
  });

  it('shows the hours of today first, and then the lines of the week', async () => {
    const { dialog } = await openDialog();

    expect(rowValues(dialog, 'Horario')).toEqual([
      'Hoy · 8:00 a. m. – 2:00 p. m.',
      'Lunes · 7:00 a. m. – 7:00 p. m.',
      'Martes a viernes · Cerrado',
      'Sábado · 8:00 a. m. – 2:00 p. m.',
      'Domingo · Cerrado',
    ]);
  });

  it('links the website and Instagram with the texts of the detail dialog', async () => {
    const { dialog } = await openDialog();

    expect(rowValues(dialog, 'Página web')).toEqual(['laesquina.example.com']);
    expect(within(dialog).getByRole('link', { name: 'laesquina.example.com' })).toHaveAttribute(
      'href',
      'https://laesquina.example.com',
    );
    expect(rowValues(dialog, 'Instagram')).toEqual(['@laesquina']);
    expect(within(dialog).getByRole('link', { name: '@laesquina' })).toHaveAttribute(
      'href',
      'https://www.instagram.com/laesquina',
    );
  });

  it('leaves out the rows and the description without data', async () => {
    const { dialog } = await openDialog(
      storeBusiness({ description: null, openingHours: [], websiteUrl: null, instagramUrl: null, mapsUrl: null }),
    );

    expect(rowValues(dialog, 'Ubicación')).toEqual(['Torre 2, local 3']);
    for (const label of ['Horario', 'Página web', 'Instagram']) {
      expect(within(dialog).queryByText(label)).not.toBeInTheDocument();
    }
    expect(within(dialog).queryByText(/Pan artesanal/)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('link', { name: 'Ver en Google Maps' })).not.toBeInTheDocument();
  });

  it('links "Escribir por WhatsApp" to the number with the greeting, with the official glyph', async () => {
    const { dialog } = await openDialog();

    const whatsapp = within(dialog).getByRole('link', { name: 'Escribir por WhatsApp' });
    expect(whatsapp).toHaveAttribute(
      'href',
      `https://wa.me/573001234567?text=${encodeURIComponent('Hola, te encontré en el directorio de Alameda del Río')}`,
    );
    expect(whatsapp).toHaveAttribute('target', '_blank');
    expect(whatsapp.querySelector('svg')).not.toBeNull();
  });

  it('shows "Este negocio no tiene WhatsApp registrado" for a business without a valid number', async () => {
    const { dialog } = await openDialog(storeBusiness({ whatsappNumber: null }));

    expect(within(dialog).getByText('Este negocio no tiene WhatsApp registrado')).toBeInTheDocument();
    expect(within(dialog).queryByRole('link', { name: 'Escribir por WhatsApp' })).not.toBeInTheDocument();
  });

  it('keeps the page from scrolling while open, and closes with "Cerrar", focusing "Información del negocio"', async () => {
    const { opener, dialog } = await openDialog();
    expect(document.documentElement).toHaveClass('overflow-hidden');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }));

    expect(dialog).not.toHaveAttribute('open');
    expect(document.documentElement).not.toHaveClass('overflow-hidden');
    expect(opener).toHaveFocus();
  });

  it('closes on a tap outside its content, on the backdrop', async () => {
    const { opener, dialog } = await openDialog();

    fireEvent.click(dialog);

    expect(dialog).not.toHaveAttribute('open');
    expect(opener).toHaveFocus();
  });
});

// directory spec, "Store page information dialog", scenarios "Admin mode controls" to "Editing with the on-screen
// keyboard"; business-editing spec, "Admin mode"; edit-hours-on-store-page design D-4 to D-7. The flow of the panel
// itself is tested in OpeningHoursEditor.test.tsx, through the detail dialog.
describe('BusinessInfoDialog: admin mode', () => {
  const KEY_TITLE = 'Clave de administrador';
  const REQUEST_LABEL = '¿Qué cambia en el horario?';

  const openAdminDialog = (business: Business = storeBusiness()) => openDialog(business, { adminMode: true });
  const editButton = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: 'Editar con IA' });

  /** Opens the panel, with a key kept for the tab. */
  async function openEditor(business: Business = storeBusiness()) {
    setAdminKey('the-key');
    const { opener, dialog } = await openAdminDialog(business);
    fireEvent.click(editButton(dialog));
    return { opener, dialog, textBox: within(dialog).getByRole('textbox', { name: REQUEST_LABEL }) };
  }

  it('has no editing control or admin text outside admin mode', async () => {
    const { dialog } = await openDialog();

    expect(within(dialog).queryByRole('button', { name: 'Editar con IA' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByText(KEY_TITLE)).not.toBeInTheDocument();
  });

  it('shows "Editar con IA" in the "Horario" row, between its label and the hours', async () => {
    const { dialog } = await openAdminDialog();

    const button = editButton(dialog);
    const label = within(dialog).getByText('Horario');
    const firstLine = within(dialog).getByText('Hoy · 8:00 a. m. – 2:00 p. m.');
    expect(label.closest('dt')?.parentElement).toContainElement(button);
    expect(label.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button.compareDocumentPosition(firstLine) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows the row with "Sin horario registrado" for a business without hours', async () => {
    const { dialog } = await openAdminDialog(storeBusiness({ openingHours: [] }));

    expect(rowValues(dialog, 'Horario')).toContain('Sin horario registrado');
    expect(editButton(dialog)).toBeInTheDocument();
  });

  it('asks for the key over the dialog when none is kept, and opens the panel once it is entered', async () => {
    const { dialog } = await openAdminDialog();

    fireEvent.click(editButton(dialog));

    const keyDialog = screen.getByRole('dialog', { name: KEY_TITLE });
    expect(dialog).toHaveAttribute('open');
    // Held by the store page and shared with the photo control (add-product-photos design D-27). A modal dialog opened
    // last is shown over the others, so it is still over this one.
    expect(dialog).not.toContainElement(keyDialog);
    expect(within(dialog).queryByRole('textbox', { name: REQUEST_LABEL })).not.toBeInTheDocument();

    fireEvent.change(within(keyDialog).getByLabelText(KEY_TITLE), { target: { value: 'the-key' } });
    fireEvent.click(within(keyDialog).getByRole('button', { name: 'Continuar' }));

    expect(within(dialog).getByRole('textbox', { name: REQUEST_LABEL })).toHaveFocus();
    expect(screen.queryByRole('dialog', { name: KEY_TITLE })).not.toBeInTheDocument();
  });

  it('closing the key dialog without a key leaves the dialog open, as it was', async () => {
    const { dialog } = await openAdminDialog();
    fireEvent.click(editButton(dialog));
    const keyDialog = screen.getByRole('dialog', { name: KEY_TITLE });

    fireEvent.click(within(keyDialog).getByRole('button', { name: 'Cerrar' }));

    expect(keyDialog).not.toHaveAttribute('open');
    expect(dialog).toHaveAttribute('open');
    expect(editButton(dialog)).toBeInTheDocument();
  });

  it('opens the panel with the text box focused when a key is kept, and "Cancelar" returns to "Editar con IA"', async () => {
    const { dialog, textBox } = await openEditor();
    expect(textBox).toHaveFocus();
    expect(within(dialog).queryByRole('button', { name: 'Editar con IA' })).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    expect(textBox).not.toBeInTheDocument();
    expect(editButton(dialog)).toHaveFocus();
  });

  it('shows "Horario actualizado" and the new week after a save', async () => {
    const { dialog, textBox } = await openEditor();
    const openingHours = [{ dayOfWeek: 6, opens: '08:00', closes: '12:00' }];
    interpretMock.mockResolvedValue({ understood: true, openingHours });
    saveMock.mockResolvedValue(openingHours);
    fireEvent.change(textBox, { target: { value: 'solo los sábados de 8 a 12' } });
    fireEvent.keyDown(textBox, { key: 'Enter' });
    const save = await within(dialog).findByRole('button', { name: 'Guardar' });

    fetchBusinessesMock.mockResolvedValue([storeBusiness({ openingHours })]);
    fireEvent.click(save);

    const saved = await within(dialog).findByText('Horario actualizado');
    expect(saved.closest('[role="status"]')).not.toBeNull();
    expect(saveMock).toHaveBeenCalledOnce();
    await waitFor(() => expect(rowValues(dialog, 'Horario')).toContain('Hoy · 8:00 a. m. – 12:00 p. m.'));
    expect(editButton(dialog)).toHaveFocus();
  });

  it('closing the dialog closes the panel and stores nothing', async () => {
    const { opener, dialog, textBox } = await openEditor();
    fireEvent.change(textBox, { target: { value: 'el sábado cerramos a las 2' } });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
    expect(opener).toHaveFocus();
    fireEvent.click(opener);

    expect(within(dialog).queryByRole('textbox', { name: REQUEST_LABEL })).not.toBeInTheDocument();
    expect(editButton(dialog)).toBeInTheDocument();
    expect(saveMock).not.toHaveBeenCalled();
  });

  // business-editing spec, "Closed today control", scenarios "Where it is shown" and "No switch". The switch itself is
  // tested in ClosedTodaySwitch.test.tsx.
  it.each([
    ['after the hours', storeBusiness(), 'Domingo · Cerrado'],
    ['for a business without hours', storeBusiness({ openingHours: [] }), 'Sin horario registrado'],
  ])('shows "Recibir pedidos hoy" under the "Horario" row, %s, with its hint below', async (_case, business, line) => {
    const { dialog } = await openAdminDialog(business);

    const toggle = within(dialog).getByRole('switch', { name: 'Recibir pedidos hoy' });
    const lastLine = within(dialog).getByText(line);
    const hint = within(dialog).getByText('Según el horario');
    expect(lastLine.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(toggle.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(dialog).getByText('Horario').closest('dt')?.parentElement).toContainElement(toggle);
  });

  it('shows no switch outside admin mode', async () => {
    const { dialog } = await openDialog();

    expect(within(dialog).queryByRole('switch')).not.toBeInTheDocument();
    expect(within(dialog).queryByText('Recibir pedidos hoy')).not.toBeInTheDocument();
  });

  // jsdom has no layout, so these check what the dialog asks for; the place itself is checked on a phone.
  describe('on-screen keyboard', () => {
    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    it('rests the dialog on the keyboard with the text box in view, keeping its text and focus', async () => {
      const { openKeyboard, closeKeyboard } = stubVisualViewport();
      const { dialog, textBox } = await openEditor();
      fireEvent.change(textBox, { target: { value: 'el sábado' } });
      expect(dialog).not.toHaveAttribute('style');
      const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');

      openKeyboard();

      expect(dialog.style.getPropertyValue('--visible-bottom')).toBe('300px');
      expect(dialog.style.getPropertyValue('--visible-height')).toBe('468px');
      expect(scrollIntoView.mock.contexts).toEqual([textBox]);
      expect(textBox).toBeInTheDocument();
      expect(textBox).toHaveValue('el sábado');
      expect(textBox).toHaveFocus();

      closeKeyboard();

      expect(dialog.style.getPropertyValue('--visible-bottom')).toBe('');
      expect(textBox).toBeInTheDocument();
      expect(textBox).toHaveValue('el sábado');
      expect(textBox).toHaveFocus();
    });

    it('scrolls the title with the rows only while the keyboard is open, and stays named after the business', async () => {
      const { openKeyboard, closeKeyboard } = stubVisualViewport();
      const { dialog, textBox } = await openEditor();
      const scroller = textBox.closest('.overflow-y-auto:not(textarea)');
      const title = () => within(dialog).getByRole('heading', { name: 'Panadería La Esquina' });
      expect(scroller).not.toBeNull();
      expect(scroller).not.toContainElement(title());

      openKeyboard();
      expect(scroller).toContainElement(title());
      expect(dialog).toHaveAccessibleName('Panadería La Esquina');

      closeKeyboard();
      expect(scroller).not.toContainElement(title());
    });

    it.each([
      ['"Escribir por WhatsApp"', storeBusiness(), 'Escribir por WhatsApp'],
      ['the no-WhatsApp message', storeBusiness({ whatsappNumber: null }), 'Este negocio no tiene WhatsApp registrado'],
    ])('hides %s while the keyboard is open, and shows it again when it closes', async (_case, business, text) => {
      const { openKeyboard, closeKeyboard } = stubVisualViewport();
      const { dialog } = await openEditor(business);
      expect(within(dialog).getByText(text)).toBeInTheDocument();

      openKeyboard();
      expect(within(dialog).queryByText(text)).not.toBeInTheDocument();

      closeKeyboard();
      expect(within(dialog).getByText(text)).toBeInTheDocument();
    });
  });
});
