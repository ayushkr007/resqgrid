import { createBrowserRouter, Link, RouterProvider } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CitizenLayout } from '../layouts/CitizenLayout';
import { ControlLayout } from '../layouts/ControlLayout';
import { FieldLayout } from '../layouts/FieldLayout';
import A1Login from '../surfaces/control/A1Login';
import { Placeholder } from '../surfaces/Placeholder';
import { RequireControl, RequireField, RootRedirect } from './guards';

function NotFound() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="text-xl font-bold">{t('notFound.title')}</h1>
      <Link to="/" className="mt-4 inline-flex min-h-touch items-center font-semibold text-blue underline">{t('notFound.back')}</Link>
    </main>
  );
}

const p = (titleKey: string, phase: string) => <Placeholder titleKey={titleKey} phase={phase} />;

export const router = createBrowserRouter([
  { path: '/', element: <RootRedirect /> },

  // Citizen app (phone, mobile + OTP login or guest)
  {
    element: <CitizenLayout />,
    children: [
      { path: '/setup', element: p('screens.setupLanguage', 'Phase 2') },
      { path: '/setup/phone', element: p('screens.setupPhone', 'Phase 2') },
      { path: '/setup/otp', element: p('screens.setupOtp', 'Phase 2') },
      { path: '/setup/village', element: p('screens.setupVillage', 'Phase 2') },
      { path: '/home', element: p('screens.home', 'Phase 2') },
      { path: '/guidance', element: p('screens.guidance', 'Phase 2') },
      { path: '/shelters', element: p('screens.shelters', 'Phase 4') },
      { path: '/sos', element: p('screens.sos', 'Phase 3') },
      { path: '/my-requests', element: p('screens.myRequests', 'Phase 3') },
    ],
  },

  // Field app (volunteer, shelter manager)
  {
    element: <RequireField />,
    children: [
      {
        element: <FieldLayout />,
        children: [
          { path: '/field', element: p('screens.fieldHome', 'Phase 3') },
          { path: '/field/task/:id', element: p('screens.taskDetail', 'Phase 3') },
          { path: '/field/shelter', element: p('screens.shelterUpdate', 'Phase 4') },
          { path: '/field/register-resident', element: p('screens.registerResident', 'Phase 3') },
        ],
      },
    ],
  },

  // Control room (laptop)
  { path: '/control/login', element: <A1Login /> },
  {
    element: <RequireControl />,
    children: [
      {
        element: <ControlLayout />,
        children: [
          { path: '/control', element: p('screens.dashboard', 'Phase 2–3') },
          { path: '/control/alerts/new', element: p('screens.alertComposer', 'Phase 2') },
          { path: '/control/sos/:id', element: p('screens.sosTriage', 'Phase 3') },
          { path: '/control/shelters', element: p('screens.sheltersAdmin', 'Phase 4') },
          { path: '/control/village/:id', element: p('screens.villageTimeline', 'Phase 4') },
        ],
      },
    ],
  },

  { path: '*', element: <NotFound /> },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
