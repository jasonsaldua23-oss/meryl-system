import { useIsMobile } from './ui/use-mobile';
import { ChoiceSelect } from './ChoiceSelect';

export function ResponsivePeriod<T extends string>({ value, onChange, options, label = 'Period' }: {
  value: T; onChange: (value: T) => void; options: { id: T; label: string }[]; label?: string;
}) {
  const mobile = useIsMobile();
  if (mobile) return <div className="min-w-0 flex-1"><ChoiceSelect<T> label={label} value={value} onChange={onChange} options={options.map(option => ({ value: option.id, label: option.label }))} /></div>;
  return <>{options.map(option => <button key={option.id} type="button" aria-pressed={value === option.id} onClick={() => onChange(option.id)} className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${value === option.id ? 'bg-yellow-400 text-black' : 'border border-[#2b2b36] bg-white/[0.03] text-white/70 hover:text-white'}`}>{option.label}</button>)}</>;
}
