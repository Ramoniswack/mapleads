// Package export writes leads as CSV for spreadsheets and CRMs.
package export

import (
	"encoding/csv"
	"io"
	"strconv"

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
