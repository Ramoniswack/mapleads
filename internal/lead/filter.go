package lead

import (
	"math"
	"strings"
)

// Filter keeps leads that pass every set condition.
type Filter struct {
	NoWebsite  bool // nothing to link to: the classic web-design prospect
	HasWebsite bool
	HasPhone   bool
	HasEmail   bool
	HasContact bool // phone, email or a social page
}

func (f Filter) Keep(l Lead) bool {
	switch {
	case f.NoWebsite && l.Website != "":
		return false
	case f.HasWebsite && l.Website == "":
		return false
	case f.HasPhone && l.Phone == "":
		return false
	case f.HasEmail && l.Email == "":
		return false
	case f.HasContact && l.Phone == "" && l.Email == "" && l.Facebook == "" && l.Instagram == "":
		return false
	}
	return true
}

func (f Filter) Apply(leads []Lead) []Lead {
	out := leads[:0:0]
	for _, l := range leads {
		if f.Keep(l) {
			out = append(out, l)
		}
	}
	return out
}

// sameSpot is how close two entries with the same name must be to count as
// one business. A shop is often mapped twice in OSM: as a point and as the
// outline of its building.
const sameSpot = 60.0 // meters

// Dedupe merges entries with the same name that sit within sameSpot of each
// other, keeping every contact detail either one had. Order is preserved.
func Dedupe(leads []Lead) []Lead {
	var out []Lead
	byName := map[string][]int{}
	for _, l := range leads {
		key := strings.ToLower(strings.Join(strings.Fields(l.Name), " "))
		merged := false
		if key != "" {
			for _, i := range byName[key] {
				if meters(out[i].Lat, out[i].Lon, l.Lat, l.Lon) <= sameSpot {
					out[i] = merge(out[i], l)
					merged = true
					break
				}
			}
		}
		if !merged {
			byName[key] = append(byName[key], len(out))
			out = append(out, l)
		}
	}
	return out
}

func merge(a, b Lead) Lead {
	fill := func(dst *string, src string) {
		if *dst == "" {
			*dst = src
		}
	}
	fill(&a.Category, b.Category)
	fill(&a.Phone, b.Phone)
	fill(&a.Email, b.Email)
	fill(&a.Website, b.Website)
	fill(&a.Facebook, b.Facebook)
	fill(&a.Instagram, b.Instagram)
	fill(&a.Address, b.Address)
	fill(&a.City, b.City)
	fill(&a.OpeningHours, b.OpeningHours)
	return a
}

// meters is the haversine distance between two points.
func meters(lat1, lon1, lat2, lon2 float64) float64 {
	const r = 6371000.0
	rad := math.Pi / 180
	dLat := (lat2 - lat1) * rad
	dLon := (lon2 - lon1) * rad
	h := math.Sin(dLat/2)*math.Sin(dLat/2) +
		math.Cos(lat1*rad)*math.Cos(lat2*rad)*math.Sin(dLon/2)*math.Sin(dLon/2)
	return 2 * r * math.Asin(math.Sqrt(h))
}
