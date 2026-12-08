import { Icon, Spinner, type IconName } from "./Icon";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const base =
  "inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50";

const variants: Record<Variant, string> = {
  primary: "bg-brand text-brand-fg hover:bg-brand-hover shadow-card",
  secondary: "border border-line-strong bg-surface text-ink hover:bg-surface-2 shadow-card",
  ghost: "text-ink-2 hover:bg-neutral-bg hover:text-ink",
  danger: "bg-bad text-white hover:opacity-90 shadow-card",
};

const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px]",
  md: "h-10 px-4 text-sm",
};

interface Common {
  variant?: Variant;
  size?: Size;
  icon?: IconName;
}

export function Button({
  variant = "primary",
  size = "md",
  icon,
  loading = false,
  className = "",
  children,
  disabled,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & Common & { loading?: boolean }) {
  return (
    <button
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Spinner size={size === "sm" ? 14 : 16} /> : icon && <Icon name={icon} size={size === "sm" ? 15 : 17} />}
      {children}
    </button>
  );
}

// Same look as a link, for full-page visits such as "Connect QuickBooks".
export function LinkButton({
  variant = "primary",
  size = "md",
  icon,
  className = "",
  children,
  ...props
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & Common) {
  return (
    <a className={`${base} ${variants[variant]} ${sizes[size]} ${className}`} {...props}>
      {icon && <Icon name={icon} size={size === "sm" ? 15 : 17} />}
      {children}
    </a>
  );
}
