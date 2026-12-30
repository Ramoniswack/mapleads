package lead

import (
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/Ramoniswack/mapleads/internal/osm"
)

var cafeSel = []osm.Selector{{Key: "amenity", Values: []string{"cafe"}}}

func TestFromElementMergesContactTags(t *testing.T) {
	e := osm.Element{Type: "way", ID: 7, Center: &struct{ Lat, Lon float64 }{28.21, 83.96}, Tags: map[string]string{
		"name":             "Lakeside Brew",
		"amenity":          "cafe",
		"phone":            "+977 61-123456; +977 9800000000",
		"contact:mobile":   "+9779800000000",
		"contact:website":  "https://brew.example",
		"contact:facebook": "https://facebook.com/brew",
		"addr:street":      "Lakeside Road",
		"addr:housenumber": "12",
		"addr:suburb":      "Baidam",
		"addr:city":        "Pokhara",
	}}
	l := FromElement(e, cafeSel)
	want := Lead{
		Name: "Lakeside Brew", Category: "cafe",
		Phone:    "+977 61-123456; +977 9800000000",
		Website:  "https://brew.example",
		Facebook: "https://facebook.com/brew",
		Address:  "12 Lakeside Road, Baidam", City: "Pokhara",
		Lat: 28.21, Lon: 83.96, OSM: "https://www.openstreetmap.org/way/7",
	}
	if l != want {
		t.Errorf("got  %+v\nwant %+v", l, want)
	}
}

func TestFromElementsSkipsUnnamedAndSorts(t *testing.T) {
	els := []osm.Element{
		{Type: "node", ID: 1, Tags: map[string]string{"name": "zen cafe"}},
		{Type: "node", ID: 2, Tags: map[string]string{"amenity": "cafe"}},
		{Type: "node", ID: 3, Tags: map[string]string{"name": "Alpha"}},
	}
	got := FromElements(els, cafeSel, false)
	if len(got) != 2 || got[0].Name != "Alpha" || got[1].Name != "zen cafe" {
		t.Errorf("got %+v", got)
	}
	if n := len(FromElements(els, cafeSel, true)); n != 3 {
		t.Errorf("keepUnnamed kept %d", n)
	}
}

func TestDedupeMergesNearbySameName(t *testing.T) {
	leads := []Lead{
		{Name: "Himalayan Java", Lat: 27.7150, Lon: 85.3120, Phone: "01-1"},
		{Name: "himalayan  java", Lat: 27.7152, Lon: 85.3121, Website: "https://hj.example"}, // ~25 m away
		{Name: "Himalayan Java", Lat: 27.6800, Lon: 85.3200},                                 // another branch
		{Name: "", Lat: 27.7150, Lon: 85.3120},
		{Name: "", Lat: 27.7150, Lon: 85.3120},
	}
	got := Dedupe(leads)
	if len(got) != 4 {
		t.Fatalf("got %d leads: %+v", len(got), got)
	}
	if got[0].Phone != "01-1" || got[0].Website != "https://hj.example" {
		t.Errorf("merge lost details: %+v", got[0])
	}
}

func TestFilter(t *testing.T) {
	leads := []Lead{
		{Name: "a", Phone: "1"},
		{Name: "b", Website: "w"},
		{Name: "c", Email: "e", Website: "w"},
		{Name: "d", Instagram: "i"},
		{Name: "e"},
	}
	names := func(ls []Lead) (s []string) {
		for _, l := range ls {
			s = append(s, l.Name)
		}
		return s
	}
	cases := []struct {
		f    Filter
		want []string
	}{
		{Filter{}, []string{"a", "b", "c", "d", "e"}},
		{Filter{NoWebsite: true}, []string{"a", "d", "e"}},
		{Filter{HasWebsite: true}, []string{"b", "c"}},
		{Filter{HasPhone: true}, []string{"a"}},
		{Filter{HasEmail: true}, []string{"c"}},
		{Filter{HasContact: true}, []string{"a", "c", "d"}},
		{Filter{NoWebsite: true, HasContact: true}, []string{"a", "d"}},
	}
	for _, c := range cases {
		if got := names(c.f.Apply(leads)); !slices.Equal(got, c.want) {
			t.Errorf("%+v: got %v want %v", c.f, got, c.want)
		}
	}
}

func TestLookup(t *testing.T) {
	for in, want := range map[string]string{
		"cafe": "cafe", "Coffee": "cafe", "Travel Agency": "travel_agency",
		"trekking": "travel_agency", "salon": "hairdresser", "real-estate": "real_estate",
	} {
		name, sels, ok := Lookup(in)
		if !ok || name != want || len(sels) == 0 {
			t.Errorf("Lookup(%q) = %q %v %v", in, name, sels, ok)
		}
	}
	if _, _, ok := Lookup("spaceport"); ok {
		t.Error("spaceport should not resolve")
	}
	if s := Suggest("hotle"); !slices.Contains(s, "hotel") {
		t.Errorf("Suggest(hotle) = %v", s)
	}
}

func TestPresetsAreWellFormed(t *testing.T) {
	for name, sels := range Presets {
		for _, s := range sels {
			if s.Key == "" || (len(s.Values) == 0 && s.Pattern == "") {
				t.Errorf("%s has an empty selector", name)
			}
			if s.Pattern != "" {
				if _, err := regexp.Compile("(?i)" + s.Pattern); err != nil {
					t.Errorf("%s: bad pattern %q: %v", name, s.Pattern, err)
				}
				if strings.Contains(s.Pattern, `\b`) {
					t.Errorf("%s: Overpass regexes have no \\b, in %q", name, s.Pattern)
				}
			}
		}
		if Labels[name] == "" || Groups[name] == "" {
			t.Errorf("%s needs a label and a group", name)
		}
	}
	for alias, target := range aliases {
		if _, ok := Presets[target]; !ok {
			t.Errorf("alias %s points at missing preset %s", alias, target)
		}
	}
}

func TestNameMatchedLeadKeepsItsKind(t *testing.T) {
	sels := Presets["paragliding"]
	e := osm.Element{Type: "node", ID: 9, Tags: map[string]string{"name": "Blue Sky Paragliding", "shop": "travel_agency"}}
	if got := FromElement(e, sels).Category; got != "travel_agency" {
		t.Errorf("category = %q, want travel_agency (from the shop tag, not the name)", got)
	}
	e.Tags["sport"] = "free_flying"
	if got := FromElement(e, sels).Category; got != "free_flying" {
		t.Errorf("category = %q, want free_flying", got)
	}
}

func TestNicheLookups(t *testing.T) {
	for in, want := range map[string]string{
		"IELTS": "test_prep", "party palace": "event_venue", "Bike rental": "bike_rental",
		"study abroad": "consultancy", "paragliding": "paragliding", "momo": "fast_food",
	} {
		if name, _, ok := Lookup(in); !ok || name != want {
			t.Errorf("Lookup(%q) = %q %v, want %s", in, name, ok, want)
		}
	}
}
