/**
 * Optimizes Cloudinary image URLs for mobile screen sizes with `f_auto,q_auto`
 * while passing non-Cloudinary URLs through untouched.
 */
export function optimizeCloudinaryUrl(
  url?: string | null,
  options: { width?: number; height?: number } = {}
): string | null {
  if (!url || typeof url !== 'string') return url ?? null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  const marker = '/image/upload/';
  if (!trimmed.includes('res.cloudinary.com') || !trimmed.includes(marker)) {
    return trimmed;
  }

  const [prefix, rest] = trimmed.split(marker);
  if (!prefix || !rest) return trimmed;

  // Skip injection if delivery transforms are already embedded
  if (/^(f_auto|q_auto|w_\d+|c_\w+)/.test(rest)) {
    return trimmed;
  }

  const transforms = ['f_auto', 'q_auto'];
  if (options.width && options.width > 0) {
    transforms.push(`w_${Math.round(options.width)}`);
  }
  if (options.height && options.height > 0) {
    transforms.push(`h_${Math.round(options.height)}`);
  }
  if (options.width || options.height) {
    transforms.push('c_fill');
  }

  return `${prefix}${marker}${transforms.join(',')}/${rest}`;
}
