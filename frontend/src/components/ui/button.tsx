import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[3px] text-[15px] font-medium disabled:pointer-events-none disabled:text-muted-foreground [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "swipe swipe-ink bg-primary text-primary-foreground disabled:bg-border",
        destructive:
          "bg-destructive text-destructive-foreground transition-colors hover:bg-[#a30f22] disabled:bg-border",
        outline: "swipe border-[1.5px] border-foreground bg-card disabled:border-border",
        secondary:
          "swipe bg-secondary text-secondary-foreground",
        ghost: "transition-colors hover:bg-accent",
        link: "text-info underline decoration-[1.5px] underline-offset-4 hover:decoration-[3px]",
      },
      size: {
        default: "h-11 px-5 py-2",
        sm: "h-9 px-3 text-sm",
        lg: "h-13 px-7 text-base",
        icon: "h-11 w-11",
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
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
