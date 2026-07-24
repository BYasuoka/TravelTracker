# TravelTracker CSV Schema

Canonical file: `data/travel-log.csv`

| Column | Meaning |
| --- | --- |
| `entry_id` | Stable UUID for a single work-date entry. |
| `trip_id` | Stable trip grouping key across related daily entries. |
| `state` | Two-letter US state or jurisdiction code where the work occurred. |
| `customer` | Customer or employer-facing client name. |
| `project_name` | Project, site, or assignment name. |
| `work_date` | Date work was performed, `YYYY-MM-DD`. |
| `trip_start_date` | Date the trip began, `YYYY-MM-DD`. |
| `trip_end_date` | Date the trip ended, `YYYY-MM-DD`. |
| `hours_worked` | Total hours worked that day. |
| `regular_hours` | Regular hours used in the estimate for that day. |
| `overtime_hours` | Overtime hours used in the estimate for that day. |
| `regular_rate` | Regular hourly pay rate used for the entry. |
| `overtime_rate` | Overtime hourly pay rate used for the entry. |
| `gross_pay` | Estimated gross pay for the day. |
| `quarter` | Calendar quarter derived from `work_date` (`Q1`-`Q4`). |
| `year` | Calendar year derived from `work_date`. |
| `notes` | Freeform notes for audit context. |
| `created_at` | ISO 8601 timestamp when the entry was created. |
| `updated_at` | ISO 8601 timestamp when the entry was last updated. |

Numeric fields are written with two decimal places so the CSV opens cleanly in Excel and stays predictable for quarter-end review.
