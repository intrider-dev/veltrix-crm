package app

import (
	"net/http"

	"github.com/veltrixcrm/veltrix-crm/apps/api/internal/api/apigen"
	"github.com/veltrixcrm/veltrix-crm/apps/api/internal/platform/database/dbgen"
	"github.com/veltrixcrm/veltrix-crm/apps/api/internal/platform/httpx"
	"github.com/veltrixcrm/veltrix-crm/apps/api/internal/tenancy"
)

// navigationCounts returns the counters shown next to the navigation items.
// Deal and lead counts stay null for members who cannot read those lists.
func (application *Application) navigationCounts(writer http.ResponseWriter, request *http.Request) {
	workspaceID, err := application.workspaceID(request)
	if writeError(application, writer, request, err) {
		return
	}
	principal, _ := httpx.Principal(request.Context())
	var result apigen.NavigationCounts
	err = application.tenancy.WithWorkspace(request.Context(), principal, workspaceID,
		httpx.RequestID(request.Context()), tenancy.PermissionRecordsRead,
		func(workspace *tenancy.WorkspaceTx) error {
			row, loadErr := workspace.Queries.GetNavigationCounts(request.Context(), dbgen.GetNavigationCountsParams{
				WorkspaceID:  workspaceID.PG(),
				ActorRole:    workspace.Membership.Role,
				ActorUserID:  workspace.Membership.UserID,
				MembershipID: workspace.Membership.ID,
			})
			if loadErr != nil {
				return loadErr
			}
			result = navigationCountsView(row,
				workspace.Allows(tenancy.PermissionDealsRead), workspace.Allows(tenancy.PermissionLeadsRead))
			return nil
		})
	if writeError(application, writer, request, err) {
		return
	}
	writer.Header().Set("Cache-Control", "private, no-store")
	httpx.WriteJSON(writer, http.StatusOK, result)
}

func navigationCountsView(row dbgen.GetNavigationCountsRow, canReadDeals, canReadLeads bool) apigen.NavigationCounts {
	result := apigen.NavigationCounts{
		ActiveProjects: int(row.ActiveProjects),
		MyOpenTasks:    int(row.MyOpenTasks),
		UnreadMail:     int(row.UnreadMail),
	}
	if canReadDeals {
		deals := int(row.OpenDeals)
		result.OpenDeals = &deals
	}
	if canReadLeads {
		leads := int(row.OpenLeads)
		result.OpenLeads = &leads
	}
	return result
}
