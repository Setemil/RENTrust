-- Inspection status history is evidence, like interest status history: append-only.
CREATE TRIGGER inspection_status_history_append_only BEFORE UPDATE OR DELETE ON inspection_status_history
FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER inspection_status_history_no_truncate BEFORE TRUNCATE ON inspection_status_history
FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();
