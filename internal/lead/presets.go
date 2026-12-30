package lead

import (
	_ "embed"
	"encoding/json"
	"sort"
	"strings"

	"github.com/Ramoniswack/mapleads/internal/osm"
)

// presets.json is shared with the web app (web/src/lib/presets.ts imports
// it), so the CLI and the site always search the same tags.
//
//go:embed presets.json
var presetsJSON []byte

// Presets map an everyday word to the OSM tags mappers actually use for it.
// Several selectors mean "any of these".
var Presets map[string][]osm.Selector

// Labels are the human names of the presets, e.g. "Hotels & guest houses".
var Labels map[string]string

// Groups put each preset under a heading such as "Stay & travel";
// GroupOrder is the order the headings first appear in presets.json.
var (
	Groups     map[string]string
	GroupOrder []string
)

// aliases are the words people type that are not preset names.
var aliases map[string]string

func init() {
	var file struct {
		Categories []struct {
			Name      string `json:"name"`
			Label     string `json:"label"`
			Group     string `json:"group"`
			Selectors []struct {
				Key     string   `json:"key"`
				Values  []string `json:"values"`
				Pattern string   `json:"pattern"`
			} `json:"selectors"`
		} `json:"categories"`
		Aliases map[string]string `json:"aliases"`
	}
	if err := json.Unmarshal(presetsJSON, &file); err != nil {
		panic("lead: bad presets.json: " + err.Error())
	}
	Presets = make(map[string][]osm.Selector, len(file.Categories))
	Groups = make(map[string]string, len(file.Categories))
	seenGroup := map[string]bool{}
	Labels = make(map[string]string, len(file.Categories))
	for _, c := range file.Categories {
		for _, s := range c.Selectors {
			Presets[c.Name] = append(Presets[c.Name], osm.Selector{Key: s.Key, Values: s.Values, Pattern: s.Pattern})
		}
		Labels[c.Name] = c.Label
		Groups[c.Name] = c.Group
		if !seenGroup[c.Group] {
			seenGroup[c.Group] = true
			GroupOrder = append(GroupOrder, c.Group)
		}
	}
	aliases = file.Aliases
}

// Lookup resolves a word to a preset name and its selectors.
func Lookup(word string) (string, []osm.Selector, bool) {
	w := strings.ToLower(strings.TrimSpace(word))
	w = strings.NewReplacer(" ", "_", "-", "_").Replace(w)
	if a, ok := aliases[w]; ok {
		w = a
	}
	sels, ok := Presets[w]
	return w, sels, ok
}

// Suggest lists presets that start with or contain the word, for "did you
// mean" hints.
func Suggest(word string) []string {
	w := strings.ToLower(strings.TrimSpace(word))
	var out []string
	if len(w) < 2 {
		return nil
	}
	for name := range Presets {
		if strings.HasPrefix(name, w[:2]) || strings.Contains(name, w) {
			out = append(out, name)
		}
	}
	sort.Strings(out)
	return out
}

// Names returns every preset name, sorted.
func Names() []string {
	out := make([]string, 0, len(Presets))
	for n := range Presets {
		out = append(out, n)
	}
	sort.Strings(out)
	return out
}
