-- Existing triples stay untouched. Every insert or replacement must contain one example.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.generated_examples
    DROP CONSTRAINT generated_examples_examples_check,
    ADD CONSTRAINT ck_generated_examples_single
        CHECK (jsonb_typeof(examples) = 'array' AND jsonb_array_length(examples) = 1) NOT VALID;
COMMIT;
