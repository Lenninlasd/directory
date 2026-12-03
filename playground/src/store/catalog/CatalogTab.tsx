import { useEffect, useState } from 'react';
import { categoryLabel, formatPrice, groupBy, normalize } from '../format.ts';
import type { Catalog, CatalogProduct, MenuImport } from '../types.ts';
import { productTitle } from '../commands/operations.ts';
import { CartPanel, summarize, TotalText } from './CartPanel.tsx';
import { DropCard } from './DropCard.tsx';
import { Stepper } from './Stepper.tsx';

interface CatalogTabProps {
  menu: MenuImport;
  catalog: Catalog | null;
  onReview: () => void;
}

export function CatalogTab({ menu, catalog, onReview }: CatalogTabProps) {
  const [version, setVersion] = useState<'published' | 'golden'>('published');
  const shown = version === 'golden' && menu.golden !== null ? { products: menu.golden, drops: [] } : catalog;

  return (
    <>
      {menu.golden !== null && (
        <div className="border-b border-dashed border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          <label className="mx-auto flex max-w-2xl items-center gap-2">
            Comparar (no lo ve el cliente):
            <select
              value={version}
              onChange={(event) => setVersion(event.target.value === 'golden' ? 'golden' : 'published')}
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-amber-300 bg-white px-2 text-base"
            >
              <option value="published">Lo que publicaste</option>
              <option value="golden">Corregido a mano (golden)</option>
            </select>
          </label>
        </div>
      )}
      {shown === null ? (
        <div className="p-8 text-center">
          <p className="text-ink-muted">Todavía no has publicado este menú.</p>
          <button onClick={onReview} className="mt-4 min-h-11 rounded-lg bg-brand px-4 font-medium text-white">
            Ir a revisar
          </button>
        </div>
      ) : (
        <PublicCatalog key={version} menu={menu} catalog={shown} />
      )}
    </>
  );
}

// The two sticky bars above the catalog (Playground header h-12 + store tabs h-[3.75rem]) end at 6.75rem.
const STICKY_TOP = 108;

/** The index of the last section whose top has scrolled under the sticky bars. */
function useActiveSection(count: number): number {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const onScroll = () => {
      let current = 0;
      for (let index = 0; index < count; index++) {
        const top = document.getElementById(`section-${index}`)?.getBoundingClientRect().top;
        if (top !== undefined && top <= STICKY_TOP + 80) current = index;
      }
      setActive(current);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [count]);
  return active;
}

const goToSection = (index: number) =>
  document.getElementById(`section-${index}`)?.scrollIntoView({ behavior: 'smooth' });

