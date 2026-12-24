-- Local development only. Both demo accounts use 12345678.
BEGIN;

INSERT INTO users (login_id, nickname, role, password_hash)
VALUES
    ('teacher01', '测试老师', 2, '$2b$12$7wEnw7cantfbo1t33HqyMup3dvjzYW9o8EI64JOhpLxQcxoZv/KwW'),
    ('student01', '测试学生', 1, '$2b$12$KuhfPzwd6InZVnFbolI6suYPnCdu0MbfTSX1TIMrj4t.knZr.2NLC')
ON CONFLICT (login_id) DO NOTHING;

INSERT INTO classes (owner, name)
SELECT t.id, '阅读测试班'
FROM users t
WHERE t.login_id = 'teacher01' AND t.role = 2
  AND NOT EXISTS (
      SELECT 1 FROM classes
      WHERE owner = t.id AND name = '阅读测试班' AND deleted_at IS NULL
  );

INSERT INTO class_members (class_id, user_id)
SELECT c.id, s.id
FROM classes c
JOIN users t ON t.id = c.owner
JOIN users s ON s.login_id = 'student01' AND s.role = 1
WHERE t.login_id = 'teacher01' AND t.role = 2
  AND c.name = '阅读测试班' AND c.deleted_at IS NULL
ON CONFLICT DO NOTHING;

COMMIT;
