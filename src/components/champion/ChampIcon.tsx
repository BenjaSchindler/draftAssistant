import type { ChampionStatic } from "@/lib/types";

interface ChampIconProps {
  champion: Pick<ChampionStatic, "name" | "imageSquare">;
  size?: number;
  className?: string;
}

/** Square champion portrait, loaded straight from the Data Dragon CDN. */
export function ChampIcon({ champion, size = 48, className }: ChampIconProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={champion.imageSquare}
      alt={champion.name}
      width={size}
      height={size}
      loading="lazy"
      className={className}
      style={{ width: size, height: size }}
    />
  );
}
