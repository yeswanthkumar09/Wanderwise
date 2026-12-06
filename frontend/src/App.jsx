import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import {
  AdminLayout,
  AuthenticationLayout,
  CustomerLayout,
  PublicLayout,
  SellerLayout,
} from '@/layouts';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { LandingPage } from '@/pages/foundation/LandingPage';
import { EmptyState, Button, LoadingState } from '@/components/ui';
import {
  ADMIN_NAV,
  CUSTOMER_MAIN_NAV,
  CUSTOMER_SECONDARY_NAV,
  SELLER_NAV,
} from '@/config/navigation';
import { useAuthStore } from '@/stores/useAuthStore';
import { applyThemeToDocument, useThemeStore } from '@/stores/useThemeStore';

function lazyNamed(loader, exportName) {
  return lazy(() => loader().then((mod) => ({ default: mod[exportName] })));
}

const AccountSettingsPage = lazyNamed(() => import('@/pages/auth/AccountSettingsPage'), 'AccountSettingsPage');
const ForgotPasswordPage = lazyNamed(() => import('@/pages/auth/ForgotPasswordPage'), 'ForgotPasswordPage');
const LoginPage = lazyNamed(() => import('@/pages/auth/LoginPage'), 'LoginPage');
const RegisterPage = lazyNamed(() => import('@/pages/auth/RegisterPage'), 'RegisterPage');
const ResetPasswordPage = lazyNamed(() => import('@/pages/auth/ResetPasswordPage'), 'ResetPasswordPage');
const VerifyEmailPage = lazyNamed(() => import('@/pages/auth/VerifyEmailPage'), 'VerifyEmailPage');
const DiscoverPage = lazyNamed(() => import('@/features/destinations/DiscoverPage'), 'DiscoverPage');
const DestinationDetailPage = lazyNamed(() => import('@/features/destinations/DestinationDetailPage'), 'DestinationDetailPage');
const SavedDestinationsPage = lazyNamed(() => import('@/features/saved-destinations/SavedDestinationsPage'), 'SavedDestinationsPage');
const AdminOverviewPage = lazyNamed(() => import('@/features/admin/overview/AdminOverviewPage'), 'AdminOverviewPage');
const AdminDestinationsPage = lazyNamed(() => import('@/features/admin/destinations/AdminDestinationsPage'), 'AdminDestinationsPage');
const AdminDestinationFormPage = lazyNamed(() => import('@/features/admin/destinations/AdminDestinationFormPage'), 'AdminDestinationFormPage');
const AdminDestinationReviewPage = lazyNamed(() => import('@/features/admin/destinations/AdminDestinationReviewPage'), 'AdminDestinationReviewPage');
const AdminSellerVerificationPage = lazyNamed(() => import('@/features/admin/sellers/AdminSellerVerificationPage'), 'AdminSellerVerificationPage');
const AdminTravelKnowledgePage = lazyNamed(() => import('@/features/admin/AdminTravelKnowledgePage'), 'AdminTravelKnowledgePage');
const AdminSellersPage = lazyNamed(() => import('@/features/admin/sellers/AdminSellersPage'), 'AdminSellersPage');
const AdminListingModerationPage = lazyNamed(() => import('@/features/admin/moderation/AdminListingModerationPage'), 'AdminListingModerationPage');
const AdminUsersPage = lazyNamed(() => import('@/features/admin/users/AdminUsersPage'), 'AdminUsersPage');
const AdminAuditLogsPage = lazyNamed(() => import('@/features/admin/audit-logs/AdminAuditLogsPage'), 'AdminAuditLogsPage');
const MarketplacePage = lazyNamed(() => import('@/features/marketplace/MarketplacePage'), 'MarketplacePage');
const ListingDetailPage = lazyNamed(() => import('@/features/marketplace/ListingDetailPage'), 'ListingDetailPage');
const PublicSellerProfilePage = lazyNamed(() => import('@/features/marketplace/PublicSellerProfilePage'), 'PublicSellerProfilePage');
const CustomerInquiriesPage = lazyNamed(() => import('@/features/marketplace/CustomerInquiriesPage'), 'CustomerInquiriesPage');
const CustomerBookingRequestsPage = lazyNamed(() => import('@/features/marketplace/CustomerBookingRequestsPage'), 'CustomerBookingRequestsPage');
const TripDashboardPage = lazyNamed(() => import('@/features/trips/TripDashboardPage'), 'TripDashboardPage');
const TripCreateWizardPage = lazyNamed(() => import('@/features/trips/TripCreateWizardPage'), 'TripCreateWizardPage');
const TripDetailPage = lazyNamed(() => import('@/features/trips/TripDetailPage'), 'TripDetailPage');
const ItineraryBuilderPage = lazyNamed(() => import('@/features/trips/ItineraryBuilderPage'), 'ItineraryBuilderPage');
const TripExpensesPage = lazyNamed(() => import('@/features/expenses/TripExpensesPage'), 'TripExpensesPage');
const TripRoutePlannerPage = lazyNamed(() => import('@/features/routing/TripRoutePlannerPage'), 'TripRoutePlannerPage');
const AiCopilotPage = lazyNamed(() => import('@/features/ai/AiCopilotPage'), 'AiCopilotPage');
const NotificationsPage = lazyNamed(() => import('@/features/notifications/NotificationsPage'), 'NotificationsPage');
const SellerDashboardPage = lazyNamed(() => import('@/features/seller/SellerDashboardPage'), 'SellerDashboardPage');
const SellerProfileOnboardingPage = lazyNamed(() => import('@/features/seller/SellerProfileOnboardingPage'), 'SellerProfileOnboardingPage');
const SellerListingsPage = lazyNamed(() => import('@/features/seller/SellerListingsPage'), 'SellerListingsPage');
const SellerListingFormPage = lazyNamed(() => import('@/features/seller/SellerListingFormPage'), 'SellerListingFormPage');
const SellerBookingRequestsPage = lazyNamed(() => import('@/features/seller/SellerBookingRequestsPage'), 'SellerBookingRequestsPage');
const SellerInquiriesPage = lazyNamed(() => import('@/features/seller/SellerInquiriesPage'), 'SellerInquiriesPage');
const SellerAnalyticsPage = lazyNamed(() => import('@/features/seller/SellerAnalyticsPage'), 'SellerAnalyticsPage');
const AboutPage = lazyNamed(() => import('@/pages/foundation/AboutPage'), 'AboutPage');
const ContactPage = lazyNamed(() => import('@/pages/foundation/ContactPage'), 'ContactPage');
const DesignSystemPage = lazyNamed(() => import('@/pages/foundation/DesignSystemPage'), 'DesignSystemPage');
const WorkspaceShellPage = lazyNamed(() => import('@/pages/foundation/WorkspaceShellPage'), 'WorkspaceShellPage');
const CustomerDashboardPage = lazyNamed(() => import('@/features/dashboard/CustomerDashboardPage'), 'CustomerDashboardPage');

