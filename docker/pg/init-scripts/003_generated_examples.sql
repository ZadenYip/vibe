-- NULL card_id is the shared example. A manual replacement belongs only to its card.
CREATE TABLE IF NOT EXISTS generated_examples (
    def_id BIGINT NOT NULL REFERENCES definitions(def_id) ON DELETE RESTRICT,
    card_id BIGINT REFERENCES learning_cards(id) ON DELETE RESTRICT,
    examples JSONB NOT NULL CONSTRAINT ck_generated_examples_single
        CHECK (jsonb_typeof(examples) = 'array' AND jsonb_array_length(examples) = 1),
    generated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE NULLS NOT DISTINCT (def_id, card_id)
);
