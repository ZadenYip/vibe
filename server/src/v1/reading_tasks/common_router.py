from typing import Annotated, Literal

from fastapi import APIRouter, Path, Query

from v1.auth.session import CurrentUser
from v1.reading_tasks.deps import ReadingTaskQuerySvcDep
from v1.reading_tasks.schemas import FullTaskDetail, PublishedTaskDetail, TaskPage

router = APIRouter()
ResourceId = Annotated[int, Path(gt=0, le=2**63 - 1)]
PageQuery = Annotated[str, Query(pattern=r"^[0-9]*[1-9][0-9]*$", max_length=100)]


@router.get("", response_model_exclude_none=True)
async def list_tasks(
    class_id: ResourceId, user: CurrentUser, service: ReadingTaskQuerySvcDep,
    page: PageQuery = "1",
    q: Annotated[str, Query(max_length=50)] = "",
) -> TaskPage:
    return await service.list_tasks(class_id=class_id, user=user, page=int(page), query=q.strip())


@router.get("/{task_id}")
async def get_task(
    class_id: ResourceId, task_id: ResourceId, user: CurrentUser,
    service: ReadingTaskQuerySvcDep, view: Literal["FULL"] | None = None,
) -> FullTaskDetail | PublishedTaskDetail:
    return await service.detail(
        class_id=class_id, task_id=task_id, user=user, full=view == "FULL"
    )
