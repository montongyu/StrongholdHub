const numerals = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];

export function Tier({ value }: { value?: number }) {
  if (!value || !numerals[value]) return null;
  return (
    <span class="rank" data-tier={value} role="img" aria-label={value + ' 阶'}>
      {numerals[value]}
    </span>
  );
}