function ThemeSynchronizer() {
  const resolvedTheme = useThemeStore((s) => s.resolvedTheme);
  const syncSystemTheme = useThemeStore((s) => s.syncSystemTheme);

  useEffect(() => {
    applyThemeToDocument(resolvedTheme);
  }, [resolvedTheme]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => syncSystemTheme();
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [syncSystemTheme]);

  return null;
}

function SessionBootstrapper() {
  const bootstrapSession = useAuthStore((s) => s.bootstrapSession);

  useEffect(() => {
    bootstrapSession();
  }, [bootstrapSession]);

  return null;
}

function renderCustomerPage(item) {
  if (item.id === 'dashboard') return <CustomerDashboardPage />;
  if (item.id === 'discover') return <DiscoverPage insideWorkspace />;
  if (item.id === 'marketplace') return <MarketplacePage basePath="/customer/marketplace" />;
  if (item.id === 'inquiries') return <CustomerInquiriesPage />;
  if (item.id === 'booking-requests') return <CustomerBookingRequestsPage />;
  if (item.id === 'notifications') return <NotificationsPage />;
  if (item.id === 'my-trips') return <TripDashboardPage />;
  if (item.id === 'trip-planner') return <TripCreateWizardPage />;
  if (item.id === 'copilot') return <AiCopilotPage />;
  if (item.id === 'saved') return <SavedDestinationsPage />;
  if (item.id === 'settings') return <AccountSettingsPage />;
  return <WorkspaceShellPage roleLabel="Customer / Traveler" routeTitle={item.label} />;
}

