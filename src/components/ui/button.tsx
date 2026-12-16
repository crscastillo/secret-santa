import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-40 active:scale-[.97]",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-[0_4px_0_hsl(var(--primary)/0.55)] hover:brightness-110 active:shadow-[0_1px_0_hsl(var(--primary)/0.55)] active:translate-y-[3px]",
        secondary:
          "bg-secondary text-secondary-foreground shadow-[0_4px_0_hsl(var(--secondary)/0.55)] hover:brightness-110 active:shadow-[0_1px_0_hsl(var(--secondary)/0.55)] active:translate-y-[3px]",
        outline:
          "border-2 border-border bg-card text-foreground hover:border-primary/50 hover:bg-muted",
        ghost: "text-muted-foreground hover:bg-muted hover:text-foreground",
        link: "text-primary underline-offset-4 hover:underline",
        icon: "rounded-full text-secondary hover:bg-secondary/10",
      },
      size: {
        default: "h-12 px-5 py-2 text-base",
        sm: "h-9 rounded-lg px-3.5 text-sm",
        lg: "h-14 rounded-2xl px-8 text-lg",
        xs: "h-7 rounded-full px-3 text-xs",
        icon: "h-8 w-8 shrink-0",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
