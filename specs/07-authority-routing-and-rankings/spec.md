# Spec: Authority Routing & Rankings

## Goal
Automatically route every complaint to the responsible Karachi authority and publish objective, results-based accountability rankings that cannot be gamed by likes.

## Ranking Formula
Single source of truth in `src/lib/ranking.ts`:
```text
score = resolved% - (2 × averageDays) - (3 × overdue) - (5 × reopened)
```
- Only department-resolved complaints (`resolved_department`) count toward the department's resolved score.
- Merged duplicates (`is_duplicate_of is not null`) are excluded.
- Supports time windows: week, month, year, and all time.
- Seeded with 6 Karachi authorities and `authority_routes` mappings.
