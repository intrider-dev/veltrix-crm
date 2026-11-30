package app

import (
	"testing"

	"github.com/veltrixcrm/veltrix-crm/apps/api/internal/platform/database/dbgen"
)

func TestNavigationCountsHidesListsTheMemberCannotRead(t *testing.T) {
	row := dbgen.GetNavigationCountsRow{OpenDeals: 44, OpenLeads: 32, ActiveProjects: 7, MyOpenTasks: 5, UnreadMail: 3}

	full := navigationCountsView(row, true, true)
	if full.OpenDeals == nil || *full.OpenDeals != 44 || full.OpenLeads == nil || *full.OpenLeads != 32 {
		t.Fatalf("expected deal and lead counts, got %+v", full)
	}
	if full.ActiveProjects != 7 || full.MyOpenTasks != 5 || full.UnreadMail != 3 {
		t.Fatalf("unexpected counts %+v", full)
	}

	limited := navigationCountsView(row, false, false)
	if limited.OpenDeals != nil || limited.OpenLeads != nil {
		t.Fatalf("deal and lead counts must be hidden without read access, got %+v", limited)
	}
}
