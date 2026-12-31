import type { ComponentPropsWithoutRef, ElementType } from "react";

type ContainerProps<T extends ElementType> = {
  as?: T;
  /** The header, the map and the footer use the wide column; text pages the narrower one. */
  wide?: boolean;
} & ComponentPropsWithoutRef<T>;

/** Centred content column. The gutters come from the width, so edges line up exactly between sections. */
export function Container<T extends ElementType = "div">({ as, wide = false, className = "", ...rest }: ContainerProps<T>) {
  const Tag = (as ?? "div") as ElementType;
  const width = wide
    ? "w-[min(100%-3rem,77.5rem)] sm:w-[min(100%-5rem,77.5rem)]"
    : "w-[min(100%-3rem,69.375rem)] sm:w-[min(100%-5rem,69.375rem)]";
  return <Tag className={`mx-auto ${width} ${className}`} {...rest} />;
}
