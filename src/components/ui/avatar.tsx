import { cn, avatarGradient } from "@/lib/utils";

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-extrabold text-white",
        avatarGradient(name),
        className
      )}
      aria-hidden
    >
      {initial}
    </span>
  );
}
