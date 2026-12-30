// Package lead turns raw OpenStreetMap elements into contactable businesses.
package lead

import (
	"fmt"
	"sort"
	"strings"

	"github.com/Ramoniswack/mapleads/internal/osm"
)

type Lead struct {
	Name         string  `json:"name"`
	Category     string  `json:"category"`
	Phone        string  `json:"phone,omitempty"`
	Email        string  `json:"email,omitempty"`
	Website      string  `json:"website,omitempty"`
	Facebook     string  `json:"facebook,omitempty"`
	Instagram    string  `json:"instagram,omitempty"`
	Address      string  `json:"address,omitempty"`
	City         string  `json:"city,omitempty"`
	OpeningHours string  `json:"opening_hours,omitempty"`
	Lat          float64 `json:"lat"`
	Lon          float64 `json:"lon"`
	OSM          string  `json:"osm"`
}

// FromElement reads the contact details mappers use most. OSM has a few
// spellings for each (phone, contact:phone, mobile …); all are merged.
func FromElement(e osm.Element, sels []osm.Selector) Lead {
	t := e.Tags
	lat, lon := e.Point()
	return Lead{
		Name:         first(t, "name", "name:en", "brand"),
		Category:     category(t, sels),
		Phone:        joinAll(t, "phone", "contact:phone", "mobile", "contact:mobile"),
		Email:        joinAll(t, "email", "contact:email"),
		Website:      first(t, "website", "contact:website", "url"),
		Facebook:     first(t, "contact:facebook", "facebook"),
		Instagram:    first(t, "contact:instagram", "instagram"),
		Address:      address(t),
		City:         first(t, "addr:city", "addr:town", "addr:village"),
		OpeningHours: t["opening_hours"],
		Lat:          lat,
		Lon:          lon,
		OSM:          fmt.Sprintf("https://www.openstreetmap.org/%s/%d", e.Type, e.ID),
	}
}

// mainKeys say what kind of place something is, most specific first.
var mainKeys = []string{"shop", "office", "amenity", "tourism", "craft", "healthcare", "leisure", "sport"}

func category(t map[string]string, sels []osm.Selector) string {
	for _, s := range sels {
		// A pattern selector (name~paraglid) says nothing about the kind.
		if v, ok := t[s.Key]; ok && s.Pattern == "" {
			return v
		}
	}
	return first(t, mainKeys...)
}

func first(t map[string]string, keys ...string) string {
	for _, k := range keys {
		if v := strings.TrimSpace(t[k]); v != "" {
			return v
		}
	}
	return ""
}

// joinAll collects every value of the keys, splitting OSM's ";" lists (and
// the "," some mappers use instead) and dropping repeats, so a shop tagged
// phone=… and mobile=… keeps both numbers.
func joinAll(t map[string]string, keys ...string) string {
	var out []string
	seen := map[string]bool{}
	for _, k := range keys {
		for _, v := range strings.FieldsFunc(t[k], func(r rune) bool { return r == ';' || r == ',' }) {
			v = strings.TrimSpace(v)
			norm := strings.Map(func(r rune) rune {
				if r == ' ' || r == '-' {
					return -1
				}
				return r
			}, v)
			if v != "" && !seen[norm] {
				seen[norm] = true
				out = append(out, v)
			}
		}
	}
	return strings.Join(out, "; ")
}

func address(t map[string]string) string {
	if full := t["addr:full"]; full != "" {
		return full
	}
	street := strings.TrimSpace(t["addr:housenumber"] + " " + t["addr:street"])
	var parts []string
	for _, p := range []string{street, t["addr:place"], t["addr:suburb"], t["addr:neighbourhood"]} {
		if p = strings.TrimSpace(p); p != "" {
			parts = append(parts, p)
		}
	}
	return strings.Join(parts, ", ")
}

// FromElements converts and sorts by name. Unnamed elements are skipped
// unless keepUnnamed is set: a lead you cannot name is rarely a lead.
func FromElements(els []osm.Element, sels []osm.Selector, keepUnnamed bool) []Lead {
	out := make([]Lead, 0, len(els))
	for _, e := range els {
		l := FromElement(e, sels)
		if l.Name == "" && !keepUnnamed {
			continue
		}
		out = append(out, l)
	}
	sort.SliceStable(out, func(i, j int) bool {
		return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name)
	})
	return out
}
