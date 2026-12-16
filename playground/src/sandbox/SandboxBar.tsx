import { setShowsPhotos, useShowsPhotos } from './photosSetting.ts';

/** The only thing on screen that the frontend does not have. Sits above the order bar of the store page. */
export function SandboxBar() {
  const showsPhotos = useShowsPhotos();

  return (
    <aside
      aria-label="Playground"
      className="fixed bottom-22 left-4 z-10 flex items-center gap-3 rounded-full bg-ink px-4 py-2 font-sans text-xs text-surface shadow-xl xl:bottom-4"
    >
      <label className="flex cursor-pointer items-center gap-2">
        <input type="checkbox" checked={showsPhotos} onChange={(event) => setShowsPhotos(event.target.checked)} />
        Fotos
      </label>
      <a href="/mockups.html" className="underline">
        Maquetas
      </a>
    </aside>
  );
}
