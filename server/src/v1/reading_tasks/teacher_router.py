from fastapi import APIRouter

from v1.auth.session import TeacherUser
from v1.reading_tasks.common_router import PageQuery, ResourceId
from v1.reading_tasks.deps import ReadingTaskQuerySvcDep, TeacherReadingTaskSvcDep
from v1.reading_tasks.schemas import DraftSave, PublishedTaskPatch, StatsGroup, StatsPage, TaskWriteRead

router = APIRouter()


@router.post(":getOrCreateDraft")
async def get_or_create_draft(
    class_id: ResourceId, user: TeacherUser, service: TeacherReadingTaskSvcDep,
) -> TaskWriteRead:
    return await service.get_or_create_draft(class_id=class_id, teacher_id=user.user_id)


@router.post("/{task_id}:saveDraft")
async def save_draft(
    class_id: ResourceId, task_id: ResourceId, draft: DraftSave,
    user: TeacherUser, service: TeacherReadingTaskSvcDep,
) -> TaskWriteRead:
    return await service.save_draft(
        class_id=class_id, task_id=task_id, teacher_id=user.user_id, draft=draft
    )


@router.post("/{task_id}:publish")
async def publish(
    class_id: ResourceId, task_id: ResourceId, user: TeacherUser,
    service: TeacherReadingTaskSvcDep,
) -> TaskWriteRead:
    return await service.publish(class_id=class_id, task_id=task_id, teacher_id=user.user_id)


@router.patch("/{task_id}")
async def update_task(
    class_id: ResourceId, task_id: ResourceId, patch: PublishedTaskPatch,
    user: TeacherUser, service: TeacherReadingTaskSvcDep,
) -> TaskWriteRead:
    return await service.update_published(
        class_id=class_id, task_id=task_id, teacher_id=user.user_id, patch=patch
    )


@router.get("/{task_id}/studentStats")
async def list_student_stats(
    class_id: ResourceId, task_id: ResourceId, user: TeacherUser,
    service: ReadingTaskQuerySvcDep, page: PageQuery = "1",
    group: StatsGroup = "all",
) -> StatsPage:
    return await service.stats(
        class_id=class_id, task_id=task_id, user=user, page=int(page), group=group
    )
