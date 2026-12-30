package export

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"testing"

	"github.com/Ramoniswack/mapleads/internal/lead"
)

var sample = []lead.Lead{{
	Name: `Café "Pokhara", Lakeside`, Category: "cafe", Phone: "061-1; 98000",
	Lat: 28.2096, Lon: 83.9586, OSM: "https://www.openstreetmap.org/node/1",
}}

func TestCSVRoundTrips(t *testing.T) {
	var buf bytes.Buffer
	if err := CSV(&buf, sample); err != nil {
		t.Fatal(err)
	}
	rows, err := csv.NewReader(&buf).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 2 || rows[0][0] != "name" || len(rows[1]) != len(header) {
		t.Fatalf("rows %q", rows)
	}
	if rows[1][0] != sample[0].Name || rows[1][2] != "061-1; 98000" || rows[1][10] != "28.209600" {
		t.Errorf("row %q", rows[1])
	}
}

func TestGeoJSONPutsLongitudeFirst(t *testing.T) {
	var buf bytes.Buffer
	if err := GeoJSON(&buf, sample); err != nil {
		t.Fatal(err)
	}
	var fc struct {
		Type     string
		Features []struct {
			Geometry struct {
				Type        string
				Coordinates []float64
			}
			Properties map[string]any
		}
	}
	if err := json.Unmarshal(buf.Bytes(), &fc); err != nil {
		t.Fatal(err)
	}
	g := fc.Features[0].Geometry
	if fc.Type != "FeatureCollection" || g.Type != "Point" || g.Coordinates[0] != 83.9586 || g.Coordinates[1] != 28.2096 {
		t.Errorf("geojson %+v", fc)
	}
	if fc.Features[0].Properties["name"] != sample[0].Name {
		t.Errorf("properties %v", fc.Features[0].Properties)
	}
}

func TestJSONEmptyIsArray(t *testing.T) {
	var buf bytes.Buffer
	if err := JSON(&buf, nil); err != nil {
		t.Fatal(err)
	}
	if got := bytes.TrimSpace(buf.Bytes()); string(got) != "[]" {
		t.Errorf("got %s", got)
	}
}

func TestWriterPicksFormat(t *testing.T) {
	for _, c := range []struct{ format, path string }{
		{"", ""}, {"", "leads.CSV"}, {"", "x.json"}, {"", "map.geojson"}, {"json", "leads.csv"},
	} {
		if _, err := Writer(c.format, c.path); err != nil {
			t.Errorf("Writer(%q, %q): %v", c.format, c.path, err)
		}
	}
	if _, err := Writer("", "leads.xlsx"); err == nil {
		t.Error("xlsx should be refused")
	}
}
