-- Optional local demo only. Never mix these synthetic IDs with a real dictionary.
BEGIN;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM words) THEN
        RAISE NOTICE 'Dictionary already populated. Skipping demo data.';
        RETURN;
    END IF;

    INSERT INTO words (word_id, spelling, entry_version, phonetic_bre, phonetic_ame, created_at, updated_at)
    VALUES (9000000000001, 'bank', 1, '/bæŋk/', '/bæŋk/', 0, 0),
           (9000000000002, 'river', 1, '/ˈrɪvə/', '/ˈrɪvər/', 0, 0);

    INSERT INTO word_poses (pose_id, word_id, part_of_speech, created_at, updated_at)
    SELECT word_id, word_id, 'noun', 0, 0 FROM words
    WHERE word_id IN (9000000000001, 9000000000002);

    INSERT INTO definitions (def_id, word_pos_id, def_src, def_tgt, created_at, updated_at)
    VALUES (9000000000001, 9000000000001, 'a place that keeps money', '银行', 0, 0),
           (9000000000002, 9000000000001, 'the land along a river', '河岸', 0, 0),
           (9000000000003, 9000000000002, 'a natural stream of water', '河流', 0, 0);

    INSERT INTO examples (exp_id, def_id, ex_src, ex_tgt, created_at, updated_at)
    VALUES (9000000000001, 9000000000001, 'The bank closes at five.', '银行五点关门。', 0, 0),
           (9000000000002, 9000000000002, 'We sat on the bank of the river.', '我们坐在河岸上。', 0, 0),
           (9000000000003, 9000000000003, 'A river runs through the town.', '一条河流穿小镇而过。', 0, 0);
END $$;
COMMIT;