function PublicCatalog({ menu, catalog }: { menu: MenuImport; catalog: Catalog }) {
  const [units, setUnits] = useState<Record<string, number>>({});
  const [cartOpen, setCartOpen] = useState(false);

  // "Bebidas / Frías" and "Bebidas / Calientes" are two parts of the same section.
  const sections = groupBy(catalog.products, ({ category }) => categoryLabel(category).split(' / ')[0] ?? '');
  const hasNav = sections.length > 1;
  const active = useActiveSection(sections.length);
  const lines = catalog.products
    .filter(({ id, soldOut }) => (units[id] ?? 0) > 0 && !soldOut)
    .map((product) => ({ product, units: units[product.id] ?? 0 }));
  const summary = summarize(lines);

  const change = (id: string, by: number) => setUnits({ ...units, [id]: Math.max(0, (units[id] ?? 0) + by) });
  const remove = (id: string) => setUnits(Object.fromEntries(Object.entries(units).filter(([key]) => key !== id)));

  useEffect(() => {
    if (!cartOpen) return;
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && setCartOpen(false);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cartOpen]);

  const cart = (onClose?: () => void) => (
    <CartPanel
      businessName={menu.businessName}
      currency={menu.currency}
      lines={lines}
      onChange={change}
      onRemove={remove}
      onClear={() => setUnits({})}
      onClose={onClose}
    />
  );

  // Phones: one column, categories as chips, the cart as a drawer. md: categories on the left. lg: the cart on the right.
  const columns = hasNav
    ? 'md:grid md:grid-cols-[11rem_minmax(0,1fr)] md:gap-6 lg:grid-cols-[11rem_minmax(0,1fr)_20rem] lg:gap-8'
    : 'lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-8';

  return (
    <div className="pb-28 lg:pb-10">
      <header className="mx-auto max-w-2xl px-4 pt-6 pb-3 md:max-w-6xl">
        <h1 className="text-2xl font-bold tracking-tight break-words">{menu.businessName}</h1>
      </header>

      <div className={`mx-auto max-w-2xl px-4 md:max-w-6xl ${columns}`}>
        {hasNav && (
          <aside aria-label="Categorías" className="sticky top-[7.75rem] hidden self-start md:block">
            <ul className="max-h-[calc(100dvh-8.75rem)] space-y-1 overflow-y-auto pb-4">
              {sections.map(([section, products], index) => (
                <li key={section}>
                  <button
                    onClick={() => goToSection(index)}
                    aria-current={index === active ? 'true' : undefined}
                    className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-sm break-words ${
                      index === active ? 'bg-brand/10 font-semibold text-brand' : 'text-ink-muted hover:bg-stone-100'
                    }`}
                  >
                    <span className="min-w-0">{section}</span>
                    <span className="text-xs tabular-nums opacity-70">{products.length}</span>
                  </button>
                </li>
              ))}
            </ul>
          </aside>
        )}

        <div className="min-w-0">
          {catalog.drops.length > 0 && (
            <section aria-label="Tandas" className="space-y-3 pb-4">
              {catalog.drops.map((drop) => (
                <DropCard key={drop.id} drop={drop} businessName={menu.businessName} currency={menu.currency} />
              ))}
            </section>
          )}

          {hasNav && (
            <nav
              aria-label="Categorías"
              className="sticky top-[6.75rem] z-[5] -mx-4 border-y border-border bg-canvas/95 backdrop-blur md:hidden"
            >
              <ul className="flex gap-2 overflow-x-auto px-4 py-2">
                {sections.map(([section], index) => (
                  <li key={section} className="shrink-0">
                    <button
                      onClick={() => goToSection(index)}
                      aria-current={index === active ? 'true' : undefined}
                      className={`min-h-11 rounded-full border px-4 text-sm font-medium whitespace-nowrap ${
                        index === active ? 'border-brand bg-brand text-white' : 'border-stone-300 bg-white'
                      }`}
                    >
                      {section}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          {sections.map(([section, products], index) => (
            <section key={section} id={`section-${index}`} className="scroll-mt-44 pt-6 md:scroll-mt-32 md:first-of-type:pt-0">
              <h2 className="text-xl font-semibold break-words">{section}</h2>
              {groupBy(products, ({ category }) => categoryLabel(category).split(' / ').slice(1).join(' / ')).map(
                ([part, partProducts]) => (
                  <div key={part} className="mt-3">
                    {part !== '' && <h3 className="mb-2 text-sm font-semibold text-ink-muted">{part}</h3>}
                    <ul className="divide-y divide-stone-100 rounded-xl border border-border bg-surface">
                      {/* The sizes of a product share its name. */}
                      {groupBy(partProducts, ({ name }) => normalize(name)).map(([name, variants]) => (
                        <ProductCard key={name} variants={variants} menu={menu} units={units} onChange={change} />
                      ))}
                    </ul>
                  </div>
                ),
              )}
            </section>
          ))}
        </div>

        <aside
          aria-label="Tu pedido"
          className="sticky top-[7.75rem] hidden max-h-[calc(100dvh-8.75rem)] self-start overflow-hidden rounded-xl border border-border bg-surface lg:flex lg:flex-col"
        >
          {cart()}
        </aside>
      </div>

      {summary.count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-white/95 p-3 backdrop-blur lg:hidden">
          <button
            onClick={() => setCartOpen(true)}
            aria-expanded={cartOpen}
            className="mx-auto flex min-h-12 w-full max-w-2xl items-center justify-between gap-3 rounded-lg bg-brand px-4 font-medium text-white"
          >
            <span>Ver pedido ({summary.count})</span>
            <span className="text-right tabular-nums">
              <TotalText summary={summary} currency={menu.currency} />
            </span>
          </button>
        </div>
      )}

      <div
        onClick={() => setCartOpen(false)}
        className={`fixed inset-0 z-20 bg-black/40 transition-opacity lg:hidden ${cartOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Tu pedido"
        inert={!cartOpen}
        className={`fixed inset-y-0 right-0 z-30 flex w-full max-w-sm flex-col bg-white shadow-xl transition-transform lg:hidden ${
          cartOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {cart(() => setCartOpen(false))}
      </aside>
    </div>
  );
}

interface ProductCardProps {
  variants: CatalogProduct[];
  menu: MenuImport;
  units: Record<string, number>;
  onChange: (id: string, by: number) => void;
}

function ProductCard({ variants, menu, units, onChange }: ProductCardProps) {
  const [first] = variants;
  if (first === undefined) return null;
  const single = variants.length === 1;
  const description = variants.every((variant) => variant.description === first.description) ? first.description : null;

  return (
    <li className="px-4 py-3">
      {!single && <p className="font-medium break-words">{first.name}</p>}
      {variants.map((variant) => (
        <div key={variant.id} className={`flex items-center gap-3 ${single ? '' : 'mt-1'} ${variant.soldOut ? 'opacity-60' : ''}`}>
          <div className="min-w-0 flex-1">
            <p className={`break-words ${single ? 'font-medium' : 'text-sm'}`}>
              {single ? variant.name : (variant.variant ?? (description === null ? variant.description : null) ?? variant.name)}
              {single && variant.variant !== null && <span className="font-normal text-ink-muted"> {variant.variant}</span>}
            </p>
            {single && description !== null && <p className="text-sm text-ink-muted">{description}</p>}
            <p className={`text-sm tabular-nums ${variant.price === null ? 'text-ink-muted' : 'font-semibold'}`}>
              {formatPrice(variant.price, menu.currency)}
            </p>
          </div>
          {variant.soldOut ? (
            <span className="shrink-0 rounded-full bg-stone-200 px-3 py-1 text-sm font-medium">Agotado</span>
          ) : (
            <Stepper
              label={productTitle(variant)}
              units={units[variant.id] ?? 0}
              onChange={(by) => onChange(variant.id, by)}
            />
          )}
        </div>
      ))}
      {!single && description !== null && <p className="mt-1 text-sm text-ink-muted">{description}</p>}
    </li>
  );
}

