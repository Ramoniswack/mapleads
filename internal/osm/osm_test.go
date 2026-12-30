package osm

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestBuildQueryArea(t *testing.T) {
	sels := []Selector{
		{Key: "shop", Values: []string{"travel_agency"}},
		{Key: "office", Values: []string{"travel_agent", "guide"}},
	}
	got := BuildQuery(sels, Scope{AreaID: 3604583155}, 60)
	want := `[out:json][timeout:60];
area(3604583155)->.a;
(
  nwr["shop"="travel_agency"](area.a);
  nwr["office"~"^(travel_agent|guide)$"](area.a);
);
out center tags;
`
	if got != want {
		t.Fatalf("query:\n%s\nwant:\n%s", got, want)
	}
}

func TestBuildQueryAroundAndBBox(t *testing.T) {
	sel := []Selector{{Key: "craft"}}
	around := BuildQuery(sel, Scope{Around: &Circle{Lat: 27.7149, Lon: 85.3123, Meters: 500}}, 30)
	if !strings.Contains(around, `nwr["craft"](around:500,27.714900,85.312300);`) || strings.Contains(around, "area(") {
		t.Errorf("around query:\n%s", around)
	}
	bbox := BuildQuery(sel, Scope{BBox: &BBox{South: 1, West: 2, North: 3, East: 4}}, 30)
	if !strings.Contains(bbox, `(1.000000,2.000000,3.000000,4.000000);`) {
		t.Errorf("bbox query:\n%s", bbox)
	}
}

func TestTagFilterEscapes(t *testing.T) {
	got := tagFilter(Selector{Key: `na"me`, Values: []string{"a.b", "c"}})
	want := `["na\"me"~"^(a\\.b|c)$"]`
	if got != want {
		t.Errorf("got %s want %s", got, want)
	}
}

func TestParseSelector(t *testing.T) {
	for in, want := range map[string]string{
		"amenity=cafe":          "amenity=cafe",
		" shop = beauty|barber": "shop=beauty|barber",
		"craft":                 "craft",
		"shop=":                 "shop",
		"name~paraglid":         "name~paraglid",
		" name ~ home ?stay ":   "name~home ?stay",
	} {
		s, err := ParseSelector(in)
		if err != nil || s.String() != want {
			t.Errorf("ParseSelector(%q) = %v, %v; want %s", in, s, err, want)
		}
	}
	for _, bad := range []string{"=cafe", "~x", "name~", "name~(unclosed"} {
		if _, err := ParseSelector(bad); err == nil {
			t.Errorf("ParseSelector(%q) should fail", bad)
		}
	}
}

func TestAreaID(t *testing.T) {
	cases := map[string]int64{"relation": 3600000042, "way": 2400000042, "node": 0}
	for typ, want := range cases {
		if got := (Place{OSMType: typ, OSMID: 42}).AreaID(); got != want {
			t.Errorf("%s: %d want %d", typ, got, want)
		}
	}
	if s := ScopeFor(Place{OSMType: "node", BBox: BBox{1, 2, 3, 4}}); s.BBox == nil {
		t.Error("a node of unknown kind should fall back to its bounding box")
	}
	s := ScopeFor(Place{OSMType: "node", Kind: "city", Lat: 27.67, Lon: 85.32, BBox: BBox{27.5, 85.1, 27.8, 85.4}})
	if s.Around == nil || s.Around.Meters != 7000 || s.Around.Lat != 27.67 {
		t.Errorf("a city mapped as a point should be searched in a circle, got %+v", s)
	}
}

func testClient(url string) *Client {
	c := New()
	c.NominatimURL, c.OverpassURL = url, url+"/interpreter"
	c.Gap, c.Backoff, c.CacheDir = 0, time.Millisecond, ""
	return c
}

func TestGeocode(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("q") != "Pokhara" || r.Header.Get("User-Agent") == "" {
			t.Errorf("bad request %s ua=%q", r.URL, r.Header.Get("User-Agent"))
		}
		w.Write([]byte(`[{"display_name":"Pokhara, Kaski, Nepal","osm_type":"relation","osm_id":4583155,
			"lat":"28.2","lon":"83.98","boundingbox":["28.05","28.35","83.85","84.15"]}]`))
	}))
	defer srv.Close()
	p, err := testClient(srv.URL).Geocode(context.Background(), "Pokhara")
	if err != nil {
		t.Fatal(err)
	}
	if p.AreaID() != 3604583155 || p.BBox.North != 28.35 || p.BBox.West != 83.85 {
		t.Errorf("place %+v", p)
	}
}

func TestGeocodeNoMatch(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`[]`))
	}))
	defer srv.Close()
	_, err := testClient(srv.URL).Geocode(context.Background(), "Nowhereville")
	if err == nil || !strings.Contains(err.Error(), "Nowhereville") {
		t.Errorf("err = %v", err)
	}
}

func TestQueryRetriesAndCaches(t *testing.T) {
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if calls.Add(1) == 1 {
			http.Error(w, "rate limited", http.StatusTooManyRequests)
			return
		}
		r.ParseForm()
		if !strings.Contains(r.Form.Get("data"), "out center tags") {
			t.Errorf("query not sent: %q", r.Form.Get("data"))
		}
		w.Write([]byte(`{"elements":[
			{"type":"node","id":1,"lat":28.2,"lon":83.9,"tags":{"name":"A"}},
			{"type":"way","id":2,"center":{"lat":28.3,"lon":83.8},"tags":{"name":"B"}}]}`))
	}))
	defer srv.Close()
	c := testClient(srv.URL)
	c.CacheDir = t.TempDir()

	for range 2 {
		els, err := c.Query(context.Background(), "out center tags;")
		if err != nil {
			t.Fatal(err)
		}
		if len(els) != 2 {
			t.Fatalf("got %d elements", len(els))
		}
		if lat, lon := els[1].Point(); lat != 28.3 || lon != 83.8 {
			t.Errorf("way center = %v,%v", lat, lon)
		}
	}
	if n := calls.Load(); n != 2 {
		t.Errorf("server saw %d calls, want 2 (one 429, one answer, then cache)", n)
	}
}

func TestQueryRemarkIsAnError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"remark":"runtime error: Query timed out","elements":[{"type":"node","id":1}]}`))
	}))
	defer srv.Close()
	_, err := testClient(srv.URL).Query(context.Background(), "x")
	if err == nil || !strings.Contains(err.Error(), "timed out") {
		t.Errorf("err = %v", err)
	}
}

func TestQueryGivesUpOnBadRequest(t *testing.T) {
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		http.Error(w, "parse error", http.StatusBadRequest)
	}))
	defer srv.Close()
	if _, err := testClient(srv.URL).Query(context.Background(), "x"); err == nil {
		t.Fatal("want an error")
	}
	if calls.Load() != 1 {
		t.Errorf("a 400 should not be retried, saw %d calls", calls.Load())
	}
}
