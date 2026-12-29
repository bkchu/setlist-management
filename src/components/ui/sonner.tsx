import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="dark"
      className="toaster group"
      toastOptions={{
        unstyled: false,
        classNames: {
          toast: [
            "group toast",
            "bg-surface-overlay! text-fg!",
            "border! border-hairline! rounded-md!",
            "shadow-ambient-low!",
            "font-sans!",
          ].join(" "),
          title: "text-title! text-fg!",
          description: "text-body! text-fg-muted!",
          actionButton:
            "h-11! shrink-0! rounded-md! border! border-hairline-strong! bg-transparent! px-3.5! text-title! text-fg!",
          cancelButton: "bg-transparent! text-fg-muted! rounded-md!",
          success: "text-fg!",
          error: "text-coral!",
          warning: "text-fg!",
          info: "text-fg!",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
