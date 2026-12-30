package osm

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"strconv"
)

// Place is a geocoded search result.
type Place struct {
	Name    string
	OSMType string // node, way or relation
	OSMID   int64
	Kind    string // city, town, suburb … for places mapped as a point
	Lat     float64
	Lon     float64
	BBox    BBox
}

type BBox struct{ South, West, North, East float64 }

// pointRadius is how far around a place mapped as a single point to search.
// Nominatim gives such places a generous made-up box (±0.16° for a city,
// which turns "Lalitpur" into half of Kathmandu too); a circle sized to the
// kind of place is closer to what people mean. Shared with the web app.
var pointRadius = map[string]int{
	"city": 7000, "town": 3500,
	"village": 1500, "suburb": 1500, "quarter": 1500, "borough": 1500,
	"neighbourhood": 700, "hamlet": 700, "locality": 700, "isolated_dwelling": 700,
}

// AreaID is the Overpass area for the place, or 0 when the place is not an
// area (a single node, for example). Overpass derives areas from relations
// and closed ways with these fixed offsets.
func (p Place) AreaID() int64 {
	switch p.OSMType {
	case "relation":
		return 3600000000 + p.OSMID
	case "way":
		return 2400000000 + p.OSMID
	}
	return 0
}

type nominatimResult struct {
	DisplayName string   `json:"display_name"`
	OSMType     string   `json:"osm_type"`
	OSMID       int64    `json:"osm_id"`
	Type        string   `json:"type"`
	Lat         string   `json:"lat"`
	Lon         string   `json:"lon"`
	BoundingBox []string `json:"boundingbox"` // south, north, west, east
}

// Geocode returns the best match for a free-text place such as
// "Pokhara, Nepal" or "Thamel, Kathmandu".
func (c *Client) Geocode(ctx context.Context, query string) (Place, error) {
	q := url.Values{
		"q":               {query},
		"format":          {"jsonv2"},
		"limit":           {"1"},
		"accept-language": {"en"},
	}
	body, err := c.get(ctx, c.NominatimURL+"/search?"+q.Encode())
	if err != nil {
		return Place{}, fmt.Errorf("geocode %q: %w", query, err)
	}
	var results []nominatimResult
	if err := json.Unmarshal(body, &results); err != nil {
		return Place{}, fmt.Errorf("geocode %q: %w", query, err)
	}
	if len(results) == 0 {
		return Place{}, fmt.Errorf("no place called %q on OpenStreetMap", query)
	}
	return results[0].place()
}

func (r nominatimResult) place() (Place, error) {
	p := Place{Name: r.DisplayName, OSMType: r.OSMType, OSMID: r.OSMID, Kind: r.Type}
	nums := append([]string{r.Lat, r.Lon}, r.BoundingBox...)
	if len(nums) != 6 {
		return Place{}, fmt.Errorf("unexpected bounding box for %q", r.DisplayName)
	}
	f := make([]float64, 6)
	for i, s := range nums {
		v, err := strconv.ParseFloat(s, 64)
		if err != nil {
			return Place{}, fmt.Errorf("bad coordinate %q for %q", s, r.DisplayName)
		}
		f[i] = v
	}
	p.Lat, p.Lon = f[0], f[1]
	p.BBox = BBox{South: f[2], North: f[3], West: f[4], East: f[5]}
	return p, nil
}
