import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogSection } from '../../../src/features/store/catalogView.ts';
import { CategoryBar, type CategoryBarLayout } from '../../../src/features/store/CategoryBar.tsx';

function section(number: string, name: string): CatalogSection {
  return { number, name, count: 1, parts: [] };
}

const sections = [section('01', 'Bebidas'), section('02', 'Postres'), section('03', 'Otros')];
const sectionIds = ['section-a', 'section-b', 'section-c'];
const TODAY = 'Hoy · 8:00 a. m. – 2:00 p. m.';

interface BarOptions {
  layout?: CategoryBarLayout;
  barSections?: CatalogSection[];
  activeIndex?: number;
  todayHours?: string | null;
}

/** The bar, followed by the section headings it scrolls to. */
function bar({ layout = 'list', barSections = sections, activeIndex = 0, todayHours = TODAY }: BarOptions) {
  return (
    <>
      <CategoryBar
        layout={layout}
        sections={barSections}
        sectionIds={sectionIds}
        activeIndex={activeIndex}
        todayHours={todayHours}
      />
      {sectionIds.map((id) => (
        <div key={id} id={id} />
      ))}
    </>
  );
}

function buttonNames(): string[] {
  const nav = screen.getByRole('navigation', { name: 'Categorías del catálogo' });
  return within(nav)
    .getAllByRole('button')
    .map((button) => button.textContent ?? '');
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// directory spec, "Store page category bar" and "Store page accessibility"; add-store-page design D-10, D-14.
describe('CategoryBar', () => {
  it.each<CategoryBarLayout>(['list', 'tabs'])('renders no %s for a catalog of one section', (layout) => {
    render(bar({ layout, barSections: [section('01', 'Bebidas')] }));

    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('lists the sections in order, headed by "Menú" and the hours of today', () => {
    render(bar({ layout: 'list' }));

    expect(buttonNames()).toEqual(['01Bebidas', '02Postres', '03Otros']);
    // The number is decorative, so each button is named by its section.
    expect(screen.getByRole('button', { name: 'Postres' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Categorías del catálogo' });
    expect(within(nav).getByText('Menú')).toBeInTheDocument();
    expect(within(nav).getByText(TODAY)).toBeInTheDocument();
  });

  it('leaves out the hours of a business without hours', () => {
    render(bar({ layout: 'list', todayHours: null }));

    expect(screen.queryByText(/^Hoy/)).not.toBeInTheDocument();
  });

  it('shows the tabs as one button per section, with no heading', () => {
    render(bar({ layout: 'tabs' }));

    expect(buttonNames()).toEqual(['Bebidas', 'Postres', 'Otros']);
    expect(screen.queryByText('Menú')).not.toBeInTheDocument();
  });

  it.each<CategoryBarLayout>(['list', 'tabs'])('marks the section being read as the current one, in the %s', (layout) => {
    render(bar({ layout, activeIndex: 1 }));

    expect(screen.getByRole('button', { name: 'Postres' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: 'Bebidas' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('button', { name: 'Otros' })).not.toHaveAttribute('aria-current');
  });

  it('scrolls smoothly to the section of an item', () => {
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    render(bar({}));

    fireEvent.click(screen.getByRole('button', { name: 'Postres' }));

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById('section-b'));
  });

  it('jumps to the section when the system asks for reduced motion', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }));
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    render(bar({}));

    fireEvent.click(screen.getByRole('button', { name: 'Otros' }));

    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'instant', block: 'start' });
  });

  it('scrolls the row of tabs sideways to keep the marked tab in view', () => {
    const scrollTo = vi.spyOn(Element.prototype, 'scrollTo');
    const { rerender } = render(bar({ layout: 'tabs', activeIndex: 0 }));
    scrollTo.mockClear();

    rerender(bar({ layout: 'tabs', activeIndex: 2 }));

    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo.mock.contexts[0]).toBe(screen.getByRole('list'));
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'smooth' }));
  });
});
