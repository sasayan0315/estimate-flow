import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { Loader2Icon } from "lucide-react";
import { Slot } from "radix-ui";

const buttonVariants = cva(
  "group/button inline-flex shrink-0 cursor-pointer items-center justify-center rounded-(--radius-control) border border-transparent text-(length:--text-data) font-medium whitespace-nowrap transition-[background-color,border-color,color,box-shadow,transform] duration-150 outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/35 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-55 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
  {
    variants: {
      // 使い分けは docs/architecture.md の「ボタンの3段階」。default が Tier 1、recommended が Tier 2、outline が Tier 3
      variant: {
        default:
          "border-primary-strong bg-primary font-semibold text-primary-foreground shadow-[inset_0_-2px_0_rgb(0_0_0/.18),0_1px_3px_rgb(0_60_130/.35)] hover:bg-primary-strong",
        recommended:
          "border-accent-border bg-accent font-semibold text-primary-strong shadow-btn hover:border-primary hover:bg-selected",
        outline:
          "border-input bg-card shadow-btn hover:border-primary hover:bg-accent hover:text-primary-strong aria-expanded:border-primary aria-expanded:bg-accent",
        secondary: "bg-secondary text-secondary-foreground hover:bg-muted",
        ghost: "hover:bg-muted hover:text-foreground aria-expanded:bg-muted",
        destructive: "border-red-800 bg-destructive font-semibold text-white shadow-btn hover:bg-red-800",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-(--control-height) gap-1.5 px-3",
        sm: "h-[calc(var(--control-height)-6px)] gap-1 px-2.5 text-(length:--text-note)",
        lg: "h-10 gap-2 px-4",
        icon: "size-(--control-height)",
        "icon-sm": "size-7",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  loading = false,
  disabled,
  children,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /** 処理中。二重送信を防ぎ、スピナーを出す */
    loading?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {loading && <Loader2Icon className="animate-spin" />}
          {children}
        </>
      )}
    </Comp>
  );
}

export { Button, buttonVariants };
