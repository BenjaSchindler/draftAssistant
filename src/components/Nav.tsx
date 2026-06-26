"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS: [string, string][] = [
  ["/draft", "Draft"],
  ["/team", "Team"],
  ["/meta", "Meta"],
];

export function Nav() {
  const path = usePathname() ?? "";
  return (
    <nav className="flex shrink-0 items-center gap-1 border-b border-[var(--color-rift-border)] bg-black/40 px-4 py-2">
      <span className="mr-3 text-sm font-bold">⚔ Draft Assistant</span>
      {LINKS.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          className={`rounded px-3 py-1 text-sm ${
            path.startsWith(href)
              ? "bg-blue-600 text-white"
              : "text-neutral-300 hover:bg-white/10"
          }`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
