export function Card({
  title,
  children,
  className = '',
}: {
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-gold/25 bg-ink-soft p-5 shadow-lg ${className}`}
    >
      {title && <h2 className="text-lg font-semibold text-gold-light mb-4">{title}</h2>}
      {children}
    </div>
  );
}
