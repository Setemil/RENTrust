import "@fontsource-variable/overpass";
import "@fontsource-variable/montserrat";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { AuthProvider } from "../app/auth";
import { ToastProvider } from "../app/toast";
import { AdminAudit, AdminInterests, AdminListings, AdminUsers, PeopleChecks, PropertyChecks } from "./Admin";
import { StaffInspections, StaffOfficers } from "./FieldWork";
import { StaffLayout, StaffLogin } from "./StaffShell";
import "../styles/tokens.css";
import "../styles/base.css";

// The staff site (admin-staging.rentrust.ng, admin-prod.rentrust.ng): RENTrust admins only. The API enforces the same rule.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/login" element={<StaffLogin />} />
            <Route element={<StaffLayout />}>
              <Route index element={<Navigate to="/checks" replace />} />
              <Route path="checks" element={<PeopleChecks />} />
              <Route path="documents" element={<PropertyChecks />} />
              <Route path="listings" element={<AdminListings />} />
              <Route path="officers" element={<StaffOfficers />} />
              <Route path="inspections" element={<StaffInspections />} />
              <Route path="interests" element={<AdminInterests />} />
              <Route path="users" element={<AdminUsers />} />
              <Route path="audit" element={<AdminAudit />} />
              <Route path="*" element={<Navigate to="/checks" replace />} />
            </Route>
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
