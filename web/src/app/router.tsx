import { createBrowserRouter, Link, RouterProvider } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CitizenLayout } from '../layouts/CitizenLayout';
import { ControlLayout } from '../layouts/ControlLayout';
import { FieldLayout } from '../layouts/FieldLayout';
import A1Login from '../surfaces/control/A1Login';
import { Placeholder } from '../surfaces/Placeholder';
import { LandingPage, RequireControl, RequireField, RequireResident, RootRedirect } from './guards';
import { C1Language, C1Otp, C1Phone, C1Village } from '../surfaces/citizen/C1Setup';
import C2Home from '../surfaces/citizen/C2Home';
import C3Guidance from '../surfaces/citizen/C3Guidance';
import C4Shelters from '../surfaces/citizen/C4Shelters';
import C5Sos from '../surfaces/citizen/C5Sos';
import C6MyRequests from '../surfaces/citizen/C6MyRequests';
import F1FieldHome from '../surfaces/field/F1FieldHome';
import F1RegisterResident from '../surfaces/field/F1RegisterResident';
import F2TaskDetail from '../surfaces/field/F2TaskDetail';
import F3ShelterUpdate from '../surfaces/field/F3ShelterUpdate';
import A2Dashboard from '../surfaces/control/A2Dashboard';
import A3AlertComposer from '../surfaces/control/A3AlertComposer';
import A4SosTriage, { PhoneRequest } from '../surfaces/control/A4SosTriage';
import A5Shelters from '../surfaces/control/A5Shelters';
import A6Timeline, { VillagePicker } from '../surfaces/control/A6Timeline';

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
  { path: '/about', element: <LandingPage /> },

  // Citizen app (phone, mobile + OTP login or guest)
  {
    element: <CitizenLayout />,
    children: [
      { path: '/setup', element: <C1Language /> },
      { path: '/setup/phone', element: <C1Phone /> },
      { path: '/setup/otp', element: <C1Otp /> },
      { path: '/setup/village', element: <C1Village /> },
      // Guests open /sos straight from setup; C5 itself sends anyone without a village to setup.
      { path: '/sos', element: <C5Sos /> },
      {
        element: <RequireResident />,
        children: [
          { path: '/home', element: <C2Home /> },
          { path: '/guidance', element: <C3Guidance /> },
          { path: '/shelters', element: <C4Shelters /> },
          { path: '/my-requests', element: <C6MyRequests /> },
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
          { path: '/field', element: <F1FieldHome /> },
          { path: '/field/sos', element: <C5Sos /> },
          { path: '/field/task/:id', element: <F2TaskDetail /> },
          { path: '/field/shelter', element: <F3ShelterUpdate /> },
          { path: '/field/register-resident', element: <F1RegisterResident /> },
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
          { path: '/control/sos/new', element: <PhoneRequest /> },
          { path: '/control/sos/:id', element: <A4SosTriage /> },
          { path: '/control/shelters', element: <A5Shelters /> },
          { path: '/control/village', element: <VillagePicker /> },
          { path: '/control/village/:id', element: <A6Timeline /> },
        ],
      },
    ],
  },

  { path: '*', element: <NotFound /> },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
