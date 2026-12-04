import { useState } from 'react';
import { ExternalLink, ImageOff } from 'lucide-react';
import { displayDomain, feedAspectRatio, safeHttpUrl, splitPrimaryText } from './launch-card-model';

export interface MetaFeedPreviewProps {
  headline: string;
  body: string;
  /** The URL clicks go to (the one sent as link_data.link). */
  destination?: string;
  ctaLabel: string;
  imageUrl?: string;
  onImageError?: () => void;
  /** Art-direction note shown while there is no image yet. */
  visualBrief?: string;
}

/**
 * A Meta Feed ad as people see it: primary text with "… See more" (full text one click away), the media, then the link bar
 * with the display domain, the headline under it and the CTA button; the whole bar is the clickable destination.
 */
export function MetaFeedPreview({ headline, body, destination, ctaLabel, imageUrl, onImageError, visualBrief }: MetaFeedPreviewProps) {
  const [expanded, setExpanded] = useState(false);
  const [natural, setNatural] = useState<{ w: number; h: number } | undefined>(undefined);
  const { visible, rest } = splitPrimaryText(body);
  const domain = displayDomain(destination);
  const href = safeHttpUrl(destination);
  const imgSrc = safeHttpUrl(imageUrl);
  const bar = (
    <div className="flex items-center gap-3 bg-[#F0F2F5] px-3 py-2.5">
      <div className="min-w-0 flex-1">
        {domain && <p data-testid="feed-domain" className="truncate text-[11px] font-medium tracking-wide text-slate-500">{domain}</p>}
        <p data-testid="feed-headline" className="truncate text-body font-semibold leading-snug text-[#0B0D12]">{headline}</p>
      </div>
      <span data-testid="feed-cta" className="shrink-0 rounded-md bg-[#D8DADF] px-3 py-1.5 text-caption font-semibold text-[#0B0D12]">{ctaLabel}</span>
    </div>
  );
  return (
    <div className="mt-2.5 overflow-hidden rounded-lg border border-[#E2E8F0] bg-white">
      <div className="px-3 pt-3">
        <p className="text-[11px] text-slate-500">Sponsored</p>
        <p data-testid="feed-primary" className="mt-1.5 whitespace-pre-wrap text-caption text-[#0B0D12]">
          {expanded || !rest ? (
            <>{visible}{rest ? ` ${rest}` : ''}</>
          ) : (
            <>
              {visible}
              {'… '}
              <button type="button" onClick={() => setExpanded(true)} className="font-medium text-slate-500 hover:underline">
                See more
              </button>
            </>
          )}
        </p>
      </div>
      <div className="mt-2.5">
        {imgSrc ? (
          // Shown at the ratio Meta Feed uses (the image's own, clamped to 1.91:1..4:5), so a 4:5 creative is not cropped to a strip.
          <div data-testid="feed-media" className="w-full overflow-hidden bg-[#E8EBF0]" style={{ aspectRatio: String(feedAspectRatio(natural?.w, natural?.h)) }}>
            <img
              src={imgSrc}
              alt={headline}
              onError={onImageError}
              onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              className="h-full w-full object-cover"
            />
          </div>
        ) : (
          <div className="flex h-28 flex-col items-center justify-center gap-1 bg-[#E8EBF0] px-4 text-center text-[11px] text-slate-500">
            <ImageOff className="h-4 w-4" aria-hidden />
            <span>{visualBrief ? `Image to add: ${visualBrief}` : 'No image yet. Meta Feed ads need one before launch.'}</span>
          </div>
        )}
      </div>
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" aria-label={`Open ${href}`} className="block hover:bg-[#E9EBEF]">
          {bar}
        </a>
      ) : (
        bar
      )}
      {destination && (
        <div className="flex items-center gap-1 border-t border-[#E2E8F0] px-3 py-1.5 text-[11px] text-slate-500">
          <span className="shrink-0">Goes to</span>
          {href ? (
          <a href={href} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1 text-[#2563EB] hover:underline">
            <span data-testid="feed-destination" className="truncate">{destination}</span>
            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
          </a>
          ) : (
            <span data-testid="feed-destination" className="truncate">{destination}</span>
          )}
        </div>
      )}
    </div>
  );
}
