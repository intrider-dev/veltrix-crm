-- name: GetNavigationCounts :one
-- Counters next to the navigation items. Each count follows the same visibility
-- rules as the list it links to: stage access for deals and leads, project
-- visibility and assignments for projects, and the actor's own tasks and mail.
SELECT
  (SELECT count(*)
     FROM sales.deals deal
    WHERE deal.workspace_id = sqlc.arg(workspace_id)
      AND deal.deleted_at IS NULL
      AND deal.status = 'open'
      AND sales.pipeline_stage_access_allowed(deal.workspace_id, deal.stage_id, 'view'))::bigint AS open_deals,
  (SELECT count(*)
     FROM sales.leads lead
    WHERE lead.workspace_id = sqlc.arg(workspace_id)
      AND lead.deleted_at IS NULL
      AND lead.status IN ('new', 'qualified')
      AND (lead.stage_id IS NULL
           OR sales.lead_stage_access_allowed(lead.workspace_id, lead.stage_id, 'view')))::bigint AS open_leads,
  (SELECT count(*)
     FROM projects.projects project
    WHERE project.workspace_id = sqlc.arg(workspace_id)
      AND project.deleted_at IS NULL
      AND project.status = 'active'
      AND (
        project.visibility = 'workspace'
        OR sqlc.arg(actor_role)::text IN ('owner', 'admin')
        OR project.owner_user_id = sqlc.arg(actor_user_id)
        OR EXISTS (
          SELECT 1 FROM projects.project_assignments assignment
           WHERE assignment.workspace_id = project.workspace_id
             AND assignment.project_id = project.id
             AND (
               assignment.user_id = sqlc.arg(actor_user_id)
               OR EXISTS (
                 SELECT 1 FROM tenancy.team_memberships department_member
                  WHERE department_member.workspace_id = project.workspace_id
                    AND department_member.team_id = assignment.department_id
                    AND department_member.membership_id = sqlc.arg(membership_id)
               )
             )
        )
      ))::bigint AS active_projects,
  (SELECT count(*)
     FROM activities.activities activity
    WHERE activity.workspace_id = sqlc.arg(workspace_id)
      AND activity.deleted_at IS NULL
      AND activity.activity_type = 'task'
      AND activity.status = 'open'
      AND (
        activity.assignee_user_id = sqlc.arg(actor_user_id)
        OR EXISTS (
          SELECT 1 FROM activities.activity_assignments assignment
           WHERE assignment.workspace_id = activity.workspace_id
             AND assignment.activity_id = activity.id
             AND assignment.assignment_kind = 'responsible'
             AND (
               assignment.user_id = sqlc.arg(actor_user_id)
               OR EXISTS (
                 SELECT 1 FROM tenancy.team_memberships department_member
                  WHERE department_member.workspace_id = activity.workspace_id
                    AND department_member.team_id = assignment.department_id
                    AND department_member.membership_id = sqlc.arg(membership_id)
               )
             )
        )
      ))::bigint AS my_open_tasks,
  (SELECT COALESCE(sum(folder.unread_count), 0)
     FROM mailbox.folders folder
    WHERE folder.workspace_id = sqlc.arg(workspace_id)
      AND folder.user_id = sqlc.arg(actor_user_id)
      AND folder.special_use = 'inbox')::bigint AS unread_mail;
