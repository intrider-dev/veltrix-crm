package seed

import (
	"strings"
	"testing"
	"time"
)

func TestDemoProfileUsesReadableCurrentData(t *testing.T) {
	fixed := time.Date(2026, time.November, 30, 15, 4, 0, 0, time.FixedZone("UTC+5", 5*3600))
	previous := now
	now = func() time.Time { return fixed }
	t.Cleanup(func() { now = previous })

	profile, err := ParseProfile("demo")
	if err != nil {
		t.Fatal(err)
	}
	g := newGenerator(profile, stableID("global", "user", 0))
	today := time.Date(2026, time.November, 30, 0, 0, 0, 0, time.UTC)
	if !g.today.Equal(today) {
		t.Fatalf("today = %v, want %v", g.today, today)
	}

	for index := int64(0); index < profile.Contacts; index++ {
		row := g.contactRow(index)
		email, _ := row[5].(string)
		if strings.Contains(email, "synthetic") || !strings.HasSuffix(email, ".example") {
			t.Fatalf("contact %d email %q is not a readable reserved address", index, email)
		}
	}
	for index := int64(0); index < profile.Deals; index++ {
		name, _, closeDate := g.dealDetails(index)
		if strings.HasPrefix(name, "Synthetic") {
			t.Fatalf("deal %d still uses a synthetic name", index)
		}
		if closeDate.Before(today.AddDate(0, 0, -30)) || closeDate.After(today.AddDate(0, 3, 0)) {
			t.Fatalf("deal %d closes on %v, outside the window around today", index, closeDate)
		}
	}
	_, _, due := g.activityDetails("meeting", 4, g.timestamp("activity", 4))
	if due.Before(today.AddDate(0, 0, -3)) || due.After(today.AddDate(0, 0, 11)) {
		t.Fatalf("meeting due %v is outside the demo week window", due)
	}
}

func TestLoadProfilesKeepSyntheticNames(t *testing.T) {
	profile, err := ParseProfile("small")
	if err != nil {
		t.Fatal(err)
	}
	g := newGenerator(profile, stableID("global", "user", 0))
	if name, _, _ := g.dealDetails(0); !strings.HasPrefix(name, "Synthetic opportunity") {
		t.Fatalf("small profile deal name = %q", name)
	}
}
