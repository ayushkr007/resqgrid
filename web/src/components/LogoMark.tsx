/** The ResQGrid mark: the tornado in a navy circle (from the official logo). Decorative; the name is always shown as text beside it. */
export function LogoMark({ className = 'h-9 w-9' }: { className?: string }) {
  return <img src="/brand/mark-256.png" alt="" aria-hidden="true" width={256} height={256} decoding="async" className={`shrink-0 object-contain ${className}`} />;
}

/** The name as in the logo: spaced capitals. Navy on light backgrounds; pass `light` on dark ones. */
export function BrandName({ light = false, className = '' }: { light?: boolean; className?: string }) {
  return <span className={`font-bold uppercase tracking-[0.18em] ${light ? 'text-white' : 'text-[#24245E]'} ${className}`}>ResQGrid</span>;
}
