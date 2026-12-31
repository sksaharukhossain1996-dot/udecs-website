import React from 'react';

/**
 * Product photo that degrades to a neutral tile when the image is missing or the link is dead.
 * The catalog hands out an image path for every product, but ~73 listings have no photo in the
 * supplier source; a broken-image icon looks worse than a clean placeholder.
 */
export function SafeProductImage({
  src,
  alt,
  fallback = 'UDECS',
  className,
}: {
  src?: string;
  alt?: string;
  fallback?: React.ReactNode;
  className?: string;
}) {
  const [bad, setBad] = React.useState(false);
  if (!src || bad) {
    return (
      <span
        aria-label={alt ? `${alt} - photo coming soon` : 'Photo coming soon'}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '100%',
          height: '100%',
          fontSize: 10,
          letterSpacing: '.08em',
          fontWeight: 700,
          color: '#8a93a3',
          textAlign: 'center',
          padding: 4,
        }}
      >
        {fallback}
      </span>
    );
  }
  return <img
      src={src}
      alt={alt || ''}
      loading="lazy"
      decoding="async"
      crossOrigin="anonymous"
      className={className}
      onError={() => setBad(true)}
    />;
}
