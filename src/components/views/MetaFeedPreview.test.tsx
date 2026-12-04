import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MetaFeedPreview } from './MetaFeedPreview';

describe('MetaFeedPreview image', () => {
  it('shows a 4:5 creative at 4:5 (not cropped to a wide strip) and a wide one at its own ratio', () => {
    const { rerender } = render(
      <MetaFeedPreview headline="h" body="b" ctaLabel="Learn more" imageUrl="https://v3.fal.media/files/x.png" />
    );
    const img = screen.getByAltText('h') as HTMLImageElement;
    Object.defineProperty(img, 'naturalWidth', { value: 1024, configurable: true });
    Object.defineProperty(img, 'naturalHeight', { value: 1280, configurable: true });
    fireEvent.load(img);
    expect(screen.getByTestId('feed-media').style.aspectRatio).toMatch(/^0\.8/);
    expect(img.className).not.toMatch(/h-44/);

    rerender(<MetaFeedPreview headline="h" body="b" ctaLabel="Learn more" imageUrl="https://example.com/og.png" />);
    Object.defineProperty(img, 'naturalWidth', { value: 1200, configurable: true });
    Object.defineProperty(img, 'naturalHeight', { value: 630, configurable: true });
    fireEvent.load(img);
    expect(Number(screen.getByTestId('feed-media').style.aspectRatio)).toBeCloseTo(1.905, 2);
  });
});
