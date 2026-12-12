import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Menu } from 'lucide-react';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from './ui/sheet';

/** One navigation tree for each portal, with Radix focus and scroll management. */
export function PortalNavigation({ children }: { children: ReactNode }) {
  const [desktop, setDesktop] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const update = () => {
      setDesktop(media.matches);
      setOpen(false);
    };
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  if (desktop) return <aside className="portal-sidebar">{children}</aside>;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button ref={trigger} type="button" className="portal-menu-button" aria-label="Open navigation">
          <Menu className="size-5" />
        </button>
      </SheetTrigger>
      <SheetContent
        side="left"
        className="portal-mobile-navigation"
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          // A navigation choice can open a second dialog. Do not move focus out of it.
          if (document.querySelector('[data-slot="dialog-content"][data-state="open"]')) event.preventDefault();
        }}
      >
        <SheetTitle className="sr-only">Portal navigation</SheetTitle>
        <aside className="portal-sidebar" onClick={(event) => {
          if ((event.target as HTMLElement).closest('button')) setOpen(false);
        }}>{children}</aside>
      </SheetContent>
    </Sheet>
  );
}
