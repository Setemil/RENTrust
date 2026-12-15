-- Work verification: a renter's workplace email gets its own code channel, and a self-employed
-- renter's business certificate and status report are stored as private files.
ALTER TYPE "FilePurpose" ADD VALUE 'BUSINESS_CERTIFICATE';
ALTER TYPE "FilePurpose" ADD VALUE 'STATUS_REPORT';
ALTER TYPE "OtpChannel" ADD VALUE 'WORK_EMAIL';
