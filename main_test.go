package main

import (
	"bytes"
	"context"
	"flag"
	"slices"
	"strings"
	"testing"
)

func TestParseInterleaved(t *testing.T) {
	fs := flag.NewFlagSet("t", flag.ContinueOnError)
	nw := fs.Bool("no-website", false, "")
	o := fs.String("o", "", "")
	pos, err := parseInterleaved(fs, []string{"cafe", "Pokhara,", "-no-website", "Nepal", "-o", "x.csv"})
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(pos, []string{"cafe", "Pokhara,", "Nepal"}) || !*nw || *o != "x.csv" {
		t.Errorf("pos=%q nw=%v o=%q", pos, *nw, *o)
	}
}

func TestParseNear(t *testing.T) {
	c, err := parseNear("27.7149, 85.3123", 800)
	if err != nil || c.Lat != 27.7149 || c.Lon != 85.3123 || c.Meters != 800 {
		t.Errorf("%+v %v", c, err)
	}
	for _, bad := range []string{"", "27.7", "a,b", "95,10"} {
		if _, err := parseNear(bad, 800); err == nil {
			t.Errorf("parseNear(%q) should fail", bad)
		}
	}
	if _, err := parseNear("1,1", 0); err == nil {
		t.Error("radius 0 should fail")
	}
}

func TestRunRejectsBadInputWithoutNetwork(t *testing.T) {
	cases := map[string][]string{
		"unknown category":   {"spaceport", "Pokhara"},
		"which place":        {"cafe"},
		"cancel each other":  {"cafe", "Pokhara", "-no-website", "-has-website"},
		"unknown format":     {"cafe", "Pokhara", "-o", "x.xlsx"},
		"wants lat,lon like": {"cafe", "-near", "nope"},
	}
	for want, args := range cases {
		var out, errb bytes.Buffer
		err := run(context.Background(), args, &out, &errb)
		if err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%v: err = %v, want %q", args, err, want)
		}
	}
}

func TestList(t *testing.T) {
	var out bytes.Buffer
	if err := run(context.Background(), []string{"-list"}, &out, &out); err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{
		"Stay & travel\n",
		"  travel_agency    shop=travel_agency  or  office=travel_agent|guide\n",
		"  paragliding      sport=free_flying|paragliding  or  shop=paragliding  or  name~paraglid\n",
	} {
		if !strings.Contains(out.String(), want) {
			t.Errorf("list output lacks %q", want)
		}
	}
}