function renderSellerPage(item) {
  if (item.id === 'seller-dashboard') return <SellerDashboardPage />;
  if (item.id === 'my-listings') return <SellerListingsPage />;
  if (item.id === 'create-listing') return <SellerListingFormPage mode="create" />;
  if (item.id === 'booking-requests') return <SellerBookingRequestsPage />;
  if (item.id === 'customer-inquiries') return <SellerInquiriesPage />;
  if (item.id === 'listing-analytics') return <SellerAnalyticsPage />;
  if (item.id === 'seller-notifications') return <NotificationsPage />;
  if (item.id === 'business-profile') return <SellerProfileOnboardingPage />;
  if (item.id === 'seller-settings') return <AccountSettingsPage />;
  return <WorkspaceShellPage roleLabel="Seller / Travel Service Provider" routeTitle={item.label} />;
}

function renderAdminPage(item) {
  if (item.id === 'admin-overview') return <AdminOverviewPage />;
  if (item.id === 'destination-management') return <AdminDestinationsPage />;
  if (item.id === 'content-management') return <AdminTravelKnowledgePage />;
  if (item.id === 'seller-management') return <AdminSellersPage />;
  if (item.id === 'seller-verification') return <AdminSellerVerificationPage />;
  if (item.id === 'listing-moderation') return <AdminListingModerationPage />;
  if (item.id === 'user-management') return <AdminUsersPage />;
  if (item.id === 'audit-logs') return <AdminAuditLogsPage />;
  if (item.id === 'system-settings') return <AccountSettingsPage />;
  return <WorkspaceShellPage roleLabel="Platform Administrator" routeTitle={item.label} />;
}

