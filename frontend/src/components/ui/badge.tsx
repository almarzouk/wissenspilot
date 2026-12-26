import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "hl inline-flex w-fit items-center gap-1.5 px-2.5 py-0.5 text-[13px] leading-5 font-medium whitespace-nowrap",
  {
    variants: {
      variant: {
        default: "",
        secondary: "hl-grey",
        destructive: "hl-red",
        warning: "hl-orange",
        outline: "hl-grey",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant, className }))}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
