// Command mapleads lists businesses in a place from OpenStreetMap, with
// their phone numbers, websites and addresses, as a CSV you can work from.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/signal"
	"strconv"
	"strings"

	"github.com/Ramoniswack/mapleads/internal/export"
	"github.com/Ramoniswack/mapleads/internal/lead"
	"github.com/Ramoniswack/mapleads/internal/osm"
)

const usage = `mapleads — business leads from OpenStreetMap

Usage:
  mapleads [flags] <category> <place>
  mapleads -list

Examples:
  mapleads cafe "Pokhara, Nepal"
  mapleads cafe "Pokhara, Nepal" -no-website -has-phone -o leads.csv
  mapleads dentist -near 27.7149,85.3123 -radius 1500
  mapleads -tag shop=bicycle "Lalitpur, Nepal" -o bikes.geojson
  mapleads -tag "name~momo" "Kathmandu, Nepal"

Flags:
`

type tagList []string

func (t *tagList) String() string     { return strings.Join(*t, ",") }
func (t *tagList) Set(v string) error { *t = append(*t, v); return nil }

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	if err := run(ctx, os.Args[1:], os.Stdout, os.Stderr); err != nil {
		if !errors.Is(err, flag.ErrHelp) {
			fmt.Fprintln(os.Stderr, "mapleads:", err)
		}
		os.Exit(2)
	}
}

func run(ctx context.Context, args []string, stdout, stderr io.Writer) error {
	fs := flag.NewFlagSet("mapleads", flag.ContinueOnError)
	fs.SetOutput(stderr)
	fs.Usage = func() {
		fmt.Fprint(stderr, usage)
		fs.PrintDefaults()
	}
	var tags tagList
	fs.Var(&tags, "tag", "OSM tag to search instead of a category: shop=bicycle, craft, or name~momo for a case-insensitive pattern (repeatable)")
	out := fs.String("o", "", "write to this file instead of stdout (format follows the extension)")
	format := fs.String("format", "", "csv, json or geojson (default csv)")
	list := fs.Bool("list", false, "list the built-in categories")
	unnamed := fs.Bool("unnamed", false, "keep places that have no name")
	timeout := fs.Int("timeout", 90, "Overpass query timeout in seconds")
	near := fs.String("near", "", "search around lat,lon instead of a place name")
	radius := fs.Int("radius", 2000, "meters around -near")
	noCache := fs.Bool("no-cache", false, "ask the servers again instead of reusing answers from the last 24 hours")
	overpass := fs.String("overpass", osm.DefaultOverpass, "Overpass endpoint, e.g. a mirror such as https://overpass.kumi.systems/api/interpreter")
	var f lead.Filter
	fs.BoolVar(&f.NoWebsite, "no-website", false, "only places without a website")
	fs.BoolVar(&f.HasWebsite, "has-website", false, "only places with a website")
	fs.BoolVar(&f.HasPhone, "has-phone", false, "only places with a phone number")
	fs.BoolVar(&f.HasEmail, "has-email", false, "only places with an email address")
	fs.BoolVar(&f.HasContact, "has-contact", false, "only places with a phone, email or social page")
	rest, err := parseInterleaved(fs, args)
	if err != nil {
		return err
	}
	write, err := export.Writer(*format, *out)
	if err != nil {
		return err
	}
	if f.NoWebsite && f.HasWebsite {
		return errors.New("-no-website and -has-website cancel each other out")
	}

	if *list {
		for i, g := range lead.GroupOrder {
			if i > 0 {
				fmt.Fprintln(stdout)
			}
			fmt.Fprintln(stdout, g)
			for _, n := range lead.Names() {
				if lead.Groups[n] == g {
					fmt.Fprintf(stdout, "  %-16s %s\n", n, describe(lead.Presets[n]))
				}
			}
		}
		return nil
	}

	var sels []osm.Selector
	var what string
	if len(tags) > 0 {
		for _, t := range tags {
			s, err := osm.ParseSelector(t)
			if err != nil {
				return err
			}
			sels = append(sels, s)
		}
		what = tags.String()
	} else {
		if len(rest) == 0 {
			fs.Usage()
			return flag.ErrHelp
		}
		name, s, ok := lead.Lookup(rest[0])
		if !ok {
			msg := fmt.Sprintf("unknown category %q", rest[0])
			if sug := lead.Suggest(rest[0]); len(sug) > 0 {
				msg += " (did you mean " + strings.Join(sug, ", ") + "?)"
			}
			return errors.New(msg + "; run mapleads -list, or use -tag key=value")
		}
		sels, what, rest = s, name, rest[1:]
	}

	c := osm.New()
	c.OverpassURL = *overpass
	if *noCache {
		c.CacheDir = ""
	}
	var scope osm.Scope
	var where string
	switch {
	case *near != "":
		circle, err := parseNear(*near, *radius)
		if err != nil {
			return err
		}
		scope = osm.Scope{Around: &circle}
		where = fmt.Sprintf("%d m around %s", *radius, *near)
	case len(rest) > 0:
		place, err := c.Geocode(ctx, strings.Join(rest, " "))
		if err != nil {
			return err
		}
		scope, where = osm.ScopeFor(place), place.Name
	default:
		return errors.New("which place? e.g. mapleads cafe \"Pokhara, Nepal\", or -near lat,lon")
	}
	fmt.Fprintf(stderr, "searching %s in %s\n", what, where)
	els, err := c.Query(ctx, osm.BuildQuery(sels, scope, *timeout))
	if err != nil {
		return err
	}
	all := lead.Dedupe(lead.FromElements(els, sels, *unnamed))
	leads := f.Apply(all)

	w := stdout
	if *out != "" {
		f, err := os.Create(*out)
		if err != nil {
			return err
		}
		defer f.Close()
		w = f
	}
	if err := write(w, leads); err != nil {
		return err
	}
	fmt.Fprintln(stderr, summary(all, leads))
	return nil
}

