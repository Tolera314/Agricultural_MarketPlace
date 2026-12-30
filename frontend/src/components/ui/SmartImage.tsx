"use client";
import React from "react";
import NextImageImport, { type ImageProps } from "next/image";

const ResolvedNextImage = ((
  NextImageImport as unknown as { default?: React.ComponentType<ImageProps> }
)?.default ?? NextImageImport) as React.ComponentType<ImageProps>;

const OPTIMIZABLE_HOSTS = ["res.cloudinary.com", "googleusercontent.com"];

function shouldUseUnoptimized(src: ImageProps["src"]): boolean {
  if (typeof src !== "string") return false;
  if (
    src.startsWith("data:") ||
    src.startsWith("blob:") ||
    src.startsWith("/api/")
  ) {
    return true;
  }
  if (src.startsWith("/")) {
    return false;
  }
  try {
    const parsed = new URL(src);
    return !OPTIMIZABLE_HOSTS.some(
      (host) =>
        parsed.hostname === host || parsed.hostname.endsWith(`.${host}`),
    );
  } catch {
    return true;
  }
}

/**
 * Drop-in wrapper over Next.js `<Image>` that keeps automatic optimization for
 * bundled assets and approved CDNs while safely handling dynamic API proxy or blob URLs.
 */
export function SmartImage({
  unoptimized,
  src,
  alt,
  className,
  width,
  height,
  ...rest
}: ImageProps) {
  const isMockDom = typeof window !== "undefined" && !window.location?.href;
  const isNodeTestRunner =
    typeof process !== "undefined" && Boolean(process.env.NODE_TEST_CONTEXT);
  const resolvedSrc = typeof src === "string" ? src : "";
  if (
    isMockDom ||
    isNodeTestRunner ||
    (typeof ResolvedNextImage !== "function" &&
      typeof ResolvedNextImage !== "object") ||
    (typeof ResolvedNextImage === "object" &&
      !("render" in (ResolvedNextImage as object)))
  ) {
    return (
      <img
        src={resolvedSrc}
        alt={alt}
        width={width}
        height={height}
        className={className}
      />
    );
  }
  return (
    <ResolvedNextImage
      src={src}
      alt={alt}
      width={width}
      height={height}
      className={className}
      unoptimized={unoptimized ?? shouldUseUnoptimized(src)}
      {...rest}
    />
  );
}
