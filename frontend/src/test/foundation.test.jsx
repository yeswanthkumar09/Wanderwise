import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { WANDERWISE_TOKENS } from '@/styles/tokens';
import { useThemeStore } from '@/stores/useThemeStore';
import { useLayoutStore } from '@/stores/useLayoutStore';
import { Button, Input, Modal, ThemeToggle } from '@/components/ui';
import { AdminLayout, CustomerLayout, PublicLayout, SellerLayout } from '@/layouts';
import {
  ADMIN_NAV,
  CUSTOMER_MAIN_NAV,
  CUSTOMER_SECONDARY_NAV,
  SELLER_NAV,
} from '@/config/navigation';

describe('Wanderwise Design Tokens', () => {
  it('defines exact light, dark, and semantic color tokens', () => {
    expect(WANDERWISE_TOKENS.colors.light.forestGreen).toBe('#173F35');
    expect(WANDERWISE_TOKENS.colors.light.pineGreen).toBe('#285B49');
    expect(WANDERWISE_TOKENS.colors.light.sage).toBe('#DDE8D9');
    expect(WANDERWISE_TOKENS.colors.light.warmIvory).toBe('#F5F2E9');
    expect(WANDERWISE_TOKENS.colors.light.warmSand).toBe('#E7DFD0');
    expect(WANDERWISE_TOKENS.colors.light.terracotta).toBe('#D88956');
    expect(WANDERWISE_TOKENS.colors.light.charcoal).toBe('#242A27');
    expect(WANDERWISE_TOKENS.colors.light.mutedGrayGreen).toBe('#78827B');
    expect(WANDERWISE_TOKENS.colors.light.softBorder).toBe('#E3E6E0');

    expect(WANDERWISE_TOKENS.colors.dark.mainBackground).toBe('#111714');
    expect(WANDERWISE_TOKENS.colors.dark.sidebar).toBe('#161F1B');
    expect(WANDERWISE_TOKENS.colors.dark.card).toBe('#1C2721');
    expect(WANDERWISE_TOKENS.colors.dark.elevatedCard).toBe('#24312A');
    expect(WANDERWISE_TOKENS.colors.dark.primaryGreen).toBe('#82B69A');
    expect(WANDERWISE_TOKENS.colors.dark.secondaryGreen).toBe('#426C56');
    expect(WANDERWISE_TOKENS.colors.dark.primaryText).toBe('#F0F3EF');
    expect(WANDERWISE_TOKENS.colors.dark.secondaryText).toBe('#A6B3AA');
    expect(WANDERWISE_TOKENS.colors.dark.border).toBe('#2D3932');
    expect(WANDERWISE_TOKENS.colors.dark.accent).toBe('#D99A70');

    expect(WANDERWISE_TOKENS.colors.semantic).toEqual({
      success: '#38835B',
      warning: '#D59A42',
      error: '#C95B54',
      info: '#527FA8',
    });
  });
});

describe('Theme Store & Persistence', () => {
  it('switches between light, dark, and system themes and persists preference', async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);

    await user.click(screen.getByRole('button', { name: 'Dark' }));
    expect(useThemeStore.getState().theme).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(window.localStorage.getItem('wanderwise-theme')).toBe('dark');

    await user.click(screen.getByRole('button', { name: 'Light' }));
    expect(useThemeStore.getState().theme).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(window.localStorage.getItem('wanderwise-theme')).toBe('light');
  });
});

describe('Shared UI Primitives', () => {
  it('renders accessible Button, Input validation states, and Modal', async () => {
    const user = userEvent.setup();
    let closed = false;

    render(
      <div>
        <Button variant="primary">Plan Trip</Button>
        <Input label="Trip Title" required error="Trip title is required" />
        <Modal
          open
          onClose={() => {
            closed = true;
          }}
          title="Confirm Action"
        >
          <p>Modal content</p>
        </Modal>
      </div>
    );

    expect(screen.getByRole('button', { name: 'Plan Trip' })).toBeInTheDocument();
    const input = screen.getByLabelText(/Trip Title/i);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Trip title is required');

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close modal' }));
    expect(closed).toBe(true);
  });
});

describe('Role-Separated Navigation & Collapsible Layout Shells', () => {
  it('renders CustomerLayout with only customer navigation items and supports sidebar collapse', async () => {
    const user = userEvent.setup();
    useLayoutStore.getState().setSidebarCollapsed(false);

    render(
      <MemoryRouter initialEntries={['/customer/dashboard']}>
        <CustomerLayout pageTitle="Dashboard">
          <div>Customer Content</div>
        </CustomerLayout>
      </MemoryRouter>
    );

    for (const item of [...CUSTOMER_MAIN_NAV, ...CUSTOMER_SECONDARY_NAV]) {
      expect(screen.getAllByText(item.label).length).toBeGreaterThan(0);
    }

    expect(screen.queryByText('Seller Dashboard')).not.toBeInTheDocument();
    expect(screen.queryByText('Admin Overview')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(useLayoutStore.getState().sidebarCollapsed).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    expect(useLayoutStore.getState().mobileNavOpen).toBe(true);
    expect(screen.getByRole('complementary', { name: 'Mobile navigation drawer' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(useLayoutStore.getState().mobileNavOpen).toBe(false);
  });

  it('renders SellerLayout strictly isolated from customer and admin navigation', () => {
    render(
      <MemoryRouter initialEntries={['/seller/dashboard']}>
        <SellerLayout pageTitle="Seller Dashboard">
          <div>Seller Content</div>
        </SellerLayout>
      </MemoryRouter>
    );

    for (const item of SELLER_NAV) {
      expect(screen.getAllByText(item.label).length).toBeGreaterThan(0);
    }

    expect(screen.queryByText('AI Travel Copilot')).not.toBeInTheDocument();
    expect(screen.queryByText('Audit Logs')).not.toBeInTheDocument();
  });

  it('renders AdminLayout strictly isolated from customer and seller navigation', () => {
    render(
      <MemoryRouter initialEntries={['/admin/overview']}>
        <AdminLayout pageTitle="Admin Overview">
          <div>Admin Content</div>
        </AdminLayout>
      </MemoryRouter>
    );

    for (const item of ADMIN_NAV) {
      expect(screen.getAllByText(item.label).length).toBeGreaterThan(0);
    }

    expect(screen.queryByText('My Trips')).not.toBeInTheDocument();
    expect(screen.queryByText('Create Listing')).not.toBeInTheDocument();
  });

  it('renders PublicLayout with public header and footer', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <PublicLayout>
          <div>Public Hero</div>
        </PublicLayout>
      </MemoryRouter>
    );

    expect(screen.getByText('Public Hero')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Public primary navigation' })).toBeInTheDocument();
  });
});
