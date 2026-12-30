// Package osm talks to the public OpenStreetMap services: Nominatim to turn
// a place name into an area, and Overpass to list what is mapped inside it.
package osm

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

const (
	DefaultNominatim = "https://nominatim.openstreetmap.org"
	DefaultOverpass  = "https://overpass-api.de/api/interpreter"
	DefaultUserAgent = "mapleads/0.1 (+https://github.com/Ramoniswack/mapleads)"
)

// Client is safe for one goroutine at a time. It waits between requests so
// that it stays inside the usage policy of the public servers (Nominatim
// allows one request per second).
type Client struct {
	HTTP         *http.Client
	UserAgent    string
	NominatimURL string
	OverpassURL  string
	Gap          time.Duration

	mu   sync.Mutex
	last time.Time
}

func New() *Client {
	return &Client{
		HTTP:         &http.Client{Timeout: 3 * time.Minute},
		UserAgent:    DefaultUserAgent,
		NominatimURL: DefaultNominatim,
		OverpassURL:  DefaultOverpass,
		Gap:          time.Second,
	}
}

func (c *Client) wait(ctx context.Context) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if d := c.Gap - time.Since(c.last); d > 0 {
		select {
		case <-time.After(d):
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	c.last = time.Now()
	return nil
}

func (c *Client) get(ctx context.Context, u string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, err
	}
	return c.do(ctx, req)
}

func (c *Client) postForm(ctx context.Context, u string, form url.Values) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, u, strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	return c.do(ctx, req)
}

func (c *Client) do(ctx context.Context, req *http.Request) ([]byte, error) {
	if err := c.wait(ctx); err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", c.UserAgent)
	req.Header.Set("Accept", "application/json")
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, &StatusError{Code: resp.StatusCode, URL: req.URL.Host, Body: snippet(body)}
	}
	return body, nil
}

type StatusError struct {
	Code int
	URL  string
	Body string
}

func (e *StatusError) Error() string {
	if e.Body == "" {
		return fmt.Sprintf("%s answered %d", e.URL, e.Code)
	}
	return fmt.Sprintf("%s answered %d: %s", e.URL, e.Code, e.Body)
}

func snippet(b []byte) string {
	s := strings.Join(strings.Fields(string(b)), " ")
	if len(s) > 160 {
		s = s[:160] + "…"
	}
	return s
}
