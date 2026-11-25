import type { ComponentPropsWithoutRef } from "react";

type Variant = "primary" | "secondary" | "outline";

const base =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-2.5 " +
  "font-heading text-sm font-semibold leading-none whitespace-nowrap transition-colors duration-150 " +
  "disabled:opacity-60 aria-disabled:opacity-60";

const variants: Record<Variant, string> = {
  primary:
    "bg-[#0284C7] text-white shadow-sm hover:bg-[#0369A1] active:translate-y-px",
  secondary:
    "bg-[#FFF5F8] text-[#9D174D] border border-[#FBCFE8] hover:bg-[#FBCFE8]/50",
  outline:
    "bg-white text-[#141923] border border-[#CBD5E1] hover:bg-[#F0F9FF] hover:border-[#0284C7]",
};

export function buttonClasses(variant: Variant = "primary", className = "") {
  return `${base} ${variants[variant]} ${className}`.trim();
}

type ButtonProps = ComponentPropsWithoutRef<"button"> & { variant?: Variant };

export function Button({
  variant = "primary",
  className = "",
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button type={type} className={buttonClasses(variant, className)} {...props} />
  );
}
