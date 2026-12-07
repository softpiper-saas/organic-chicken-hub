"use client";

import Image from "next/image";
import { useState } from "react";

// Vendor images come from many hosts, so they load directly instead of through the image optimizer.
export function ProductImage({ src, alt }: { src: string | null; alt: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || src === failedSrc || !/^https?:\/\//i.test(src)) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-muted text-center text-xs text-muted-foreground">
        No image
      </div>
    );
  }

  return (
    <Image
      src={src}
      alt={alt}
      fill
      unoptimized
      referrerPolicy="no-referrer"
      className="object-cover"
      onError={() => setFailedSrc(src)}
    />
  );
}
