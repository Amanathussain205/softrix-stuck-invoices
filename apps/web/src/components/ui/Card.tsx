export function Card({
  children,
  className = "",
  as: Tag = "div",
}: {
  children: React.ReactNode;
  className?: string;
  as?: "div" | "section" | "article" | "li";
}) {
  // Default padding, unless the caller sets its own (p-0 for lists that run edge to edge).
  const padding = /(^|\s)p-\d/.test(className) ? "" : "p-5";
  return <Tag className={`rounded-2xl border border-line bg-surface shadow-card ${padding} ${className}`}>{children}</Tag>;
}
