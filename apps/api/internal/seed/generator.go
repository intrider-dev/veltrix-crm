package seed

import (
	"crypto/sha256"
	"fmt"
	"time"

	"github.com/veltrixcrm/veltrix-crm/apps/api/internal/platform/ids"
)

var syntheticEpoch = time.Date(2025, time.January, 1, 9, 0, 0, 0, time.UTC)

// now is replaced in tests; only the demo profile reads it.
var now = time.Now

type generator struct {
	profile     Profile
	workspaceID ids.UUID
	ownerID     ids.UUID
	pipelineID  ids.UUID
	stageIDs    [6]ids.UUID
	base        time.Time
	today       time.Time
}

func newGenerator(profile Profile, ownerID ids.UUID) generator {
	base := syntheticEpoch.Add(time.Duration(profileOrdinal(profile.Name)) * 24 * time.Hour)
	result := generator{
		profile:     profile,
		workspaceID: stableID(profile.Name, "workspace", 0),
		ownerID:     ownerID,
		pipelineID:  stableID(profile.Name, "pipeline", 0),
		base:        base,
	}
	for index := range result.stageIDs {
		result.stageIDs[index] = stableID(profile.Name, "stage", int64(index))
	}
	if result.isDemo() {
		result.today = demoDay(now())
		result.base = result.today.AddDate(0, 0, -30)
	}
	return result
}

func profileOrdinal(name string) int {
	switch name {
	case "demo":
		return 0
	case "small":
		return 1
	case "benchmark":
		return 2
	default:
		return 9
	}
}

func stableID(scope, kind string, index int64) ids.UUID {
	seed := fmt.Sprintf("%s:%s:%s:%d", generatorContract, scope, kind, index)
	digest := sha256.Sum256([]byte(seed))
	base := syntheticEpoch.Add(time.Duration(profileOrdinal(scope))*24*time.Hour + time.Duration(kindOrdinal(kind))*time.Hour)
	milliseconds := uint64(base.UnixMilli()) + uint64(index)

	var id ids.UUID
	id[0] = byte(milliseconds >> 40)
	id[1] = byte(milliseconds >> 32)
	id[2] = byte(milliseconds >> 24)
	id[3] = byte(milliseconds >> 16)
	id[4] = byte(milliseconds >> 8)
	id[5] = byte(milliseconds)
	copy(id[6:], digest[:10])
	id[6] = (id[6] & 0x0f) | 0x70
	id[8] = (id[8] & 0x3f) | 0x80
	return id
}

func kindOrdinal(kind string) int {
	switch kind {
	case "user":
		return 0
	case "workspace":
		return 1
	case "membership":
		return 2
	case "team":
		return 3
	case "pipeline":
		return 4
	case "stage":
		return 5
	case "company":
		return 6
	case "contact":
		return 7
	case "deal":
		return 8
	case "activity":
		return 9
	case "history":
		return 10
	case "audit":
		return 11
	default:
		return 12
	}
}

func (g generator) companyID(index int64) ids.UUID {
	return stableID(g.profile.Name, "company", index)
}

func (g generator) contactID(index int64) ids.UUID {
	return stableID(g.profile.Name, "contact", index)
}

func (g generator) dealID(index int64) ids.UUID {
	return stableID(g.profile.Name, "deal", index)
}

func (g generator) activityID(index int64) ids.UUID {
	return stableID(g.profile.Name, "activity", index)
}

func (g generator) timestamp(kind string, index int64) time.Time {
	return g.base.Add(time.Duration(kindOrdinal(kind))*time.Hour + time.Duration(index)*time.Millisecond)
}

func (g generator) companyRow(index int64) []any {
	name, domain, industry := g.companyName(index)
	createdAt := g.timestamp("company", index)
	return []any{
		g.workspaceID.PG(),
		g.companyID(index).PG(),
		name,
		domain,
		domain,
		industry,
		"active",
		g.ownerID.PG(),
		`{"synthetic":true}`,
		`{"seed_profile":"` + g.profile.Name + `"}`,
		createdAt,
		createdAt,
	}
}

