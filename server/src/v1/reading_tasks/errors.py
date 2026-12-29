class ReadingTaskNotFoundError(Exception):
    """任务不存在或当前操作无法访问该任务。"""


class ReadingTaskAlreadyPublishedError(Exception):
    """已发布的任务不能通过草稿接口保存。"""


class ReadingTaskIncompleteError(Exception):
    def __init__(self, missing_fields: list[str]) -> None:
        self.missing_fields = missing_fields
        super().__init__(f"Fill in {', '.join(missing_fields)} before publishing.")
