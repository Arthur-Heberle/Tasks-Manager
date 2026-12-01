---
name: next-task
description: Take the user's top task from the Doing column of their TaskBoard (via the taskboard MCP server), do it, log a note and mark it done. Use when the user types /next-task or asks to "do my next task".
---

# /next-task

Work through the user's next TaskBoard task using the `taskboard` MCP tools.

1. Call `list_tasks` with `status: "doing"`. The first result (lowest `position`) is the top task.
   - If Doing is empty, **do not pick a task yourself**. Show the top few To do tasks
     (`list_tasks` with `status: "todo"`) and ask the user which one to take.
2. Call `get_task` with its id and read the title, description and the notes history.
3. Tell the user which task you are taking and how you plan to do it. If the task is unclear,
   or it is not something you can do from this terminal (for example, a real-world errand),
   ask the user before doing anything. Never guess what the task means.
4. Do the work.
5. Call `add_note` with a short markdown summary: what you did, files touched, anything left open.
6. Call `complete_task` only if the task is fully done. If it is not, keep it in Doing and say
   what remains in the note.

Every write tool (`add_note`, `complete_task`, ...) asks the user for approval. That is
intended. Never try to work around it.
