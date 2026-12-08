-- Store Nigerian mobile numbers one way, +234XXXXXXXXXX (see storedPhone in shared/format.ts),
-- so the same number typed differently can't open a second account. A number whose new form
-- already belongs to another account is left as it is, for staff to sort out.
UPDATE "users" AS u
SET "phone" = '+234' || substring(regexp_replace(u."phone", '[\s\-().]', '', 'g') from '([789][01][0-9]{8})$')
WHERE regexp_replace(u."phone", '[\s\-().]', '', 'g') ~ '^(\+?234|0)[789][01][0-9]{8}$'
  AND NOT EXISTS (
    SELECT 1 FROM "users" AS other
    WHERE other."id" <> u."id"
      AND other."phone" = '+234' || substring(regexp_replace(u."phone", '[\s\-().]', '', 'g') from '([789][01][0-9]{8})$')
  );