// parseInterleaved lets flags come after the category and place, the way
// people type them: mapleads cafe Pokhara -no-website.
func parseInterleaved(fs *flag.FlagSet, args []string) ([]string, error) {
	var pos []string
	for {
		if err := fs.Parse(args); err != nil {
			return nil, err
		}
		args = fs.Args()
		if len(args) == 0 {
			return pos, nil
		}
		pos = append(pos, args[0])
		args = args[1:]
	}
}

func parseNear(s string, radius int) (osm.Circle, error) {
	la, lo, ok := strings.Cut(s, ",")
	lat, err1 := strconv.ParseFloat(strings.TrimSpace(la), 64)
	lon, err2 := strconv.ParseFloat(strings.TrimSpace(lo), 64)
	if !ok || err1 != nil || err2 != nil || lat < -90 || lat > 90 || lon < -180 || lon > 180 {
		return osm.Circle{}, fmt.Errorf("-near wants lat,lon like 27.7149,85.3123, got %q", s)
	}
	if radius <= 0 || radius > 50000 {
		return osm.Circle{}, fmt.Errorf("-radius must be between 1 and 50000 meters")
	}
	return osm.Circle{Lat: lat, Lon: lon, Meters: radius}, nil
}

func summary(all, kept []lead.Lead) string {
	var phone, web, email int
	for _, l := range all {
		if l.Phone != "" {
			phone++
		}
		if l.Website != "" {
			web++
		}
		if l.Email != "" {
			email++
		}
	}
	s := fmt.Sprintf("%d places: %d with phone, %d with website, %d with email", len(all), phone, web, email)
	if len(kept) != len(all) {
		s += fmt.Sprintf("; %d match your filters", len(kept))
	}
	return s
}

func describe(sels []osm.Selector) string {
	parts := make([]string, len(sels))
	for i, s := range sels {
		parts[i] = s.String()
	}
	return strings.Join(parts, "  or  ")
}