func (g generator) contactRow(index int64) []any {
	firstName, lastName, jobTitle, email, phone := g.contactDetails(index)
	displayName := firstName + " " + lastName
	createdAt := g.timestamp("contact", index)
	lastContactedAt := createdAt.Add(48 * time.Hour)
	nextActivityAt := createdAt.Add(7 * 24 * time.Hour)
	return []any{
		g.workspaceID.PG(),
		g.contactID(index).PG(),
		firstName,
		lastName,
		displayName,
		email,
		email,
		phone,
		phone,
		jobTitle,
		g.companyID(index % g.profile.Companies).PG(),
		g.ownerID.PG(),
		"synthetic_seed",
		"active",
		`{"country":"ZZ"}`,
		`{"synthetic":true}`,
		lastContactedAt,
		nextActivityAt,
		createdAt,
		createdAt,
	}
}

func (g generator) dealStatusAndStage(index int64) (string, ids.UUID, any) {
	if g.isDemo() {
		switch {
		case demoDealAt(index).wonDaysAgo > 0:
			return "won", g.stageIDs[4], nil
		case index == 11:
			return "lost", g.stageIDs[5], "Budget moved to next year"
		default:
			return "open", g.stageIDs[index%4], nil
		}
	}
	if index%10 == 0 {
		return "won", g.stageIDs[4], nil
	}
	if index%13 == 0 {
		return "lost", g.stageIDs[5], "Synthetic budget timing"
	}
	return "open", g.stageIDs[index%4], nil
}

func (g generator) dealRow(index int64) []any {
	status, stageID, lostReason := g.dealStatusAndStage(index)
	createdAt := g.timestamp("deal", index)
	updatedAt := createdAt
	name, amountMinor, closeDate := g.dealDetails(index)
	forecastCategory := "pipeline"
	var wonAt any
	var lostAt any
	if status == "won" {
		forecastCategory = "closed"
		won := createdAt.Add(14 * 24 * time.Hour)
		if g.isDemo() {
			// Spread demo wins over recent months so reports have history.
			won = g.today.AddDate(0, 0, -demoDealAt(index).wonDaysAgo).Add(14 * time.Hour)
			createdAt = won.AddDate(0, 0, -30)
			updatedAt = won
			closeDate = g.today.AddDate(0, 0, -demoDealAt(index).wonDaysAgo)
		}
		wonAt = won
	} else if status == "lost" {
		forecastCategory = "closed"
		lostAt = createdAt.Add(14 * 24 * time.Hour)
	}
	return []any{
		g.workspaceID.PG(),
		g.dealID(index).PG(),
		g.pipelineID.PG(),
		stageID.PG(),
		name,
		g.contactID(index % g.profile.Contacts).PG(),
		g.companyID(index % g.profile.Companies).PG(),
		g.ownerID.PG(),
		amountMinor,
		"USD",
		closeDate,
		int(index % 2_000),
		status,
		lostReason,
		forecastCategory,
		wonAt,
		lostAt,
		`{"synthetic":true}`,
		createdAt,
		updatedAt,
	}
}

func (g generator) activityRow(index int64) []any {
	types := [...]string{"task", "call", "meeting", "note"}
	activityType := types[index%int64(len(types))]
	createdAt := g.timestamp("activity", index)
	status := "open"
	var completedAt any
	if activityType == "note" || index%5 == 0 {
		status = "completed"
		completedAt = createdAt.Add(time.Hour)
	}
	priorities := [...]string{"normal", "high", "low"}
	relatedType, relatedID := g.activityRelation(index)
	title, body, dueAt := g.activityDetails(activityType, index, createdAt)
	return []any{
		g.workspaceID.PG(),
		g.activityID(index).PG(),
		activityType,
		title,
		body,
		relatedType,
		relatedID.PG(),
		g.ownerID.PG(),
		status,
		priorities[index%int64(len(priorities))],
		dueAt,
		createdAt,
		g.ownerID.PG(),
		completedAt,
		createdAt,
		createdAt,
	}
}

