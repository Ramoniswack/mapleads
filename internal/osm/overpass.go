package osm

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"regexp"
	"strings"
)

// Selector matches elements whose tag Key has one of Values, or, when
// Pattern is set, whose Key contains Pattern (a case-insensitive regular
// expression). No values and no pattern means any value.
//
// Patterns exist because tagging is uneven: in Pokhara most paragliding
// companies are tagged shop=travel_agency and only say "Paragliding" in their
// name, so name~paraglid finds three times as many as sport=free_flying.
type Selector struct {
	Key     string
	Values  []string
	Pattern string
}

func (s Selector) String() string {
	switch {
	case s.Pattern != "":
		return s.Key + "~" + s.Pattern
	case len(s.Values) == 0:
		return s.Key
	}
	return s.Key + "=" + strings.Join(s.Values, "|")
}

// ParseSelector reads "amenity=cafe", "shop=hairdresser|beauty", "craft" or
// "name~paraglid".
func ParseSelector(s string) (Selector, error) {
	s = strings.TrimSpace(s)
	if i := strings.IndexAny(s, "=~"); i >= 0 && s[i] == '~' {
		key, pat := strings.TrimSpace(s[:i]), strings.TrimSpace(s[i+1:])
		if key == "" || pat == "" {
			return Selector{}, fmt.Errorf("want key~pattern, got %q", s)
		}
		if _, err := regexp.Compile("(?i)" + pat); err != nil {
			return Selector{}, fmt.Errorf("bad pattern in %q: %v", s, err)
		}
		return Selector{Key: key, Pattern: pat}, nil
	}
	key, vals, _ := strings.Cut(s, "=")
	key = strings.TrimSpace(key)
	if key == "" {
		return Selector{}, fmt.Errorf("empty tag in %q", s)
	}
	sel := Selector{Key: key}
	if vals != "" {
		for _, v := range strings.Split(vals, "|") {
			if v = strings.TrimSpace(v); v != "" {
				sel.Values = append(sel.Values, v)
			}
		}
	}
	return sel, nil
}

// Scope is where to search: an Overpass area, a bounding box, or a circle.
type Scope struct {
	AreaID int64
	BBox   *BBox
	Around *Circle
}

type Circle struct {
	Lat, Lon float64
	Meters   int
}

// ScopeFor prefers the administrative area of a place, then a circle around
// a town or suburb mapped as a point, then the bounding box.
func ScopeFor(p Place) Scope {
	if id := p.AreaID(); id != 0 {
		return Scope{AreaID: id}
	}
	if r := pointRadius[p.Kind]; r > 0 {
		return Scope{Around: &Circle{Lat: p.Lat, Lon: p.Lon, Meters: r}}
	}
	b := p.BBox
	return Scope{BBox: &b}
}

func (s Scope) filter() string {
	switch {
	case s.Around != nil:
		return fmt.Sprintf("(around:%d,%s,%s)", s.Around.Meters, coord(s.Around.Lat), coord(s.Around.Lon))
	case s.BBox != nil:
		b := s.BBox
		return fmt.Sprintf("(%s,%s,%s,%s)", coord(b.South), coord(b.West), coord(b.North), coord(b.East))
	default:
		return "(area.a)"
	}
}

func coord(f float64) string { return fmt.Sprintf("%.6f", f) }

// BuildQuery writes the Overpass QL for every element matching any selector.
// Ways and relations come back with a center point so that every result has
// a coordinate.
func BuildQuery(sels []Selector, scope Scope, timeout int) string {
	var b strings.Builder
	fmt.Fprintf(&b, "[out:json][timeout:%d];\n", timeout)
	if scope.Around == nil && scope.BBox == nil {
		fmt.Fprintf(&b, "area(%d)->.a;\n", scope.AreaID)
	}
	b.WriteString("(\n")
	f := scope.filter()
	for _, s := range sels {
		fmt.Fprintf(&b, "  nwr%s%s;\n", tagFilter(s), f)
	}
	b.WriteString(");\nout center tags;\n")
	return b.String()
}

func tagFilter(s Selector) string {
	if s.Pattern != "" {
		return fmt.Sprintf("[%s~%s,i]", quote(s.Key), quote(s.Pattern))
	}
	switch len(s.Values) {
	case 0:
		return fmt.Sprintf("[%s]", quote(s.Key))
	case 1:
		return fmt.Sprintf("[%s=%s]", quote(s.Key), quote(s.Values[0]))
	}
	alts := make([]string, len(s.Values))
	for i, v := range s.Values {
		alts[i] = regexp.QuoteMeta(v)
	}
	return fmt.Sprintf("[%s~%s]", quote(s.Key), quote("^("+strings.Join(alts, "|")+")$"))
}

func quote(s string) string {
	s = strings.ReplaceAll(s, `\`, `\\`)
	return `"` + strings.ReplaceAll(s, `"`, `\"`) + `"`
}

// Element is one node, way or relation from an Overpass answer.
type Element struct {
	Type   string                      `json:"type"`
	ID     int64                       `json:"id"`
	Lat    float64                     `json:"lat"`
	Lon    float64                     `json:"lon"`
	Center *struct{ Lat, Lon float64 } `json:"center"`
	Tags   map[string]string           `json:"tags"`
}

// Point is the element's coordinate, using the center for ways and relations.
func (e Element) Point() (lat, lon float64) {
	if e.Center != nil {
		return e.Center.Lat, e.Center.Lon
	}
	return e.Lat, e.Lon
}

type overpassAnswer struct {
	Remark   string    `json:"remark"`
	Elements []Element `json:"elements"`
}

// Query runs Overpass QL and returns the elements.
func (c *Client) Query(ctx context.Context, ql string) ([]Element, error) {
	body, err := c.postForm(ctx, c.OverpassURL, url.Values{"data": {ql}})
	if err != nil {
		return nil, fmt.Errorf("overpass: %w", err)
	}
	var ans overpassAnswer
	if err := json.Unmarshal(body, &ans); err != nil {
		return nil, fmt.Errorf("overpass: %w", err)
	}
	// Overpass reports timeouts and memory limits as a 200 with a remark,
	// and whatever it found before giving up. Partial results are worse than
	// an error for a lead list.
	if strings.Contains(ans.Remark, "error") {
		return nil, fmt.Errorf("overpass: %s", ans.Remark)
	}
	return ans.Elements, nil
}
