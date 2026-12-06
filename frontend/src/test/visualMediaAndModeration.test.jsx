import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MediaGalleryManager, TravelImage } from '@/components/ui';
import { AdminTravelKnowledgePage } from '@/features/admin/AdminTravelKnowledgePage';
import { AiCopilotPage } from '@/features/ai/AiCopilotPage';
import { useAuthStore } from '@/stores/useAuthStore';

describe('Place-Specific Visual Content & Image Governance Frontend', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: { id: 'adm1', name: 'Admin', email: 'admin@example.com', role: 'ADMIN' },
      accessToken: 'tok_admin',
      status: 'authenticated',
    });
  });

  it('handles missing fallback, broken-image fallback, lazy loading, 16:9 ratio, and attribution visibility', () => {
    render(
      <div>
        <TravelImage src="" alt="" fallbackTitle="Spiti Valley" aspect="video" />
        <TravelImage
          src="/images/broken.jpg"
          alt="Hawa Mahal Jaipur"
          caption="Pink sandstone facade"
          attribution="Wikimedia Contributor"
          license="CC BY-SA 4.0"
          sourceType="CURATED_PHOTOGRAPH"
          showCaptionBar
          aspect="video"
        />
        <TravelImage src="/images/curated/destinations/jaipur-rajasthan-1.jpg" alt="Hero photo" priority />
      </div>
    );

    // Missing image renders honest fallback title
    expect(screen.getByText('Spiti Valley')).toBeInTheDocument();

    // Non-priority image uses lazy loading & displays caption/attribution
    const hawaImg = screen.getByAltText('Hawa Mahal Jaipur');
    expect(hawaImg).toHaveAttribute('loading', 'lazy');
    expect(hawaImg.closest('div')).toHaveClass('aspect-video');
    expect(screen.getByText('Pink sandstone facade')).toBeInTheDocument();
    expect(screen.getByText(/Wikimedia Contributor/)).toBeInTheDocument();

    // Priority hero image uses eager loading
    expect(screen.getByAltText('Hero photo')).toHaveAttribute('loading', 'eager');

    // Firing error switches to broken-image fallback without broken img node
    fireEvent.error(hawaImg);
    expect(screen.getByText('Image unavailable')).toBeInTheDocument();
  });

  it('validates client uploads, edits alt text, reorders, and removes items in MediaGalleryManager', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onUploadFile = vi.fn(async () => ({
      assetId: 'a1',
      publicId: 'wanderwise/listings/mock_1',
      url: '/media/public/photo1.jpg',
      altText: 'Initial photo',
    }));

    const { rerender, container } = render(
      <MediaGalleryManager
        label="Package Gallery"
        items={[
          { publicId: 'p1', url: '/images/1.jpg', altText: 'First photo', order: 0 },
          { publicId: 'p2', url: '/images/2.jpg', altText: 'Second photo', order: 1 },
        ]}
        onChange={onChange}
        onUploadFile={onUploadFile}
      />
    );

    // Invalid MIME file fails client-side immediately without calling onUploadFile
    const fileInput = container.querySelector('input[type="file"]');
    const badFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(await screen.findByRole('alert')).toHaveTextContent(/Only JPEG, PNG, and WebP/i);
    expect(onUploadFile).not.toHaveBeenCalled();

    // Reorder second image left
    await user.click(screen.getByRole('button', { name: 'Move image 2 left' }));
    expect(onChange).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ publicId: 'p2', order: 0 }),
        expect.objectContaining({ publicId: 'p1', order: 1 }),
      ])
    );

    // Edit alt text on first card
    const altInputs = screen.getAllByLabelText(/Alt text/i);
    fireEvent.change(altInputs[0], { target: { value: 'Updated Amber Fort view' } });
    expect(onChange).toHaveBeenCalled();

    rerender(
      <MediaGalleryManager
        label="Package Gallery"
        items={[{ publicId: 'p1', url: '/images/1.jpg', altText: 'First photo', order: 0 }]}
        onChange={onChange}
        onUploadFile={onUploadFile}
      />
    );
    await user.click(screen.getByRole('button', { name: 'Remove image' }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('supports Admin Image Governance moderation queue (Verify and Reject with reason)', async () => {
    const user = userEvent.setup();
    const moderateSpy = vi.fn();

    globalThis.fetch = vi.fn(async (url, opts) => {
      const u = String(url);
      if (u.includes('/admin/media/') && u.endsWith('/moderate')) {
        moderateSpy(JSON.parse(opts.body));
        return new Response(JSON.stringify({ success: true, data: { media: { verificationStatus: 'VERIFIED' } } }), { status: 200 });
      }
      if (u.includes('/admin/media')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [
                {
                  assetId: 'media1',
                  publicId: 'curated/destinations/jaipur-1',
                  url: '/images/curated/destinations/jaipur-rajasthan-1.jpg',
                  altText: 'Hawa Mahal east facade',
                  caption: 'Jaipur landmark photo',
                  sourceType: 'CURATED_PHOTOGRAPH',
                  sourceUrl: 'https://commons.wikimedia.org/wiki/File:Hawa_Mahal.jpg',
                  attribution: 'Chainwit',
                  license: 'CC BY-SA 4.0',
                  verificationStatus: 'NEEDS_REVIEW',
                  destination: { id: 'd1', name: 'Jaipur', slug: 'jaipur-rajasthan' },
                },
              ],
            },
          }),
          { status: 200 }
        );
      }
      if (u.includes('/admin/destinations')) {
        return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
      }
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
    });

    render(
      <MemoryRouter initialEntries={['/admin/content']}>
        <Routes>
          <Route path="/admin/content" element={<AdminTravelKnowledgePage />} />
        </Routes>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: 'Image Governance' }));
    expect(await screen.findByText('Hawa Mahal east facade')).toBeInTheDocument();
    expect(screen.getByText(/Attribution: Chainwit/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Verify Photo' }));
    await waitFor(() => {
      expect(moderateSpy).toHaveBeenCalledWith({ verificationStatus: 'VERIFIED' });
    });

    await user.click(screen.getByRole('button', { name: 'Reject' }));
    await user.type(screen.getByLabelText(/Moderation Rejection Reason/i), 'Wrong city skyline pictured');
    await user.click(screen.getByRole('button', { name: 'Reject Image' }));
    await waitFor(() => {
      expect(moderateSpy).toHaveBeenCalledWith({
        verificationStatus: 'REJECTED',
        moderationReason: 'Wrong city skyline pictured',
      });
    });
  });

  it('renders backend-resolved verified destination and attraction images in AI Copilot cards', async () => {
    useAuthStore.setState({
      user: { id: 'u1', name: 'Aarav', email: 'aarav@example.com', role: 'CUSTOMER' },
      accessToken: 'tok_user',
      status: 'authenticated',
    });

    globalThis.fetch = vi.fn(async (url) => {
      const u = String(url);
      if (u.includes('/ai/health')) {
        return new Response(JSON.stringify({ success: true, data: { configured: true, provider: 'mock' } }), { status: 200 });
      }
      if (u.includes('/ai/conversations') && !u.includes('/ai/conversations/')) {
        return new Response(JSON.stringify({ success: true, data: { items: [{ id: 'c1', title: 'Jaipur Sights' }] } }), { status: 200 });
      }
      if (u.includes('/ai/conversations/c1')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              conversation: { id: 'c1', title: 'Jaipur Sights' },
              messages: [
                {
                  id: 'm1',
                  role: 'assistant',
                  content: 'Here are curated places in Jaipur.',
                  structuredBlocks: [
                    {
                      type: 'destinationCards',
                      title: 'Verified Destinations',
                      items: [
                        {
                          id: 'd1',
                          name: 'Jaipur',
                          slug: 'jaipur-rajasthan',
                          country: 'India',
                          coverImage: {
                            url: '/images/curated/destinations/jaipur-rajasthan-1.jpg',
                            altText: 'Hawa Mahal in Jaipur',
                            sourceType: 'CURATED_PHOTOGRAPH',
                          },
                        },
                      ],
                    },
                    {
                      type: 'attractionCards',
                      title: 'Curated Attractions',
                      items: [
                        {
                          id: 'a1',
                          name: 'Amber Fort',
                          category: 'HISTORICAL',
                          image: {
                            url: '/images/curated/attractions/amber-fort-jaipur-1.jpg',
                            altText: 'Amber Fort overlooking Maota Lake',
                            sourceType: 'CURATED_PHOTOGRAPH',
                          },
                        },
                      ],
                    },
                  ],
                },
              ],
              actions: [],
            },
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });

    render(
      <MemoryRouter initialEntries={['/customer/copilot']}>
        <Routes>
          <Route path="/customer/copilot" element={<AiCopilotPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByAltText('Hawa Mahal in Jaipur')).toHaveAttribute(
      'src',
      '/images/curated/destinations/jaipur-rajasthan-1.jpg'
    );
    expect(screen.getByAltText('Amber Fort overlooking Maota Lake')).toHaveAttribute(
      'src',
      '/images/curated/attractions/amber-fort-jaipur-1.jpg'
    );
  });
});
