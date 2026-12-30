package lead

import (
	"sort"
	"strings"

	"github.com/Ramoniswack/mapleads/internal/osm"
)

// Presets map an everyday word to the OSM tags mappers actually use for it.
// Several selectors mean "any of these".
var Presets = map[string][]osm.Selector{
	"accountant":    {{Key: "office", Values: []string{"accountant", "tax_advisor"}}},
	"bakery":        {{Key: "shop", Values: []string{"bakery", "pastry"}}},
	"bank":          {{Key: "amenity", Values: []string{"bank"}}},
	"bar":           {{Key: "amenity", Values: []string{"bar", "pub"}}},
	"beauty":        {{Key: "shop", Values: []string{"beauty", "cosmetics"}}},
	"cafe":          {{Key: "amenity", Values: []string{"cafe"}}},
	"car_repair":    {{Key: "shop", Values: []string{"car_repair", "tyres"}}, {Key: "craft", Values: []string{"car_repair"}}},
	"clinic":        {{Key: "amenity", Values: []string{"clinic", "doctors"}}, {Key: "healthcare", Values: []string{"clinic", "doctor"}}},
	"clothes":       {{Key: "shop", Values: []string{"clothes", "boutique", "fashion", "tailor"}}},
	"college":       {{Key: "amenity", Values: []string{"college", "university"}}},
	"coworking":     {{Key: "amenity", Values: []string{"coworking_space"}}, {Key: "office", Values: []string{"coworking"}}},
	"dentist":       {{Key: "amenity", Values: []string{"dentist"}}, {Key: "healthcare", Values: []string{"dentist"}}},
	"electronics":   {{Key: "shop", Values: []string{"electronics", "computer", "mobile_phone"}}},
	"fast_food":     {{Key: "amenity", Values: []string{"fast_food"}}},
	"furniture":     {{Key: "shop", Values: []string{"furniture", "interior_decoration"}}},
	"gym":           {{Key: "leisure", Values: []string{"fitness_centre"}}},
	"hairdresser":   {{Key: "shop", Values: []string{"hairdresser", "barber"}}},
	"hardware":      {{Key: "shop", Values: []string{"hardware", "doityourself", "trade"}}},
	"hospital":      {{Key: "amenity", Values: []string{"hospital"}}},
	"hotel":         {{Key: "tourism", Values: []string{"hotel", "guest_house", "hostel", "motel", "apartment"}}},
	"jewelry":       {{Key: "shop", Values: []string{"jewelry"}}},
	"kindergarten":  {{Key: "amenity", Values: []string{"kindergarten", "childcare"}}},
	"lawyer":        {{Key: "office", Values: []string{"lawyer", "notary"}}},
	"optician":      {{Key: "shop", Values: []string{"optician"}}},
	"pharmacy":      {{Key: "amenity", Values: []string{"pharmacy"}}, {Key: "shop", Values: []string{"chemist"}}},
	"real_estate":   {{Key: "office", Values: []string{"estate_agent"}}},
	"restaurant":    {{Key: "amenity", Values: []string{"restaurant", "food_court"}}},
	"school":        {{Key: "amenity", Values: []string{"school"}}},
	"spa":           {{Key: "leisure", Values: []string{"spa"}}, {Key: "shop", Values: []string{"massage"}}},
	"supermarket":   {{Key: "shop", Values: []string{"supermarket", "convenience", "greengrocer"}}},
	"travel_agency": {{Key: "shop", Values: []string{"travel_agency"}}, {Key: "office", Values: []string{"travel_agent", "guide"}}},
	"vet":           {{Key: "amenity", Values: []string{"veterinary"}}},
}

// aliases are the words people type that are not preset names.
var aliases = map[string]string{
	"coffee": "cafe", "cafes": "cafe", "restaurants": "restaurant", "food": "restaurant",
	"hotels": "hotel", "guesthouse": "hotel", "hostel": "hotel", "lodge": "hotel",
	"salon": "hairdresser", "barber": "hairdresser", "parlour": "beauty", "parlor": "beauty",
	"doctor": "clinic", "doctors": "clinic", "fitness": "gym", "gyms": "gym",
	"pub": "bar", "mechanic": "car_repair", "garage": "car_repair", "workshop": "car_repair",
	"shoes": "clothes", "boutique": "clothes", "tailor": "clothes", "mobile": "electronics",
	"phone": "electronics", "computer": "electronics", "estate": "real_estate",
	"realtor": "real_estate", "travel": "travel_agency", "trekking": "travel_agency",
	"tours": "travel_agency", "grocery": "supermarket", "mart": "supermarket",
	"university": "college", "chemist": "pharmacy", "medical": "pharmacy",
	"massage": "spa", "veterinary": "vet", "notary": "lawyer", "ca": "accountant",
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
