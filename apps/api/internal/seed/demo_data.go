package seed

import (
	"fmt"
	"strings"
	"time"
)

// Readable sample data for the "demo" profile. The small and benchmark
// profiles keep numbered synthetic names so their volume stays predictable.
// Every address uses the reserved .example top-level domain.

type demoCompany struct {
	name, domain, industry string
}

var demoCompanies = [...]demoCompany{
	{"Northwind Terminal", "northwind-terminal.example", "Logistics"},
	{"Median Retail Group", "median-retail.example", "Retail"},
	{"Cedar Engineering", "cedar-engineering.example", "Manufacturing"},
	{"Ural Transit Service", "ural-transit.example", "Logistics"},
	{"Baltic Lines", "baltic-lines.example", "Logistics"},
	{"Service School", "service-school.example", "Education"},
	{"Harbor Analytics", "harbor-analytics.example", "Software"},
	{"Green Valley Foods", "green-valley.example", "Retail"},
}

type demoPerson struct {
	first, last, title string
}

var demoPeople = [...]demoPerson{
	{"Ilya", "Sokolov", "Commercial director"},
	{"Marina", "Zhukova", "Finance director"},
	{"Alexey", "Voronin", "Chief engineer"},
	{"Elena", "Tarasova", "Head of procurement"},
	{"Victor", "Lebedev", "General director"},
	{"Ksenia", "Morozova", "HR director"},
	{"Daniel", "Hart", "Head of operations"},
	{"Oleg", "Nikiforov", "IT director"},
	{"Anna", "Solovyova", "Sales manager"},
	{"Maxim", "Larin", "Account manager"},
	{"Sofia", "Klein", "Product owner"},
	{"Pavel", "Orlov", "Logistics manager"},
	{"Grace", "Miller", "Office manager"},
	{"Dmitry", "Orlov", "Procurement specialist"},
	{"Yulia", "Belova", "Marketing lead"},
	{"Tom", "Fischer", "Chief financial officer"},
	{"Irina", "Kuznetsova", "Legal counsel"},
	{"Roman", "Fedorov", "Warehouse lead"},
	{"Laura", "Bennett", "Customer success lead"},
	{"Sergey", "Novikov", "Project manager"},
	{"Nina", "Popova", "Training coordinator"},
	{"Artem", "Volkov", "Systems administrator"},
	{"Emma", "Walsh", "Partnerships manager"},
	{"Kirill", "Smirnov", "Deputy director"},
}

type demoDealSpec struct {
	name        string
	amountMinor int64
	// closeInDays is relative to the seeding day; negative values are overdue.
	closeInDays int
	// wonDaysAgo marks a won deal and when it was won; zero means not won.
	wonDaysAgo int
}

var demoDeals = [...]demoDealSpec{
	{"Warehouse racking, phase 2", 1_240_000, 12, 0},
	{"Expand to three sales teams", 760_000, 18, 0},
	{"1C and telephony integration", 1_350_000, 56, 0},
	{"Team training for 40 people", 1_900_000, 10, 34},
	{"Move from another CRM, 250 seats", 2_400_000, 19, 0},
	{"Project module rollout", 2_100_000, -3, 0},
	{"Annual subscription, Team plan", 960_000, 30, 64},
	{"Upgrade to the Business plan", 340_000, 22, 0},
	{"Service contract for 2027", 620_000, 23, 0},
	{"Licenses for 120 workplaces", 1_080_000, 45, 6},
	{"CRM pilot for the branch network", 480_000, 20, 0},
	{"Analytics add-on", 260_000, -6, 0},
}

var demoActivityTitles = map[string][]string{
	"task": {
		"Send the contract for approval",
		"Prepare the commercial offer",
		"Check delivery terms with logistics",
		"Update the specification",
		"Collect requirements for the integration",
		"Book a demo room",
	},
	"call": {
		"Call about the specification",
		"Call back about pricing",
		"Follow-up call after the demo",
		"Clarify payment terms",
	},
	"meeting": {
		"Demo for the sales team",
		"On-site meeting",
		"Contract review",
		"Kick-off for the training start",
		"Pipeline review for the week",
	},
	"note": {
		"Client sent the specification, 2 files",
		"Agreed on the scope of phase 2",
		"Budget confirmed for next quarter",
		"Decision maker is the finance director",
	},
}

// demoDay is the start of the seeding day in UTC; demo dates are built from it
// so a fresh install shows current deadlines and this week's calendar.
func demoDay(now time.Time) time.Time {
	now = now.UTC()
	return time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
}

func (g generator) isDemo() bool { return g.profile.Name == "demo" }

func demoCompanyAt(index int64) demoCompany {
	return demoCompanies[index%int64(len(demoCompanies))]
}

func demoPersonAt(index int64) demoPerson {
	return demoPeople[index%int64(len(demoPeople))]
}

func demoEmail(person demoPerson, company demoCompany) string {
	return strings.ToLower(person.first[:1]+"."+person.last) + "@" + company.domain
}

func demoPhone(index int64) string {
	return fmt.Sprintf("+1415555%04d", 1000+index*37%9000)
}

func demoDealAt(index int64) demoDealSpec {
	return demoDeals[index%int64(len(demoDeals))]
}

func demoActivityTitle(activityType string, index int64) string {
	titles := demoActivityTitles[activityType]
	// Types cycle every four activities, so step through titles per cycle.
	return titles[(index/4)%int64(len(titles))]
}
