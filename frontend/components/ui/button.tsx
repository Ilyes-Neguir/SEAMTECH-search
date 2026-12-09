import { Button as ButtonPrimitive } from '@base-ui/react/button'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center gap-2 rounded-sm border border-transparent bg-clip-padding text-[0.8125rem] font-medium uppercase tracking-[0.06em] whitespace-nowrap transition-colors outline-none select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-45 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary',
        outline:
          'border-border bg-transparent text-foreground hover:border-foreground/40 hover:bg-accent active:bg-accent',
        secondary: 'border-border bg-card text-foreground hover:bg-accent active:bg-accent',
        ghost: 'bg-transparent text-muted-foreground hover:bg-accent hover:text-foreground',
        destructive:
          'border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20 active:bg-destructive/25',
        link: 'text-primary underline-offset-4 hover:underline normal-case',
      },
      size: {
        default: 'h-10 px-4',
        xs: 'h-7 gap-1 px-2 text-[0.6875rem]',
        sm: 'h-9 gap-1.5 px-3 text-[0.75rem]',
        lg: 'h-11 gap-2 px-5 text-[0.875rem]',
        icon: 'size-9 px-0',
        'icon-xs': 'size-6 px-0',
        'icon-sm': 'size-7 px-0',
        'icon-lg': 'size-10 px-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

function Button({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
