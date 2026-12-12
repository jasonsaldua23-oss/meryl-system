import { useIsMobile } from './ui/use-mobile';

export function ResponsivePeriod<T extends string>({ value, onChange, options, label = 'Period' }: {
  value: T; onChange: (value: T) => void; options: { id: T; label: string }[]; label?: string;
}) {
  const mobile = useIsMobile();
  if (mobile) return <label className="grid gap-1 text-xs text-zinc-400 flex-1 min-w-0">{label}
    <select aria-label={label} value={value} onChange={event => onChange(event.target.value as T)} className="min-h-11 w-full rounded-xl border border-[#343444] bg-[#1c1c28] px-3 text-sm text-white">
      {options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
    </select>
  </label>;
  return <>{options.map(option => <button key={option.id} type="button" aria-pressed={value === option.id} onClick={() => onChange(option.id)} className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${value === option.id ? 'bg-yellow-400 text-black' : 'border border-[#2b2b36] bg-white/[0.03] text-white/70 hover:text-white'}`}>{option.label}</button>)}</>;
}
