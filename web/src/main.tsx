import "@fontsource-variable/overpass";
import "@fontsource-variable/montserrat";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useParams } from "react-router";
import App from "./App";
import { AppLayout, GuestLayout } from "./app/AppShell";
import { AuthProvider } from "./app/auth";
import { EnquiryDetail, EnquiryList } from "./app/pages/Enquiries";
import Home from "./app/pages/Home";
import { InspectionDetail, InspectionList } from "./app/pages/Inspections";
import { InterestDetail, InterestList } from "./app/pages/Interests";
import ListingDetail from "./app/pages/ListingDetail";
import PropertyCode from "./app/pages/PropertyCode";
import Listings from "./app/pages/Listings";
import ForgotPassword from "./app/pages/ForgotPassword";
import Founder from "./app/pages/Founder";
import Legal from "./app/pages/Legal";
import Login from "./app/pages/Login";
import Notifications from "./app/pages/Notifications";
import Officer from "./app/pages/Officer";
import Profile from "./app/pages/Profile";
import ResetPassword from "./app/pages/ResetPassword";
import { PropertyDetail, PropertyList } from "./app/pages/Properties";
import { EditProperty, NewProperty } from "./app/pages/PropertyForm";
import Signup from "./app/pages/Signup";
import RequireRole from "./app/RequireRole";
import { ToastProvider } from "./app/toast";
import { privacy, terms } from "./legal/documents";
import "./styles/tokens.css";
import "./styles/base.css";

// rentrust.ng/p/RT-XXXX-XXXX, the address in a property's QR code, opens inside the app.
function CodeLink() {
  const { code } = useParams();
  return <Navigate to={`/app/p/${code}`} replace />;
}

const lister = (el: React.ReactNode) => <RequireRole roles={["LANDLORD", "AGENT"]}>{el}</RequireRole>;
const renter = (el: React.ReactNode) => <RequireRole roles={["SEEKER"]}>{el}</RequireRole>;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/" element={<App />} />
            <Route path="/terms" element={<Legal doc={terms} key="terms" />} />
            <Route path="/privacy" element={<Legal doc={privacy} key="privacy" />} />
            {/* A founder's full bio, linked from the landing page's About section. */}
            <Route path="/team/:slug" element={<Founder />} />
            {/* A property's QR code: opens the listing once signed in. */}
            <Route path="/p/:code" element={<CodeLink />} />
            <Route element={<GuestLayout />}>
              <Route path="/login" element={<Login />} />
              <Route path="/signup" element={<Signup />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
            </Route>
            <Route path="/app" element={<AppLayout />}>
              <Route path="p/:code" element={<PropertyCode />} />
              <Route index element={<Home />} />
              <Route path="profile" element={<Profile />} />
              <Route path="notifications" element={<Notifications />} />
              <Route path="listings" element={<Listings />} />
              <Route path="listings/saved" element={<Listings savedOnly key="saved" />} />
              <Route path="listings/:id" element={<ListingDetail />} />
              <Route path="interests" element={renter(<InterestList />)} />
              <Route path="interests/:id" element={renter(<InterestDetail />)} />
              <Route path="properties" element={lister(<PropertyList />)} />
              <Route path="properties/new" element={lister(<NewProperty />)} />
              <Route path="properties/:id" element={lister(<PropertyDetail />)} />
              <Route path="properties/:id/edit" element={lister(<EditProperty />)} />
              <Route path="enquiries" element={lister(<EnquiryList />)} />
              <Route path="inspections" element={<InspectionList />} />
              <Route path="inspections/:id" element={<InspectionDetail />} />
              <Route path="officer" element={<Officer />} />
              <Route path="enquiries/:id" element={<RequireRole roles={["LANDLORD", "AGENT", "ADMIN"]}><EnquiryDetail /></RequireRole>} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