func (g generator) activityRelation(index int64) (string, ids.UUID) {
	switch index % 3 {
	case 0:
		return "contact", g.contactID(index % g.profile.Contacts)
	case 1:
		return "company", g.companyID(index % g.profile.Companies)
	default:
		return "deal", g.dealID(index % g.profile.Deals)
	}
}

func (g generator) companySearchRow(index int64) []any {
	name, domain, _ := g.companyName(index)
	return []any{g.workspaceID.PG(), "company", g.companyID(index).PG(), name, domain, name + " " + domain, float32(1), g.timestamp("company", index)}
}

func (g generator) contactSearchRow(index int64) []any {
	firstName, lastName, _, email, _ := g.contactDetails(index)
	name := firstName + " " + lastName
	return []any{g.workspaceID.PG(), "contact", g.contactID(index).PG(), name, email, name + " " + email, float32(1), g.timestamp("contact", index)}
}

func (g generator) dealSearchRow(index int64) []any {
	name, _, _ := g.dealDetails(index)
	return []any{g.workspaceID.PG(), "deal", g.dealID(index).PG(), name, "USD", name, float32(1), g.timestamp("deal", index)}
}

func (g generator) noteSearchRow(noteIndex int64) []any {
	activityIndex := noteIndex*4 + 3
	title, body, _ := g.activityDetails("note", activityIndex, g.timestamp("activity", activityIndex))
	return []any{g.workspaceID.PG(), "note", g.activityID(activityIndex).PG(), title, nil, title + " " + body, float32(0.8), g.timestamp("activity", activityIndex)}
}

func (g generator) companyName(index int64) (name, domain, industry string) {
	if g.isDemo() {
		company := demoCompanyAt(index)
		return company.name, company.domain, company.industry
	}
	industries := [...]string{"Software", "Manufacturing", "Services", "Retail", "Research"}
	domain = fmt.Sprintf("company-%06d.example.invalid", index+1)
	return fmt.Sprintf("Synthetic Company %06d", index+1), domain, industries[index%int64(len(industries))]
}

func (g generator) contactDetails(index int64) (firstName, lastName, jobTitle, email, phone string) {
	if g.isDemo() {
		person := demoPersonAt(index)
		company := demoCompanyAt(index % g.profile.Companies)
		return person.first, person.last, person.title, demoEmail(person, company), demoPhone(index)
	}
	jobTitles := [...]string{"Account lead", "Operations manager", "Founder", "Sales manager", "Research lead"}
	number := index + 1
	return "Synthetic", fmt.Sprintf("Contact %06d", number), jobTitles[index%int64(len(jobTitles))],
		fmt.Sprintf("contact-%06d@example.invalid", number), fmt.Sprintf("+1555%07d", number)
}

func (g generator) dealDetails(index int64) (name string, amountMinor int64, closeDate time.Time) {
	if g.isDemo() {
		deal := demoDealAt(index)
		return deal.name, deal.amountMinor, g.today.AddDate(0, 0, deal.closeInDays)
	}
	return fmt.Sprintf("Synthetic opportunity %06d", index+1), int64(50_000 + (index%2_000)*2_500),
		g.base.AddDate(0, int(index%6)+1, int(index%23))
}

func (g generator) activityDetails(activityType string, index int64, createdAt time.Time) (title, body string, dueAt time.Time) {
	if g.isDemo() {
		// Due dates run from three days ago to ten days ahead, in working hours.
		day := g.today.AddDate(0, 0, int((index*5)%14)-3)
		return demoActivityTitle(activityType, index), "",
			day.Add(time.Duration(9+(index*3)%9) * time.Hour)
	}
	return fmt.Sprintf("Synthetic %s %06d", activityType, index+1),
		fmt.Sprintf("Generated %s content for deterministic testing.", activityType),
		createdAt.Add(72 * time.Hour)
}
