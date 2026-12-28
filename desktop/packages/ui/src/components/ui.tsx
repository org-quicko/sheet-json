import * as React from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import { X } from "lucide-react"
import { create } from "zustand"
import { cn } from "#lib/utils"

/* shadcn/ui style primitives, owned in-repo. */

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-[13px] font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ring [&_svg]:size-3.5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        outline: "border border-input bg-background hover:bg-muted",
        ghost: "hover:bg-muted",
        destructive: "bg-destructive text-primary-foreground hover:bg-destructive/90",
      },
      size: { default: "h-7 px-3", sm: "h-6 px-2 text-xs", icon: "h-7 w-7" },
    },
    defaultVariants: { variant: "outline", size: "default" },
  },
)

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild, ...props }, ref) => {
  const Comp = asChild ? Slot : "button"
  return <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />
})
Button.displayName = "Button"

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      "h-7 w-full rounded-md border border-input bg-background px-2.5 text-[13px] placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50",
      className,
    )}
    {...props}
  />
))
Input.displayName = "Input"

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...props }, ref) => (
  <select
    ref={ref}
    className={cn("h-7 rounded-md border border-input bg-background px-2 text-[13px] focus-visible:outline-2 focus-visible:outline-ring", className)}
    {...props}
  />
))
Select.displayName = "Select"

export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd className={cn("rounded border border-border bg-muted px-1.5 py-px font-mono text-[11px] text-muted-foreground", className)}>{children}</kbd>
  )
}

export function Badge({ children, className, tone = "muted" }: { children: React.ReactNode; className?: string; tone?: "muted" | "destructive" | "success" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-1.5 py-px text-[11px] font-medium",
        tone === "muted" && "border border-border bg-muted text-muted-foreground",
        tone === "destructive" && "bg-destructive-soft text-destructive",
        tone === "success" && "bg-muted text-success",
        className,
      )}
    >
      {children}
    </span>
  )
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn("relative h-4 w-7 shrink-0 rounded-full border border-input transition-colors", checked ? "bg-primary" : "bg-muted")}
    >
      <span className={cn("absolute top-px size-3 rounded-full bg-background shadow transition-all", checked ? "left-[13px] bg-primary-foreground" : "left-px bg-muted-foreground")} />
    </button>
  )
}

export const Dialog = DialogPrimitive.Root

/** How many dialogs are on screen. Every dialog of the app is a DialogContent, so this is the one place that knows. */
const useDialogCount = create(() => 0)
export const isDialogOpen = () => useDialogCount.getState() > 0
export const useDialogOpen = () => useDialogCount((n) => n > 0)
/** Rendered inside the content, which is mounted only while its dialog is open. */
function CountDialog() {
  React.useEffect(() => {
    useDialogCount.setState((n) => n + 1, true)
    return () => useDialogCount.setState((n) => n - 1, true)
  }, [])
  return null
}

export const DialogContent = React.forwardRef<
  HTMLDivElement,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { hideClose?: boolean; overlayClassName?: string }
>(({ className, children, hideClose, overlayClassName, ...props }, ref) => (
  <DialogPrimitive.Portal>
    <DialogPrimitive.Overlay className={cn("fixed inset-0 z-50 bg-black/50", overlayClassName)} />
    <DialogPrimitive.Content
      ref={ref}
      className={cn("fixed left-1/2 top-[18%] z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 rounded-lg border border-border bg-background shadow-2xl", className)}
      {...props}
    >
      <CountDialog />
      {children}
      {!hideClose && (
        <DialogPrimitive.Close className="absolute right-3 top-3 rounded p-1 text-muted-foreground hover:bg-muted" aria-label="Close">
          <X className="size-4" />
        </DialogPrimitive.Close>
      )}
    </DialogPrimitive.Content>
  </DialogPrimitive.Portal>
))
DialogContent.displayName = "DialogContent"

export const DialogTitle = DialogPrimitive.Title
export const DialogDescription = DialogPrimitive.Description
