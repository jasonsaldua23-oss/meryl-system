import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';

export function ChoiceSelect<T extends string>({ label, value, onChange, options }: {
  label: string; value: T; onChange: (value: T) => void;
  options: readonly { value: T; label: string }[];
}) {
  return <div className="choice-select grid min-w-0 gap-1.5 text-xs text-zinc-400">
    <span>{label}</span>
    <Select value={value} onValueChange={next => onChange(next as T)}>
      <SelectTrigger aria-label={label} className="min-h-11 w-full min-w-0 rounded-xl border-[#343444] bg-[#1c1c28] text-sm font-medium text-white">
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" collisionPadding={12} sideOffset={6} className="choice-select-content border-[#343444] bg-[#1c1c28] text-white" style={{ width: 'var(--radix-select-trigger-width)', maxWidth: 'calc(100vw - 1.5rem)' }}>
        {options.map(option => <SelectItem key={option.value} value={option.value} className="min-h-11 py-2.5 text-sm">{option.label}</SelectItem>)}
      </SelectContent>
    </Select>
  </div>;
}
