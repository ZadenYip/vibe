from fastapi import APIRouter

from v1.reading_tasks import common_router, learning, questions, teacher_router, timing

router = APIRouter(tags=["阅读任务"])
prefix = "/classes/{class_id}/readingTasks"
router.include_router(teacher_router.router, prefix=prefix)
router.include_router(timing.router, prefix=prefix)
router.include_router(learning.router, prefix=prefix)
router.include_router(questions.router, prefix=prefix)
router.include_router(common_router.router, prefix=prefix)
