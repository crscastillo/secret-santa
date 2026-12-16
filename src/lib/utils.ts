import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const AVATAR_GRADIENTS = [
  "from-rose-500 to-orange-400",
  "from-emerald-500 to-teal-400",
  "from-violet-500 to-fuchsia-400",
  "from-amber-500 to-rose-400",
  "from-sky-500 to-indigo-400",
  "from-lime-500 to-emerald-400",
  "from-pink-500 to-rose-400",
  "from-indigo-500 to-sky-400",
];

/** A stable, name-derived gradient so each person's initial bubble stays the same color across renders. */
export function avatarGradient(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
}