export function AppRoutes() {
  const customerItems = [...CUSTOMER_MAIN_NAV, ...CUSTOMER_SECONDARY_NAV];

  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-content px-4 sm:px-6 lg:px-8 py-12">
          <LoadingState count={3} />
        </div>
      }
    >
      <Routes>
      {/* Public Editorial Layout */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/design-system" element={<DesignSystemPage />} />
        <Route path="/discover" element={<DiscoverPage />} />
        <Route path="/discover/:slug" element={<DestinationDetailPage />} />
        <Route
          path="/marketplace"
          element={
            <div className="mx-auto max-w-content px-4 sm:px-6 lg:px-8 py-10">
              <MarketplacePage basePath="/marketplace" />
            </div>
          }
        />
        <Route
          path="/marketplace/sellers/:sellerId"
          element={
            <div className="mx-auto max-w-content px-4 sm:px-6 lg:px-8 py-10">
              <PublicSellerProfilePage />
            </div>
          }
        />
        <Route
          path="/marketplace/:slug"
          element={
            <div className="mx-auto max-w-content px-4 sm:px-6 lg:px-8 py-10">
              <ListingDetailPage backTo="/marketplace" />
            </div>
          }
        />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/contact" element={<ContactPage />} />
      </Route>

      {/* Authentication Layout */}
      <Route element={<AuthenticationLayout />}>
        <Route path="/auth/login" element={<LoginPage />} />
        <Route path="/auth/register" element={<RegisterPage accountType="CUSTOMER" />} />
        <Route path="/seller/register" element={<RegisterPage accountType="SELLER" />} />
        <Route path="/auth/verify-email" element={<VerifyEmailPage />} />
        <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/auth/reset-password" element={<ResetPasswordPage />} />
      </Route>

      {/* Customer / Traveler Layout (strictly isolated + protected) */}
      <Route path="/customer" element={<Navigate to="/customer/dashboard" replace />} />
      <Route
        path="/customer/discover/:slug"
        element={
          <ProtectedRoute allowedRoles={['CUSTOMER']}>
            <CustomerLayout pageTitle="Destination Details">
              <DestinationDetailPage insideWorkspace />
            </CustomerLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/customer/marketplace/:slug"
        element={
          <ProtectedRoute allowedRoles={['CUSTOMER']}>
            <CustomerLayout pageTitle="Service Listing Details">
              <ListingDetailPage backTo="/customer/marketplace" />
            </CustomerLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/customer/trips/new"
        element={
          <ProtectedRoute allowedRoles={['CUSTOMER']}>
            <CustomerLayout pageTitle="Create New Trip">
              <TripCreateWizardPage />
            </CustomerLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/customer/trips/:tripId/itinerary"
        element={
          <ProtectedRoute allowedRoles={['CUSTOMER']}>
            <CustomerLayout pageTitle="Itinerary Builder">
              <ItineraryBuilderPage />
            </CustomerLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/customer/trips/:tripId/expenses"
        element={
          <ProtectedRoute allowedRoles={['CUSTOMER']}>
            <CustomerLayout pageTitle="Expenses & Budget">
              <TripExpensesPage />
            </CustomerLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/customer/trips/:tripId/route-planner"
        element={
          <ProtectedRoute allowedRoles={['CUSTOMER']}>
            <CustomerLayout pageTitle="Route & Feasibility">
              <TripRoutePlannerPage />
            </CustomerLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/customer/ai-copilot"
        element={
          <ProtectedRoute allowedRoles={['CUSTOMER']}>
            <CustomerLayout pageTitle="AI Travel Copilot">
              <AiCopilotPage />
            </CustomerLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/trips/:tripId/expenses"
        element={
          <ProtectedRoute allowedRoles={['CUSTOMER']}>
            <CustomerLayout pageTitle="Expenses & Budget">
              <TripExpensesPage />
            </CustomerLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/customer/trips/:tripId"
        element={
          <ProtectedRoute allowedRoles={['CUSTOMER']}>
            <CustomerLayout pageTitle="Trip Overview">
              <TripDetailPage />
            </CustomerLayout>
          </ProtectedRoute>
        }
      />
      {customerItems.map((item) => (
        <Route
          key={item.id}
          path={item.to}
          element={
            <ProtectedRoute allowedRoles={['CUSTOMER']}>
              <CustomerLayout pageTitle={item.label}>
                {renderCustomerPage(item)}
              </CustomerLayout>
            </ProtectedRoute>
          }
        />
      ))}

      {/* Seller / Provider Layout (strictly isolated + protected) */}
      <Route path="/seller" element={<Navigate to="/seller/dashboard" replace />} />
      <Route
        path="/seller/listings/:id/edit"
        element={
          <ProtectedRoute allowedRoles={['SELLER']}>
            <SellerLayout pageTitle="Edit Service Listing">
              <SellerListingFormPage mode="edit" />
            </SellerLayout>
          </ProtectedRoute>
        }
      />
      {SELLER_NAV.map((item) => (
        <Route
          key={item.id}
          path={item.to}
          element={
            <ProtectedRoute allowedRoles={['SELLER']}>
              <SellerLayout pageTitle={item.label}>
                {renderSellerPage(item)}
              </SellerLayout>
            </ProtectedRoute>
          }
        />
      ))}

      {/* Administrator Layout (strictly isolated + protected) */}
      <Route path="/admin" element={<Navigate to="/admin/overview" replace />} />
      <Route
        path="/admin/destinations/new"
        element={
          <ProtectedRoute allowedRoles={['ADMIN']}>
            <AdminLayout pageTitle="Create Destination">
              <AdminDestinationFormPage mode="create" />
            </AdminLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/destinations/:id/edit"
        element={
          <ProtectedRoute allowedRoles={['ADMIN']}>
            <AdminLayout pageTitle="Edit Destination">
              <AdminDestinationFormPage mode="edit" />
            </AdminLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/destinations/:id/review"
        element={
          <ProtectedRoute allowedRoles={['ADMIN']}>
            <AdminLayout pageTitle="Review Destination">
              <AdminDestinationReviewPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />
      {ADMIN_NAV.map((item) => (
        <Route
          key={item.id}
          path={item.to}
          element={
            <ProtectedRoute allowedRoles={['ADMIN']}>
              <AdminLayout pageTitle={item.label}>
                {renderAdminPage(item)}
              </AdminLayout>
            </ProtectedRoute>
          }
        />
      ))}

      {/* 404 Fallback */}
      <Route
        path="*"
        element={
          <PublicLayout>
            <div className="mx-auto max-w-narrow px-4 py-16">
              <EmptyState
                title="Page not found"
                description="The requested route does not exist in the Wanderwise application."
                action={
                  <a href="/">
                    <Button variant="primary">Return Home</Button>
                  </a>
                }
              />
            </div>
          </PublicLayout>
        }
      />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeSynchronizer />
      <SessionBootstrapper />
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </MotionConfig>
  );
}
