-- Deleting an account or a bank used to leave its own operations pointing at
-- their counterparts, which could then be neither deleted nor paired again.
UPDATE "operation" o SET "transfer_account_id" = NULL, "transfer_operation_id" = NULL
FROM "account" a
JOIN "bank" b ON b."id" = a."bank_id"
WHERE a."id" = o."account_id"
  AND (a."deleted" OR b."deleted")
  AND (o."transfer_account_id" IS NOT NULL OR o."transfer_operation_id" IS NOT NULL);
