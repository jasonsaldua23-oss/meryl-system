import { useIsMobile } from './ui/use-mobile';

export function CompactValue({ value, currency = false }: { value: number; currency?: boolean }) {
  const mobile = useIsMobile();
  const options = currency ? { style: 'currency' as const, currency: 'PHP' } : {};
  const exact = new Intl.NumberFormat('en-PH', { ...options, maximumFractionDigits: currency ? 2 : 0 }).format(value);
  if (!mobile || Math.abs(value) < 10000) return <span>{exact}</span>;
  const compact = new Intl.NumberFormat('en-PH', { ...options, notation: 'compact', maximumFractionDigits: 1 }).format(value);
  return <details className="compact-value"><summary aria-label={`${compact}. Show exact value`}>{compact}</summary><span className="block mt-1 text-xs font-normal text-zinc-300">{exact}</span></details>;
}
