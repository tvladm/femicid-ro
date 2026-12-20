import type { ComponentPropsWithoutRef, ElementType } from "react";

type ContainerProps<T extends ElementType> = {
  as?: T;
} & ComponentPropsWithoutRef<T>;

/** Centered content column (max 1360px) with responsive gutters. */
export function Container<T extends ElementType = "div">({ as, className = "", ...rest }: ContainerProps<T>) {
  const Tag = (as ?? "div") as ElementType;
  return <Tag className={`mx-auto w-full max-w-[1360px] px-5 sm:px-8 lg:px-10 ${className}`} {...rest} />;
}
