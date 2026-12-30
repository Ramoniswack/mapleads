// Package export writes leads as CSV for spreadsheets and CRMs, JSON for
// scripts, and GeoJSON for maps (QGIS, geojson.io, Google My Maps).
package export

import (
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/Ramoniswack/mapleads/internal/lead"
)

var header = []string{
	"name", "category", "phone", "email", "website", "facebook", "instagram",
	"address", "city", "opening_hours", "lat", "lon", "osm",
}

func CSV(w io.Writer, leads []lead.Lead) error {
	cw := csv.NewWriter(w)
	if err := cw.Write(header); err != nil {
		return err
	}
	for _, l := range leads {
		row := []string{
			l.Name, l.Category, l.Phone, l.Email, l.Website, l.Facebook, l.Instagram,
			l.Address, l.City, l.OpeningHours,
			strconv.FormatFloat(l.Lat, 'f', 6, 64), strconv.FormatFloat(l.Lon, 'f', 6, 64),
			l.OSM,
		}
		if err := cw.Write(row); err != nil {
			return err
		}
	}
	cw.Flush()
	return cw.Error()
}

func JSON(w io.Writer, leads []lead.Lead) error {
	if leads == nil {
		leads = []lead.Lead{}
	}
	enc := json.NewEncoder(w)
	enc.SetIndent("", "  ")
	return enc.Encode(leads)
}

type feature struct {
	Type       string    `json:"type"`
	Geometry   geometry  `json:"geometry"`
	Properties lead.Lead `json:"properties"`
}

type geometry struct {
	Type        string     `json:"type"`
	Coordinates [2]float64 `json:"coordinates"`
}

// GeoJSON writes a FeatureCollection of points. GeoJSON puts longitude first.
func GeoJSON(w io.Writer, leads []lead.Lead) error {
	fc := struct {
		Type     string    `json:"type"`
		Features []feature `json:"features"`
	}{Type: "FeatureCollection", Features: make([]feature, len(leads))}
	for i, l := range leads {
		fc.Features[i] = feature{
			Type:       "Feature",
			Geometry:   geometry{Type: "Point", Coordinates: [2]float64{l.Lon, l.Lat}},
			Properties: l,
		}
	}
	enc := json.NewEncoder(w)
	enc.SetIndent("", "  ")
	return enc.Encode(fc)
}

// Writer picks the format by name, or from the output file's extension when
// the name is empty. The default is CSV.
func Writer(format, path string) (func(io.Writer, []lead.Lead) error, error) {
	if format == "" {
		format = strings.TrimPrefix(strings.ToLower(filepath.Ext(path)), ".")
	}
	switch format {
	case "", "csv":
		return CSV, nil
	case "json":
		return JSON, nil
	case "geojson":
		return GeoJSON, nil
	}
	return nil, fmt.Errorf("unknown format %q (csv, json or geojson)", format)
}
