import { useState, type ReactNode } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { useIsMobile } from './ui/use-mobile';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from './ui/sheet';

export function ResponsiveFilters({ children, activeCount = 0, summary, onReset }: {
  children: ReactNode; activeCount?: number; summary?: string; onReset?: () => void;
}) {
  const mobile = useIsMobile();
  const [open, setOpen] = useState(false);
  if (!mobile) return <>{children}</>;
  return <div className="mobile-filters">
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild><button type="button" className="mobile-filter-trigger">
        <SlidersHorizontal size={16} /> Filters {activeCount > 0 && <span>{activeCount} active</span>}
      </button></SheetTrigger>
      <SheetContent side="bottom" className="mobile-filter-sheet" aria-describedby={undefined}>
        <SheetTitle>Filter records</SheetTitle>
        <div data-mobile-filters className="mobile-filter-fields">{children}</div>
        <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-3">
          {onReset && <button type="button" className="min-h-11 text-sm text-yellow-300" onClick={onReset}>Reset filters</button>}
          <button type="button" className="ml-auto rounded-xl bg-yellow-400 px-5 py-3 text-sm font-semibold text-black" onClick={() => setOpen(false)}>Show results</button>
        </div>
      </SheetContent>
    </Sheet>
    {activeCount > 0 && summary && <p className="mobile-filter-summary">{summary}</p>}
  </div>;
}
