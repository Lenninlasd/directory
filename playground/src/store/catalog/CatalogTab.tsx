import { useEffect, useRef, useState } from 'react';
import { categoryLabel, formatPrice, groupBy, normalize } from '../format.ts';
import { useStoreBusiness } from '../queries.ts';
import type { Catalog, CatalogProduct, Currency, MenuImport, StoreBusiness } from '../types.ts';
import { productTitle } from '../commands/operations.ts';
import { BusinessInfoDialog, BusinessSummary, todayHours } from './BusinessInfo.tsx';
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
  const business = useStoreBusiness(menu.id);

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
        <PublicCatalog key={version} menu={menu} catalog={shown} business={business.data ?? null} />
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

const sectionNumber = (index: number) => String(index + 1).padStart(2, '0');

const CURRENCY_NAMES: Record<Currency, string> = { COP: 'pesos colombianos', EUR: 'euros' };

const eyebrow = 'text-xs font-semibold tracking-[0.18em] uppercase';

interface PublicCatalogProps {
  menu: MenuImport;
  catalog: Catalog;
  /** The directory's data of the business. null while it loads. */
  business: StoreBusiness | null;
}

function PublicCatalog({ menu, catalog, business }: PublicCatalogProps) {
  const [units, setUnits] = useState<Record<string, number>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const tabs = useRef<HTMLUListElement>(null);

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

  // Keeps the active tab in view on phones. It scrolls only the tab row: scrollIntoView would stop the page's smooth scroll.
  useEffect(() => {
    const row = tabs.current;
    const tab = row?.children[active];
    if (row !== null && tab instanceof HTMLElement) row.scrollTo({ left: tab.offsetLeft - 20, behavior: 'smooth' });
  }, [active]);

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

  // Phones: one column, the business under the header, categories as tabs, the cart as a drawer.
  // md: a left column with the business and, under it, the categories, as delivery apps do. xl: the cart on the right;
  // below xl the left column leaves too little room for the products and the cart at once.
  const columns = 'md:grid md:grid-cols-[16rem_minmax(0,1fr)] md:gap-10 xl:grid-cols-[16rem_minmax(0,1fr)_21rem] xl:gap-12';
  const today = business === null ? null : todayHours(business);
  // Rendered twice, in the left column and on phones under the header. CSS shows one of them.
  const businessSummary = business !== null && <BusinessSummary business={business} onMore={() => setInfoOpen(true)} />;

  return (
    <div className="min-h-screen bg-cream pb-32 font-text text-espresso xl:pb-20">
      <header className="relative mx-auto max-w-2xl px-5 pt-10 pb-10 md:max-w-6xl md:pt-16 md:pb-14 xl:max-w-7xl">
        <p className={`${eyebrow} text-terracotta`}>Pedidos en línea</p>
        <h1 className="mt-4 max-w-3xl font-display text-[clamp(2.75rem,7vw,5rem)] leading-[0.98] font-light tracking-tight break-words md:pr-40">
          {menu.businessName}
        </h1>
        <p className="mt-5 max-w-md text-[1.05rem] leading-relaxed text-roast">
          Elige con calma, arma tu pedido y envíalo por WhatsApp.
        </p>
        <ul className="mt-6 flex flex-wrap gap-2 text-sm">
          <li className="rounded-full border border-hairline px-3 py-1">{catalog.products.length} productos</li>
          {hasNav && <li className="rounded-full border border-hairline px-3 py-1">{sections.length} categorías</li>}
          <li className="rounded-full border border-hairline px-3 py-1">Precios en {CURRENCY_NAMES[menu.currency]}</li>
        </ul>
        <Sticker />
      </header>

      <div className={`mx-auto max-w-2xl px-5 md:max-w-6xl xl:max-w-7xl ${columns}`}>
        <aside className="hidden md:block">
          {businessSummary}
          {hasNav && (
            <nav
              aria-label="Categorías"
              className={`sticky top-[7.75rem] ${business === null ? '' : 'mt-8 border-t border-hairline pt-6'}`}
            >
              <p className={`${eyebrow} text-roast`}>Menú</p>
              {today !== null && <p className="mt-1 text-sm text-roast">{today}</p>}
              <ul className="mt-4 max-h-[calc(100dvh-14rem)] overflow-y-auto border-l border-hairline">
              {sections.map(([section], index) => (
                <li key={section}>
                  <button
                    onClick={() => goToSection(index)}
                    aria-current={index === active ? 'true' : undefined}
                    className={`-ml-px flex min-h-11 w-full items-baseline gap-3 border-l-2 py-2 pl-4 text-left text-[0.95rem] break-words transition-colors duration-200 ${
                      index === active
                        ? 'border-terracotta font-medium text-espresso'
                        : 'border-transparent text-roast hover:text-espresso'
                    }`}
                  >
                    <span className={`font-display text-xs tabular-nums ${index === active ? 'text-terracotta' : ''}`}>
                      {sectionNumber(index)}
                    </span>
                    <span className="min-w-0">{section}</span>
                  </button>
                </li>
              ))}
              </ul>
            </nav>
          )}
        </aside>

        <div className="min-w-0">
          {business !== null && <div className="pb-10 md:hidden">{businessSummary}</div>}

          {catalog.drops.length > 0 && (
            <section aria-label="Tandas" className="space-y-4 pb-10">
              {catalog.drops.map((drop) => (
                <DropCard key={drop.id} drop={drop} businessName={menu.businessName} currency={menu.currency} />
              ))}
            </section>
          )}

          {hasNav && (
            <nav
              aria-label="Categorías"
              className="sticky top-[6.75rem] z-[5] -mx-5 border-y border-hairline bg-cream/90 backdrop-blur-md md:hidden"
            >
              <ul ref={tabs} className="flex gap-6 overflow-x-auto px-5 [scrollbar-width:none]">
                {sections.map(([section], index) => (
                  <li key={section} className="shrink-0">
                    <button
                      onClick={() => goToSection(index)}
                      aria-current={index === active ? 'true' : undefined}
                      className={`relative min-h-12 text-sm whitespace-nowrap transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:origin-left after:bg-terracotta after:transition-transform after:duration-300 ${
                        index === active ? 'font-semibold text-espresso after:scale-x-100' : 'text-roast after:scale-x-0'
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
            <section key={section} id={`section-${index}`} className="scroll-mt-40 pt-10 md:scroll-mt-36 md:pt-0 md:pb-14">
              <div className="flex items-baseline gap-4 border-b border-espresso pb-3">
                <span className="font-display text-sm text-terracotta tabular-nums">{sectionNumber(index)}</span>
                <h2 className="min-w-0 font-display text-[clamp(1.875rem,3.6vw,2.75rem)] leading-tight font-normal tracking-tight break-words">
                  {section}
                </h2>
                <span className="ml-auto shrink-0 text-sm text-roast tabular-nums">{products.length}</span>
              </div>
              {groupBy(products, ({ category }) => categoryLabel(category).split(' / ').slice(1).join(' / ')).map(
                ([part, partProducts]) => (
                  <div key={part}>
                    {part !== '' && <h3 className={`${eyebrow} mt-8 mb-1 text-moss`}>{part}</h3>}
                    <ul className="divide-y divide-hairline">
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
          className="sticky top-[7.75rem] hidden max-h-[calc(100dvh-9rem)] self-start overflow-hidden rounded-2xl border border-hairline bg-paper shadow-[0_24px_48px_-28px_rgb(42_31_27/0.35)] xl:flex xl:flex-col"
        >
          {cart()}
        </aside>
      </div>

      {summary.count > 0 && (
        <div className="fixed inset-x-4 bottom-4 z-10 motion-safe:animate-rise xl:hidden">
          <button
            onClick={() => setCartOpen(true)}
            aria-expanded={cartOpen}
            className="mx-auto flex min-h-14 w-full max-w-xl items-center gap-3 rounded-full bg-espresso py-2 pr-6 pl-2 text-cream shadow-[0_16px_32px_-12px_rgb(42_31_27/0.6)]"
          >
            <span
              key={summary.count}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-terracotta font-semibold text-white tabular-nums motion-safe:animate-pop"
            >
              {summary.count}
            </span>
            <span className="font-medium">Ver pedido</span>
            <span className="ml-auto text-right font-display text-lg tabular-nums">
              <TotalText summary={summary} currency={menu.currency} />
            </span>
          </button>
        </div>
      )}

      <div
        onClick={() => setCartOpen(false)}
        className={`fixed inset-0 z-20 bg-espresso/40 backdrop-blur-[2px] transition-opacity duration-300 xl:hidden ${
          cartOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Tu pedido"
        inert={!cartOpen}
        className={`fixed inset-y-0 right-0 z-30 flex w-full max-w-sm flex-col bg-paper shadow-2xl transition-transform duration-300 ease-soft sm:rounded-l-3xl xl:hidden ${
          cartOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {cart(() => setCartOpen(false))}
      </aside>

      {business !== null && <BusinessInfoDialog business={business} open={infoOpen} onClose={() => setInfoOpen(false)} />}
    </div>
  );
}

/** The spinning round label of the header. Decorative: the same words are in the subtitle. */
function Sticker() {
  return (
    <div aria-hidden="true" className="absolute top-14 right-5 hidden size-32 md:block lg:top-16 lg:size-36">
      <svg viewBox="0 0 120 120" className="size-full motion-safe:animate-[spin_28s_linear_infinite]">
        <defs>
          <path id="sticker-ring" d="M60,60 m-45,0 a45,45 0 1,1 90,0 a45,45 0 1,1 -90,0" />
        </defs>
        <circle cx="60" cy="60" r="59" className="fill-terracotta" />
        <text className="fill-cream font-text text-[9px] font-semibold tracking-[0.12em] uppercase">
          <textPath href="#sticker-ring" textLength="280" lengthAdjust="spacing">
            Arma tu pedido · Envíalo por WhatsApp ·
          </textPath>
        </text>
      </svg>
      <span className="absolute inset-0 grid place-items-center font-display text-3xl text-cream italic">↓</span>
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
  const price = (variant: CatalogProduct) => (
    <span className={`tabular-nums ${variant.price === null ? 'text-roast italic' : 'font-semibold'}`}>
      {formatPrice(variant.price, menu.currency)}
    </span>
  );
  const action = (variant: CatalogProduct) =>
    variant.soldOut ? (
      <span className={`${eyebrow} shrink-0 rounded-full border border-hairline px-3 py-1.5 text-[0.65rem] text-roast`}>
        Agotado
      </span>
    ) : (
      <Stepper label={productTitle(variant)} units={units[variant.id] ?? 0} onChange={(by) => onChange(variant.id, by)} />
    );

  if (single) {
    return (
      <li className={`flex items-start gap-5 py-6 ${first.soldOut ? 'opacity-60' : ''}`}>
        <div className="min-w-0 flex-1">
          <p className="font-display text-xl leading-snug break-words">
            {first.name}
            {first.variant !== null && <span className="font-text text-sm text-roast"> · {first.variant}</span>}
          </p>
          {description !== null && <p className="mt-1.5 max-w-prose text-sm leading-relaxed text-roast">{description}</p>}
          <p className="mt-2.5 text-[0.95rem]">{price(first)}</p>
        </div>
        {action(first)}
      </li>
    );
  }

  return (
    <li className="py-6">
      <p className="font-display text-xl leading-snug break-words">{first.name}</p>
      {description !== null && <p className="mt-1.5 max-w-prose text-sm leading-relaxed text-roast">{description}</p>}
      <ul className="mt-3 space-y-2">
        {variants.map((variant) => (
          <li key={variant.id} className={`flex items-center gap-4 ${variant.soldOut ? 'opacity-60' : ''}`}>
            <p className="min-w-0 flex-1 text-sm break-words">
              <span>{variant.variant ?? (description === null ? variant.description : null) ?? variant.name}</span>
              <span className="mx-2 text-hairline" aria-hidden="true">
                —
              </span>
              {price(variant)}
            </p>
            {action(variant)}
          </li>
        ))}
      </ul>
    </li>
  );
}
