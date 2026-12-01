# Domain: cli (phase 2)

## Purpose
A small `todo` command for quick task actions from any terminal without starting Claude.

## Responsibilities (draft)
- `todo add "<title>" [--category X] [--due DATE]`
- `todo list [--status S] [--category X]`
- `todo done <id>`

## Status
**Not yet planned in detail.** Do not implement until the user confirms scope.

## Depends on
- core (services + persistence)

## Open questions
- Is this needed at all, given the MCP integration?
- Command name and how it is installed on PATH?
