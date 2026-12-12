import { createBrowserRouter, Link, RouterProvider } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CitizenLayout } from '../layouts/CitizenLayout';
import { ControlLayout } from '../layouts/ControlLayout';
import { FieldLayout } from '../layouts/FieldLayout';
import A1Login from '../surfaces/control/A1Login';
import { Placeholder } from '../surfaces/Placeholder';
import { RequireControl, RequireField, RequireResident, RootRedirect } from './guards';
import { C1Language, C1Otp, C1Phone, C1Village } from '../surfaces/citizen/C1Setup';
import C2Home from '../surfaces/citizen/C2Home';
import C3Guidance from '../surfaces/citizen/C3Guidance';
import A2Dashboard from '../surfaces/control/A2Dashboard';
import A3AlertComposer from '../surfaces/control/A3AlertComposer';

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
      { path: '/setup', element: <C1Language /> },
      { path: '/setup/phone', element: <C1Phone /> },
      { path: '/setup/otp', element: <C1Otp /> },
      { path: '/setup/village', element: <C1Village /> },
      // Guests open /sos straight from setup; Phase 3 gives the SOS screen its own citizen-or-guest guard.
      { path: '/sos', element: p('screens.sos', 'Phase 3') },
      {
        element: <RequireResident />,
        children: [
          { path: '/home', element: <C2Home /> },
          { path: '/guidance', element: <C3Guidance /> },
          { path: '/shelters', element: p('screens.shelters', 'Phase 4') },
          { path: '/my-requests', element: p('screens.myRequests', 'Phase 3') },
        ],
      },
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
          { path: '/control', element: <A2Dashboard /> },
          { path: '/control/alerts', element: <A3AlertComposer /> },
          { path: '/control/alerts/new', element: <A3AlertComposer /> },
          { path: '/control/alerts/:id', element: <A3AlertComposer /> },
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
