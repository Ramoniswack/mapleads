package osm

import (
	"encoding/json"
	"os"
	"testing"
)

// testdata/queries.json is shared with web/src/lib/osm.test.ts, so the CLI
// and the web app are held to the same Overpass queries.
func TestSharedQueries(t *testing.T) {
	b, err := os.ReadFile("../../testdata/queries.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Name      string
		Selectors []struct {
			Key     string
			Values  []string
			Pattern string
		}
		Scope struct {
			AreaID int64 `json:"areaId"`
			BBox   *struct{ South, West, North, East float64 }
			Around *struct {
				Lat, Lon float64
				Meters   int
			}
		}
		Timeout int
		Want    string
	}
	if err := json.Unmarshal(b, &cases); err != nil {
		t.Fatal(err)
	}
	for _, c := range cases {
		var sels []Selector
		for _, s := range c.Selectors {
			sels = append(sels, Selector{Key: s.Key, Values: s.Values, Pattern: s.Pattern})
		}
		scope := Scope{AreaID: c.Scope.AreaID}
		if b := c.Scope.BBox; b != nil {
			scope = Scope{BBox: &BBox{South: b.South, West: b.West, North: b.North, East: b.East}}
		}
		if a := c.Scope.Around; a != nil {
			scope = Scope{Around: &Circle{Lat: a.Lat, Lon: a.Lon, Meters: a.Meters}}
		}
		if got := BuildQuery(sels, scope, c.Timeout); got != c.Want {
			t.Errorf("%s:\n%s\nwant:\n%s", c.Name, got, c.Want)
		}
	}
}
