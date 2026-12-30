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
  mapleads -tag shop=bicycle "Lalitpur, Nepal"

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
	fs.Var(&tags, "tag", "OSM tag to search instead of a category, e.g. shop=bicycle or craft (repeatable)")
	out := fs.String("o", "", "write to this file instead of stdout")
	list := fs.Bool("list", false, "list the built-in categories")
	unnamed := fs.Bool("unnamed", false, "keep places that have no name")
	timeout := fs.Int("timeout", 90, "Overpass query timeout in seconds")
	if err := fs.Parse(args); err != nil {
		return err
	}

	if *list {
		for _, n := range lead.Names() {
			fmt.Fprintf(stdout, "%-14s %s\n", n, describe(lead.Presets[n]))
		}
		return nil
	}

	rest := fs.Args()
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
	if len(rest) == 0 {
		return errors.New("which place? e.g. mapleads cafe \"Pokhara, Nepal\"")
	}
	placeName := strings.Join(rest, " ")

	c := osm.New()
	place, err := c.Geocode(ctx, placeName)
	if err != nil {
		return err
	}
	fmt.Fprintf(stderr, "searching %s in %s\n", what, place.Name)
	els, err := c.Query(ctx, osm.BuildQuery(sels, osm.ScopeFor(place), *timeout))
	if err != nil {
		return err
	}
	leads := lead.FromElements(els, sels, *unnamed)

	w := stdout
	if *out != "" {
		f, err := os.Create(*out)
		if err != nil {
			return err
		}
		defer f.Close()
		w = f
	}
	if err := export.CSV(w, leads); err != nil {
		return err
	}
	fmt.Fprintf(stderr, "%d places\n", len(leads))
	return nil
}

func describe(sels []osm.Selector) string {
	parts := make([]string, len(sels))
	for i, s := range sels {
		parts[i] = s.String()
	}
	return strings.Join(parts, "  or  ")
}
